import type { CatalogSlice } from "@blue-orchid/core";
import { Source } from "@blue-orchid/core";
import type { ShowId } from "@blue-orchid/domain";
import { SourceUnavailable } from "@blue-orchid/domain";
import { DateTime, Duration, Effect, Option, Schema } from "effect";

import { ScheduledEpisode, Show, ShowUpdates } from "./api.ts";
import { isGone, makeClient } from "./client.ts";
import { isAnime, releasesOf, showIdOf, showOf, tvmazeIdOf } from "./mapping.ts";

const unavailable = (cause: unknown) => new SourceUnavailable({ source: "tvmaze", cause });

/**
 * How many days of Japan's TV schedule one listing reads. Each day is a request, and TVmaze allows about 20 in 10
 * seconds. An episode further out is found when its show changes, or when it comes this close.
 */
const scheduleDays = 8;

/**
 * TVmaze may answer /updates/shows from a cache up to this old, so a change can show up this late. Each change is
 * dated when it is sure to show, but never after now: a change the answer leaves out is then always dated after
 * anything the sync has read past.
 */
const cacheTime = Duration.hours(1);

/** Japan's TV schedule is by Tokyo date, which keeps UTC+9 all year. */
const tokyoDate = (at: DateTime.Utc) => DateTime.formatIso(DateTime.add(at, { hours: 9 })).slice(0, 10);

/**
 * TVmaze as the source: anime from Japan's TV schedule, changes from /updates/shows, and one show with its episodes
 * and pictures from /shows/{id}. It needs no key. Its data is CC BY-SA and needs a visible credit to TVmaze, which lets us pass it
 * on: https://www.tvmaze.com/api
 */
export const makeTvmazeSource = Effect.fn("Tvmaze.makeSource")(function* () {
  const get = yield* makeClient();

  /** The anime on Japan's TV schedule for `days` Tokyo days from `from`, each once. */
  const scheduled = Effect.fn("Tvmaze.scheduled")(function* (from: DateTime.Utc, days: number) {
    const dates = Array.from({ length: days }, (_, index) => tokyoDate(DateTime.add(from, { days: index })));
    const listed = yield* Effect.forEach(dates, (date) =>
      get("/schedule", Schema.Array(ScheduledEpisode), { country: "JP", date }),
    );
    const shows = new Map(
      listed.flat().flatMap((entry) => {
        const show = entry.show ?? null;
        return show !== null && isAnime(show) ? [[show.id, show] as const] : [];
      }),
    );
    return [...shows.values()];
  });

  const shows = Effect.fn("Tvmaze.shows")(function* (slice: CatalogSlice) {
    const now = yield* DateTime.now;
    switch (slice._tag) {
      case "Airing":
        return (yield* scheduled(now, scheduleDays)).map(showOf);
      case "Upcoming":
        return (yield* scheduled(DateTime.add(now, { days: scheduleDays }), scheduleDays)).map(showOf);
    }
  });

  const airing = Effect.fn("Tvmaze.airing")(function* (from: DateTime.Utc) {
    return (yield* scheduled(from, scheduleDays)).map((show) => showIdOf(show.id));
  });

  const changes = Effect.fn("Tvmaze.changes")(function* (since: DateTime.Utc) {
    const now = yield* DateTime.now;
    const recent = Duration.isLessThanOrEqualTo(
      DateTime.distance(DateTime.subtractDuration(since, cacheTime), now),
      Duration.days(1),
    );
    // The sync never reads further back than a few hours, so a day almost always covers it.
    const updated = yield* get("/updates/shows", ShowUpdates, { since: recent ? "day" : "week" });
    return Object.entries(updated)
      .map(([id, seconds]) => ({
        id: showIdOf(Number(id)),
        changedAt: DateTime.min(DateTime.addDuration(DateTime.makeUnsafe(seconds * 1000), cacheTime), now),
      }))
      .filter((change) => DateTime.isGreaterThanOrEqualTo(change.changedAt, since))
      .toSorted((a, b) => DateTime.toEpochMillis(a.changedAt) - DateTime.toEpochMillis(b.changedAt));
  });

  const load = Effect.fn("Tvmaze.load")(function* (id: ShowId, from: DateTime.Utc, to: DateTime.Utc) {
    const tvmazeId = tvmazeIdOf(id);
    if (tvmazeId === null) {
      return Option.none();
    }
    return yield* get(`/shows/${tvmazeId}`, Show, [
      ["embed[]", "episodes"],
      ["embed[]", "seasons"],
      ["embed[]", "images"],
    ]).pipe(
      Effect.map((show) => Option.some({ show: showOf(show), releases: releasesOf(show, from, to) })),
      Effect.catchIf(isGone, () => Effect.succeed(Option.none())),
    );
  });

  return Source.of({
    name: "tvmaze",
    shows: (slice) => shows(slice).pipe(Effect.mapError(unavailable)),
    airing: (from) => airing(from).pipe(Effect.mapError(unavailable)),
    changes: (since) => changes(since).pipe(Effect.mapError(unavailable)),
    load: (id, from, to) => load(id, from, to).pipe(Effect.mapError(unavailable)),
  });
});
