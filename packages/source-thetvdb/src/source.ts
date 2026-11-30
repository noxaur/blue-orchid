import type { CatalogSlice } from "@blue-orchid/core";
import { Source } from "@blue-orchid/core";
import type { ShowId } from "@blue-orchid/domain";
import { SourceUnavailable } from "@blue-orchid/domain";
import type { Redacted } from "effect";
import { DateTime, Effect, Option, Schema } from "effect";
import { HttpClientError } from "effect/http";

import { EntityUpdate, Named, Series } from "./api.ts";
import { makeClient, remember } from "./client.ts";
import { releasesOf, seriesIdOf, showIdOf, showOf } from "./mapping.ts";

const unavailable = (cause: unknown) => new SourceUnavailable({ source: "thetvdb", cause });

const isGone = (error: unknown) => HttpClientError.isHttpClientError(error) && error.response?.status === 404;

/**
 * TheTVDB as the source: Japanese anime series from /series/filter, their changes from /updates, and one series
 * with its episodes from /series/{id}/extended. Its free key needs attribution wherever its data is shown:
 * https://thetvdb.com/api-information
 */
export const makeTheTvdb = Effect.fn("TheTvdb.make")(function* (apiKey: Redacted.Redacted) {
  const client = yield* makeClient(apiKey);

  // TheTVDB asks clients not to hard-code these ids, so look them up by name.
  const reference = yield* remember(
    Effect.gen(function* () {
      const [genres, seriesStatuses] = yield* Effect.all([
        client.get("/genres", Schema.Array(Named)),
        client.get("/series/statuses", Schema.Array(Named)),
      ]);
      const anime = genres.find((genre) => genre.name === "Anime");
      if (anime === undefined) {
        return yield* Effect.fail("TheTVDB has no Anime genre");
      }
      return { anime: anime.id, seriesStatuses };
    }),
  );

  /** Japanese anime matching `params`; /series/filter only searches one country and original language. */
  const findAnime = Effect.fn("TheTvdb.findAnime")(function* (params: Record<string, string>) {
    const { anime } = yield* reference;
    return yield* client.list("/series/filter", Series, {
      country: "jpn",
      lang: "jpn",
      genre: String(anime),
      ...params,
    });
  });
  /** Japanese anime in one of TheTVDB's statuses, or none when TheTVDB has no such status. */
  const findByStatus = Effect.fn("TheTvdb.findByStatus")(function* (name: string) {
    const status = (yield* reference).seriesStatuses.find((each) => each.name === name);
    return status === undefined ? [] : yield* findAnime({ status: String(status.id) });
  });

  const shows = Effect.fn("TheTvdb.shows")(function* (slice: CatalogSlice) {
    switch (slice._tag) {
      case "Airing":
        return (yield* findByStatus("Continuing")).map(showOf);
      case "Upcoming":
        return (yield* findByStatus("Upcoming")).map(showOf);
      case "Year":
        return (yield* findAnime({ year: String(slice.year) })).map(showOf);
      case "Undated":
        // /series/filter can't ask for series without a first air date.
        return [];
    }
  });

  const airing = Effect.fn("TheTvdb.airing")(function* (from: DateTime.Utc, to: DateTime.Utc) {
    // nextAired is a Tokyo date, so widen the window by a day each side and let the exact times decide.
    const firstDay = DateTime.formatIso(DateTime.subtract(from, { days: 1 })).slice(0, 10);
    const lastDay = DateTime.formatIso(DateTime.add(to, { days: 1 })).slice(0, 10);
    const candidates = (yield* Effect.all([findByStatus("Continuing"), findByStatus("Upcoming")])).flat();
    return [
      ...new Set(
        candidates
          .filter((series) => (series.nextAired ?? "") >= firstDay && (series.nextAired ?? "") <= lastDay)
          .map((series) => showIdOf(series.id)),
      ),
    ];
  });

  const changes = Effect.fn("TheTvdb.changes")(function* (since: DateTime.Utc) {
    const params = { since: String(Math.floor(DateTime.toEpochMillis(since) / 1000)) };
    const [series, episodes] = yield* Effect.all([
      client.list("/updates", EntityUpdate, { ...params, type: "series" }),
      client.list("/updates", EntityUpdate, { ...params, type: "episodes" }),
    ]);
    return [
      ...series.map((update) => ({ seriesId: update.recordId, timeStamp: update.timeStamp })),
      ...episodes.map((update) => ({ seriesId: update.seriesId, timeStamp: update.timeStamp })),
    ]
      .flatMap(({ seriesId, timeStamp }) =>
        typeof seriesId === "number"
          ? [{ id: showIdOf(seriesId), changedAt: DateTime.makeUnsafe(timeStamp * 1000) }]
          : [],
      )
      .toSorted((a, b) => DateTime.toEpochMillis(a.changedAt) - DateTime.toEpochMillis(b.changedAt));
  });

  const load = Effect.fn("TheTvdb.load")(function* (id: ShowId, from: DateTime.Utc, to: DateTime.Utc) {
    const seriesId = seriesIdOf(id);
    if (seriesId === null) {
      return Option.none();
    }
    return yield* client.get(`/series/${seriesId}/extended`, Series, { meta: "episodes", short: "true" }).pipe(
      Effect.map((series) => Option.some({ show: showOf(series), releases: releasesOf(series, from, to) })),
      Effect.catchIf(isGone, () => Effect.succeed(Option.none())),
    );
  });

  return Source.of({
    name: "thetvdb",
    shows: (slice) => shows(slice).pipe(Effect.mapError(unavailable)),
    airing: (from, to) => airing(from, to).pipe(Effect.mapError(unavailable)),
    changes: (since) => changes(since).pipe(Effect.mapError(unavailable)),
    load: (id, from, to) => load(id, from, to).pipe(Effect.mapError(unavailable)),
  });
});
