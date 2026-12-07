import type { AirTimes } from "@blue-orchid/core";
import type { ShowId } from "@blue-orchid/domain";
import { SourceUnavailable } from "@blue-orchid/domain";
import { DateTime, Effect, Option, Schedule, Schema } from "effect";
import { HttpClient, HttpClientError, HttpClientRequest, HttpClientResponse } from "effect/http";

import { Episode, Show } from "./api.ts";

const tvmazeApi = "https://api.tvmaze.com";

const isGone = (error: unknown) => HttpClientError.isHttpClientError(error) && error.response?.status === 404;

/**
 * TVmaze's air time for each episode of a TheTVDB series, which it finds by the TheTVDB id. TVmaze needs no key, and
 * its data is CC BY-SA with a credit to TVmaze: https://www.tvmaze.com/api
 */
export const makeTvmaze = Effect.fn("Tvmaze.make")(function* () {
  // TVmaze allows about 20 requests in 10 seconds and answers 429 past that.
  const http = (yield* HttpClient.HttpClient).pipe(
    HttpClient.filterStatusOk,
    HttpClient.retryTransient({ schedule: Schedule.exponential("2 seconds"), times: 4 }),
  );
  const get = <S extends Schema.Top>(path: string, body: S, params: Record<string, string> = {}) =>
    HttpClientRequest.get(`${tvmazeApi}${path}`).pipe(
      HttpClientRequest.setUrlParams(params),
      http.execute,
      Effect.flatMap(HttpClientResponse.schemaBodyJson(body)),
    );

  const airTimes = Effect.fn("Tvmaze.airTimes")(function* (id: ShowId) {
    const seriesId = /^thetvdb:(\d+)$/.exec(id)?.[1];
    if (seriesId === undefined) {
      return new Map<number, DateTime.Utc>();
    }
    // The lookup redirects to the show.
    const show = yield* get("/lookup/shows", Show, { thetvdb: seriesId }).pipe(
      Effect.map(Option.some),
      Effect.catchIf(isGone, () => Effect.succeedNone),
    );
    if (Option.isNone(show)) {
      return new Map<number, DateTime.Utc>();
    }
    const episodes = yield* get(`/shows/${show.value.id}/episodes`, Schema.Array(Episode));
    // TheTVDB numbers an anime's episodes across its seasons, so count TVmaze's regular episodes in order.
    const regular = episodes.filter(
      (episode) => (episode.type ?? "regular") === "regular" && (episode.number ?? null) !== null,
    );
    return new Map(
      regular.flatMap((episode, index) => {
        const airsAt = (episode.airtime ?? "") === "" ? Option.none() : DateTime.make(episode.airstamp ?? "");
        return Option.isSome(airsAt) ? [[index + 1, DateTime.toUtc(airsAt.value)] as const] : [];
      }),
    );
  });

  return ((id) =>
    airTimes(id).pipe(
      Effect.mapError((cause) => new SourceUnavailable({ source: "tvmaze", cause })),
    )) satisfies AirTimes;
});
