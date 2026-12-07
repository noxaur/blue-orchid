import { Effect, Schedule } from "effect";
import type { Schema } from "effect";
import { HttpClient, HttpClientError, HttpClientRequest, HttpClientResponse } from "effect/http";
import type { UrlParams } from "effect/http";

const tvmazeApi = "https://api.tvmaze.com";

export const isGone = (error: unknown) => HttpClientError.isHttpClientError(error) && error.response?.status === 404;

/** Requests to TVmaze. It needs no key, allows about 20 requests in 10 seconds and answers 429 past that. */
export const makeClient = Effect.fn("Tvmaze.makeClient")(function* () {
  const http = (yield* HttpClient.HttpClient).pipe(
    HttpClient.filterStatusOk,
    HttpClient.retryTransient({ schedule: Schedule.exponential("2 seconds"), times: 4 }),
  );
  return <S extends Schema.Top>(path: string, body: S, params: UrlParams.Input = {}) =>
    HttpClientRequest.get(`${tvmazeApi}${path}`).pipe(
      HttpClientRequest.setUrlParams(params),
      http.execute,
      Effect.flatMap(HttpClientResponse.schemaBodyJson(body)),
    );
});
