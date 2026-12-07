import { ShowId } from "@blue-orchid/domain";
import { describe, expect, it } from "@effect/vitest";
import { DateTime, Effect, Layer } from "effect";
import { HttpClient, HttpClientResponse } from "effect/http";

import { makeTvmaze } from "./airTimes.ts";

/** Answers like TVmaze for Frieren, TheTVDB series 424536, and records each request. */
const tvmazeAnswering = (status = 200) => {
  const requests: Array<string> = [];
  const answers: Record<string, unknown> = {
    "/lookup/shows?thetvdb=424536": { id: 69956, name: "Frieren: Beyond Journey's End" },
    "/shows/69956/episodes": [
      { type: "regular", season: 1, number: 1, airtime: "23:00", airstamp: "2023-09-29T14:00:00+00:00" },
      { type: "regular", season: 1, number: 2, airtime: "23:00", airstamp: "2023-09-29T14:30:00+00:00" },
      { type: "insignificant_special", season: 1, number: null, airtime: "", airstamp: "2023-10-01T00:00:00+00:00" },
      { type: "regular", season: 2, number: 1, airtime: "01:00", airstamp: "2026-01-16T16:00:00+00:00" },
      { type: "regular", season: 2, number: 2, airtime: "", airstamp: "2026-01-23T12:00:00+00:00" },
    ],
  };
  const client = HttpClient.make((request, url) =>
    Effect.sync(() => {
      const path = `${url.pathname}${url.search}`;
      requests.push(path);
      const found = answers[path];
      return HttpClientResponse.fromWeb(
        request,
        found === undefined || status !== 200
          ? new Response("{}", { status: found === undefined ? 404 : status })
          : new Response(JSON.stringify(found)),
      );
    }),
  );
  return { requests, layer: Layer.succeed(HttpClient.HttpClient, client) };
};

const iso = (times: ReadonlyMap<number, DateTime.Utc>) =>
  Object.fromEntries([...times].map(([episode, airsAt]) => [episode, DateTime.formatIso(airsAt)]));

describe("makeTvmaze", () => {
  it.effect(
    "numbers a show's regular episodes across its seasons, and leaves out those with only a day",
    Effect.fn(function* () {
      const tvmaze = tvmazeAnswering();
      const airTimes = yield* makeTvmaze().pipe(Effect.provide(tvmaze.layer));
      expect(iso(yield* airTimes(ShowId.make("thetvdb:424536")))).toEqual({
        1: "2023-09-29T14:00:00.000Z",
        2: "2023-09-29T14:30:00.000Z",
        3: "2026-01-16T16:00:00.000Z",
      });
      expect(tvmaze.requests).toEqual(["/lookup/shows?thetvdb=424536", "/shows/69956/episodes"]);
    }),
  );

  it.effect(
    "knows no times for a show TVmaze lacks or another site's id, without asking for the latter",
    Effect.fn(function* () {
      const tvmaze = tvmazeAnswering();
      const airTimes = yield* makeTvmaze().pipe(Effect.provide(tvmaze.layer));
      expect((yield* airTimes(ShowId.make("thetvdb:1"))).size).toBe(0);
      expect((yield* airTimes(ShowId.make("anilist:1"))).size).toBe(0);
      expect(tvmaze.requests).toEqual(["/lookup/shows?thetvdb=1"]);
    }),
  );

  it.effect(
    "fails when TVmaze does, so the show waits for its next load instead of losing its times",
    Effect.fn(function* () {
      const airTimes = yield* makeTvmaze().pipe(Effect.provide(tvmazeAnswering(403).layer));
      const failed = yield* Effect.flip(airTimes(ShowId.make("thetvdb:424536")));
      expect(failed).toMatchObject({ _tag: "SourceUnavailable", source: "tvmaze" });
    }),
  );
});
