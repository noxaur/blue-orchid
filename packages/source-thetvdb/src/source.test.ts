import { importCatalog, Source, syncSchedule } from "@blue-orchid/core";
import { makeInMemory } from "@blue-orchid/core/testing";
import { ShowId } from "@blue-orchid/domain";
import { describe, expect, it } from "@effect/vitest";
import { DateTime, Effect, Layer, Option, Redacted } from "effect";
import { HttpClient, HttpClientResponse } from "effect/http";
import { TestClock } from "effect/testing";

import { theTvdbApi } from "./client.ts";
import { makeTheTvdb } from "./source.ts";

const frieren = {
  id: 424536,
  name: "葬送のフリーレン",
  firstAired: "2023-09-29",
  lastAired: "2026-12-04",
  airsTime: "23:00",
  averageRuntime: 24,
  status: { id: 1, name: "Continuing" },
  translations: {
    nameTranslations: [
      { language: "jpn", name: "葬送のフリーレン", isPrimary: true },
      { language: "eng", name: "Frieren", isAlias: true },
      { language: "eng", name: "Frieren: Beyond Journey's End" },
    ],
  },
  // Season 3 is announced and has no episodes yet. The DVD order numbers its seasons another way.
  seasons: [
    { number: 0, type: { type: "official" } },
    { number: 1, type: { type: "official" } },
    { number: 2, type: { type: "official" } },
    { number: 3, type: { type: "official" } },
    { number: 4, type: { type: "dvd" } },
  ],
  episodes: [
    { aired: "2023-09-29", seasonNumber: 1, number: 1, absoluteNumber: 1 },
    { aired: "2026-11-20", seasonNumber: 2, number: 8, absoluteNumber: 36 },
    { aired: "2026-11-27", seasonNumber: 2, number: 9, absoluteNumber: 37 },
    { aired: "2026-11-27", seasonNumber: 0, number: 3, absoluteNumber: null },
    { aired: "2026-12-04", seasonNumber: 2, number: 10, absoluteNumber: null },
  ],
};

const lateNight = {
  id: 500,
  name: "深夜アニメ",
  firstAired: "2026-10-03",
  lastAired: "2026-11-28",
  airsTime: "25:30",
  status: { id: 1, name: "Continuing" },
  episodes: [{ aired: "2026-11-28", seasonNumber: 1, number: 9, absoluteNumber: 0 }],
};

const over = { id: 600, name: "去年", lastAired: "2025-12-20", status: { id: 1, name: "Continuing" } };
const announced = { id: 700, name: "新作", firstAired: "2027-01-08", status: { id: 2, name: "Upcoming" } };

/** A list leaves out what only a loaded series has. */
const listed = (series: Record<string, unknown>) =>
  Object.fromEntries(
    Object.entries(series).filter(([key]) => !["airsTime", "seasons", "episodes", "translations"].includes(key)),
  );

const from = DateTime.makeUnsafe("2026-11-26T00:00:00Z");
const to = DateTime.add(from, { days: 7 });
const seconds = (time: DateTime.Utc) => DateTime.toEpochMillis(time) / 1000;

/** Answers like TheTVDB, two continuing series a page, and records each request's path and query. */
const theTvdbAnswering = () => {
  const requests: Array<string> = [];
  const extended: Record<string, unknown> = { "/series/424536/extended": frieren, "/series/500/extended": lateNight };
  const updates: Record<string, unknown> = {
    series: [{ recordId: 500, timeStamp: seconds(from) + 60 }],
    episodes: [
      { recordId: 9001, seriesId: 424536, timeStamp: seconds(from) + 90 },
      { recordId: 9002, seriesId: 424536, timeStamp: seconds(from) + 30 },
      { recordId: 9003, timeStamp: seconds(from) + 10 },
    ],
  };
  const answer = (path: string, query: URLSearchParams): { readonly data: unknown; readonly next?: string } | null => {
    switch (path) {
      case "/login":
        return { data: { token: "token" } };
      case "/genres":
        return {
          data: [
            { id: 1, name: "Drama" },
            { id: 27, name: "Anime" },
          ],
        };
      case "/series/statuses":
        return {
          data: [
            { id: 1, name: "Continuing" },
            { id: 2, name: "Ended" },
            { id: 3, name: "Upcoming" },
          ],
        };
      case "/series/filter": {
        const page =
          query.get("status") === "3"
            ? { data: [announced] }
            : query.get("status") !== "1"
              ? { data: [frieren] }
              : query.get("page") === null
                ? { data: [frieren, lateNight], next: `${theTvdbApi}/series/filter?page=1` }
                : { data: [over] };
        return { ...page, data: page.data.map(listed) };
      }
      case "/updates":
        return { data: updates[query.get("type") ?? ""] ?? [] };
      default:
        return extended[path] === undefined ? null : { data: extended[path] };
    }
  };
  const client = HttpClient.make((request, url) =>
    Effect.sync(() => {
      const path = url.pathname.replace(new URL(theTvdbApi).pathname, "");
      requests.push(`${request.method} ${path}${url.search}`);
      const found = answer(path, url.searchParams);
      return HttpClientResponse.fromWeb(
        request,
        found === null
          ? new Response("{}", { status: 404 })
          : new Response(JSON.stringify({ status: "success", data: found.data, links: { next: found.next ?? null } })),
      );
    }),
  );
  return { requests, layer: Layer.succeed(HttpClient.HttpClient, client) };
};

const apiKey = Redacted.make("key");
const id = (series: { readonly id: number }) => ShowId.make(`thetvdb:${series.id}`);

describe("makeTheTvdb", () => {
  it.effect(
    "maps each slice's Japanese anime to shows, page after page",
    Effect.fn(function* () {
      const tvdb = theTvdbAnswering();
      const source = yield* makeTheTvdb(apiKey).pipe(Effect.provide(tvdb.layer));

      const airing = yield* source.shows({ _tag: "Airing" });
      expect(airing.map((show) => show.id)).toEqual([id(frieren), id(lateNight), id(over)]);
      expect(airing[0]).toMatchObject({
        id: "thetvdb:424536",
        title: "葬送のフリーレン",
        imageUrl: null,
        format: "tv",
        status: "airing",
        season: "fall",
        year: 2023,
        startDate: "2023-09-29",
        endDate: null,
        episodeMinutes: 24,
        sequelNumber: null,
        siteIds: ["thetvdb:424536"],
      });
      expect((yield* source.shows({ _tag: "Upcoming" })).map((s) => [s.id, s.status])).toEqual([
        ["thetvdb:700", "upcoming"],
      ]);
      expect(yield* source.shows({ _tag: "Year", year: 2023 })).toHaveLength(1);
      expect(yield* source.shows({ _tag: "Undated" })).toEqual([]);
      expect(tvdb.requests).toContain("GET /series/filter?country=jpn&lang=jpn&genre=27&status=1&page=1");
      expect(tvdb.requests).toContain("GET /series/filter?country=jpn&lang=jpn&genre=27&year=2023");
    }),
  );

  it.effect(
    "lists the shows whose last announced episode is not yet in the past",
    Effect.fn(function* () {
      const source = yield* makeTheTvdb(apiKey).pipe(Effect.provide(theTvdbAnswering().layer));
      expect(yield* source.airing(from, to)).toEqual([id(frieren), id(lateNight)]);
    }),
  );

  it.effect(
    "lists the series changed since a time, by their own records and their episodes', oldest first",
    Effect.fn(function* () {
      const tvdb = theTvdbAnswering();
      const source = yield* makeTheTvdb(apiKey).pipe(Effect.provide(tvdb.layer));
      const changes = yield* source.changes(from);

      expect(changes.map((change) => [change.id, DateTime.formatIso(change.changedAt)])).toEqual([
        ["thetvdb:424536", "2026-11-26T00:00:30.000Z"],
        ["thetvdb:500", "2026-11-26T00:01:00.000Z"],
        ["thetvdb:424536", "2026-11-26T00:01:30.000Z"],
      ]);
      expect(tvdb.requests).toContain(`GET /updates?since=${seconds(from)}&type=episodes`);
    }),
  );

  it.effect(
    "loads a series under its English title and latest aired-order season, with each episode in the window as a raw JP release at Tokyo time",
    Effect.fn(function* () {
      const source = yield* makeTheTvdb(apiKey).pipe(Effect.provide(theTvdbAnswering().layer));
      const loaded = yield* Effect.forEach([frieren, lateNight], (series) => source.load(id(series), from, to));

      expect(
        loaded
          .flatMap(Option.toArray)
          .flatMap((each) => each.releases)
          .map((r) => [r.showId, r.episode, r.kind, r.region, DateTime.formatIso(r.airsAt)]),
      ).toEqual([
        ["thetvdb:424536", 37, "raw", "JP", "2026-11-27T14:00:00.000Z"],
        ["thetvdb:500", 9, "raw", "JP", "2026-11-28T16:30:00.000Z"],
      ]);
      expect(
        loaded.flatMap(Option.toArray).map((each) => [each.show.id, each.show.title, each.show.sequelNumber]),
      ).toEqual([
        [id(frieren), "Frieren: Beyond Journey's End", 3],
        [id(lateNight), "深夜アニメ", 1],
      ]);
    }),
  );

  it.effect(
    "loads nothing for a series TheTVDB no longer has, or for another site's id",
    Effect.fn(function* () {
      const tvdb = theTvdbAnswering();
      const source = yield* makeTheTvdb(apiKey).pipe(Effect.provide(tvdb.layer));
      expect(yield* source.load(ShowId.make("thetvdb:404"), from, to)).toEqual(Option.none());
      expect(yield* source.load(ShowId.make("anilist:1"), from, to)).toEqual(Option.none());
      expect(tvdb.requests).not.toContain("GET /series/1/extended?meta=episodes%2Ctranslations&short=true");
    }),
  );

  it.effect(
    "signs in and looks up the genre once, however many requests follow",
    Effect.fn(function* () {
      const tvdb = theTvdbAnswering();
      const source = yield* makeTheTvdb(apiKey).pipe(Effect.provide(tvdb.layer));
      yield* source.airing(from, to);
      yield* source.shows({ _tag: "Upcoming" });
      yield* source.load(id(frieren), from, to);
      expect(tvdb.requests.filter((request) => request === "POST /login")).toHaveLength(1);
      expect(tvdb.requests.filter((request) => request === "GET /genres")).toHaveLength(1);
    }),
  );

  it.effect(
    "syncs the changed series the catalog has, and another sync records no new updates",
    Effect.fn(function* () {
      yield* TestClock.setTime(DateTime.toEpochMillis(from));
      const memory = yield* makeInMemory({});
      const source = yield* makeTheTvdb(apiKey).pipe(Effect.provide(theTvdbAnswering().layer));
      const layer = Layer.merge(memory.layer, Layer.succeed(Source, source));
      const sync = syncSchedule().pipe(Effect.provide(layer));
      yield* importCatalog().pipe(Effect.provide(layer));

      // The first run starts the cursor and takes its turn of the rotation. The next reads the changes since.
      const first = yield* sync;
      const second = yield* sync;
      expect(second).toMatchObject({ changed: 2, notLoaded: 0 });
      expect(first.updates + second.updates).toBe(2);
      expect(yield* sync).toMatchObject({ changed: 2, notLoaded: 0, updates: 0 });
    }),
  );
});
