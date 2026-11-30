import { Duration, Effect, Exit, Redacted, Schedule, Schema } from "effect";
import { HttpClient, HttpClientRequest, HttpClientResponse } from "effect/http";

import { Login } from "./api.ts";

export const theTvdbApi = "https://api4.thetvdb.com/v4";

/** A list longer than this is a sign of a wrong query, not of more data. */
const maxPages = 50;

const One = Schema.Struct({ data: Schema.Unknown });
const Page = Schema.Struct({
  data: Schema.NullOr(Schema.Array(Schema.Unknown)),
  links: Schema.optional(Schema.NullOr(Schema.Struct({ next: Schema.optional(Schema.NullOr(Schema.String)) }))),
});

/** Keeps an answer for the life of the Worker instance, up to half a day. A failure is asked again. */
export const remember = <A, E, R>(ask: Effect.Effect<A, E, R>) =>
  Effect.cachedWithTTL(ask, (exit) => (Exit.isSuccess(exit) ? Duration.hours(12) : Duration.zero));

/** Signed-in requests to TheTVDB. A token lasts a month, so one sign-in serves every request of an instance. */
export const makeClient = Effect.fn("TheTvdb.makeClient")(function* (apiKey: Redacted.Redacted) {
  const http = (yield* HttpClient.HttpClient).pipe(
    HttpClient.filterStatusOk,
    HttpClient.retryTransient({ schedule: Schedule.exponential("1 second"), times: 3 }),
  );
  const token = yield* remember(
    HttpClientRequest.post(`${theTvdbApi}/login`).pipe(
      HttpClientRequest.bodyJsonUnsafe({ apikey: Redacted.value(apiKey) }),
      http.execute,
      Effect.flatMap(HttpClientResponse.schemaBodyJson(Schema.Struct({ data: Login }))),
      Effect.map((body) => body.data.token),
    ),
  );
  const ask = <S extends Schema.Top>(path: string, body: S, params: Record<string, string>) =>
    token.pipe(
      Effect.flatMap((bearer) =>
        HttpClientRequest.get(`${theTvdbApi}${path}`).pipe(
          HttpClientRequest.bearerToken(bearer),
          HttpClientRequest.setUrlParams(params),
          http.execute,
        ),
      ),
      Effect.flatMap(HttpClientResponse.schemaBodyJson(body)),
    );

  const get = <S extends Schema.Top>(path: string, data: S, params: Record<string, string> = {}) =>
    ask(path, One, params).pipe(Effect.flatMap((body) => Schema.decodeUnknownEffect(data)(body.data)));

  /** Every item of a list, following `links.next` from page to page. */
  const list = Effect.fn("TheTvdb.list")(function* <S extends Schema.Top>(
    path: string,
    item: S,
    params: Record<string, string>,
  ) {
    const items: Array<S["Type"]> = [];
    for (let page = 0; page < maxPages; page++) {
      const body = yield* ask(path, Page, page === 0 ? params : { ...params, page: String(page) });
      items.push(...(yield* Schema.decodeUnknownEffect(Schema.Array(item))(body.data ?? [])));
      if ((body.links?.next ?? "") === "") {
        return items;
      }
    }
    return yield* Effect.fail(`TheTVDB lists more than ${maxPages} pages of ${path}`);
  });

  return { get, list };
});
