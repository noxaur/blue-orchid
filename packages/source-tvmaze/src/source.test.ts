import { importCatalog, Source, syncSchedule } from "@blue-orchid/core";
import { makeInMemory } from "@blue-orchid/core/testing";
import { ShowId } from "@blue-orchid/domain";
import { describe, expect, it } from "@effect/vitest";
import { DateTime, Effect, Layer, Option } from "effect";
import { HttpClient, HttpClientResponse } from "effect/http";
import { TestClock } from "effect/testing";

import { makeTvmazeSource } from "./source.ts";

const frieren = {
  id: 69956,
  name: "Frieren: Beyond Journey's End",
  type: "Animation",
  language: "Japanese",
  genres: ["Anime", "Fantasy"],
  status: "Running",
  averageRuntime: 24,
  premiered: "2023-09-29",
  ended: null,
  image: { medium: "https://static.tvmaze.com/m/1.jpg", original: "https://static.tvmaze.com/o/1.jpg" },
  externals: { thetvdb: 424536 },
};

/** Frieren's pictures. The main background is the banner. */
const frierenImages = [
  { type: "background", main: false, resolutions: { original: { url: "https://static.tvmaze.com/o/2.jpg" } } },
  { type: "poster", main: true, resolutions: { original: { url: "https://static.tvmaze.com/o/1.jpg" } } },
  { type: "background", main: true, resolutions: { original: { url: "https://static.tvmaze.com/o/3.jpg" } } },
];

const frierenEpisodes = [
  { type: "regular", season: 1, number: 1, airtime: "23:00", airstamp: "2023-09-29T14:00:00+00:00" },
  { type: "insignificant_special", season: 1, number: null, airtime: "", airstamp: "2023-10-01T00:00:00+00:00" },
  { type: "regular", season: 2, number: 1, airtime: "", airstamp: "2026-11-26T12:00:00+00:00" },
  { type: "regular", season: 2, number: 2, airtime: "23:30", airstamp: "2026-11-27T14:30:00+00:00" },
];

/** A drama on the same schedule, which is not anime. */
const drama = { id: 1, name: "相棒", type: "Scripted", language: "Japanese", genres: ["Crime"], status: "Running" };

const from = DateTime.makeUnsafe("2026-11-26T00:00:00Z");
const to = DateTime.add(from, { days: 7 });
const seconds = (time: DateTime.Utc) => DateTime.toEpochMillis(time) / 1000;

/** What TVmaze answers for a path, or null for a 404. */
const answer = (path: string, query: URLSearchParams): unknown => {
  if (path === "/schedule") {
    return query.get("date") === "2026-11-26" ? [{ show: frieren }, { show: drama }, { show: frieren }] : [];
  }
  if (path === "/updates/shows") {
    return { 69956: seconds(from) + 5400, 1: seconds(from) - 1800, 5: seconds(from) - 7200 };
  }
  if (path === "/shows/69956") {
    // Season 3 is announced, with no episodes yet.
    const seasons = [{ number: 1 }, { number: 2 }, { number: 3 }];
    return query.getAll("embed[]").includes("seasons")
      ? { ...frieren, _embedded: { episodes: frierenEpisodes, seasons, images: frierenImages } }
      : null;
  }
  return null;
};

/** Answers like TVmaze, Frieren and a drama on the first Tokyo day's schedule, and records each request. */
const tvmazeAnswering = () => {
  const requests: Array<string> = [];
  const client = HttpClient.make((request, url) =>
    Effect.sync(() => {
      requests.push(`${url.pathname}${url.search}`);
      const found = answer(url.pathname, url.searchParams);
      return HttpClientResponse.fromWeb(
        request,
        found === null ? new Response("{}", { status: 404 }) : new Response(JSON.stringify(found)),
      );
    }),
  );
  return { requests, layer: Layer.succeed(HttpClient.HttpClient, client) };
};

describe("makeTvmazeSource", () => {
  it.effect(
    "lists the anime on Japan's TV schedule by Tokyo day, each once, and leaves out other shows",
    Effect.fn(function* () {
      yield* TestClock.setTime(DateTime.toEpochMillis(DateTime.makeUnsafe("2026-11-25T16:00:00Z")));
      const tvmaze = tvmazeAnswering();
      const source = yield* makeTvmazeSource().pipe(Effect.provide(tvmaze.layer));

      const airing = yield* source.shows({ _tag: "Airing" });
      expect(airing).toHaveLength(1);
      expect(airing[0]).toMatchObject({
        id: "tvmaze:69956",
        title: "Frieren: Beyond Journey's End",
        imageUrl: "https://static.tvmaze.com/o/1.jpg",
        thumbnailUrl: "https://static.tvmaze.com/m/1.jpg",
        bannerUrl: null,
        status: "airing",
        season: "fall",
        year: 2023,
        episodeMinutes: 24,
        sequelNumber: null,
        siteIds: ["tvmaze:69956", "thetvdb:424536"],
      });
      expect(tvmaze.requests).toContain("/schedule?country=JP&date=2026-11-26");
      expect(tvmaze.requests.filter((request) => request.startsWith("/schedule"))).toHaveLength(8);
      expect(yield* source.airing(from, to)).toEqual([ShowId.make("tvmaze:69956")]);
    }),
  );

  it.effect(
    "lists the shows changed since a time, oldest first, dated when TVmaze's hour-long cache is sure to show them",
    Effect.fn(function* () {
      yield* TestClock.setTime(DateTime.toEpochMillis(from) + 2 * 3_600_000);
      const tvmaze = tvmazeAnswering();
      const source = yield* makeTvmazeSource().pipe(Effect.provide(tvmaze.layer));
      const changes = yield* source.changes(from);
      expect(changes.map((change) => [change.id, DateTime.formatIso(change.changedAt)])).toEqual([
        ["tvmaze:1", "2026-11-26T00:30:00.000Z"],
        ["tvmaze:69956", "2026-11-26T02:00:00.000Z"],
      ]);
      expect(tvmaze.requests).toEqual(["/updates/shows?since=day"]);
    }),
  );

  it.effect(
    "loads a show with its banner, its announced seasons and its regular episodes numbered across seasons, each in the window a raw JP release",
    Effect.fn(function* () {
      const source = yield* makeTvmazeSource().pipe(Effect.provide(tvmazeAnswering().layer));
      const loaded = Option.getOrThrow(yield* source.load(ShowId.make("tvmaze:69956"), from, to));
      expect(loaded.show.sequelNumber).toBe(3);
      expect(loaded.show.bannerUrl).toBe("https://static.tvmaze.com/o/3.jpg");
      // Episode 2 has only a day, so it keeps its number but has no release.
      expect(loaded.releases.map((r) => [r.showId, r.episode, r.kind, r.region, DateTime.formatIso(r.airsAt)])).toEqual(
        [["tvmaze:69956", 3, "raw", "JP", "2026-11-27T14:30:00.000Z"]],
      );
      expect(yield* source.load(ShowId.make("tvmaze:404"), from, to)).toEqual(Option.none());
      expect(yield* source.load(ShowId.make("thetvdb:424536"), from, to)).toEqual(Option.none());
    }),
  );

  it.effect(
    "imports and syncs a show, and another sync records no new updates",
    Effect.fn(function* () {
      // 16:00 UTC is an hour whose import takes the airing shows.
      yield* TestClock.setTime(DateTime.toEpochMillis(DateTime.makeUnsafe("2026-11-25T16:00:00Z")));
      const memory = yield* makeInMemory({});
      const source = yield* makeTvmazeSource().pipe(Effect.provide(tvmazeAnswering().layer));
      const layer = Layer.merge(memory.layer, Layer.succeed(Source, source));
      yield* importCatalog().pipe(Effect.provide(layer));
      const sync = syncSchedule().pipe(Effect.provide(layer));
      let updates = 0;
      for (let run = 0; run < 7; run++) {
        updates += (yield* sync).updates;
        yield* TestClock.adjust("30 minutes");
      }
      expect(updates).toBe(1);
      expect((yield* sync).updates).toBe(0);
    }),
  );
});
