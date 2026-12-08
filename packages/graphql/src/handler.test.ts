import { Catalog } from "@blue-orchid/core";
import { frieren, makeInMemory } from "@blue-orchid/core/testing";
import { Update, UpdateId } from "@blue-orchid/domain";
import { describe, expect, it } from "@effect/vitest";
import { DateTime, Effect, Schema } from "effect";

import type { GraphQLContext } from "./context.ts";
import { maxStoreReads } from "./cost.ts";
import { credit, graphqlPath, makeGraphQLHandler } from "./handler.ts";
import { ShowQuery } from "./operations.ts";

const post = (query: string, variables: Record<string, unknown> = {}) =>
  new Request(`https://tracker.test${graphqlPath}`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: "https://elsewhere.test" },
    body: JSON.stringify({ query, variables }),
  });

/** A handler over an in-memory store with Frieren and its sequel update, and a way to ask it. */
const publicApi = Effect.fn(function* () {
  const memory = yield* makeInMemory({ shows: [frieren] });
  const sequel = new Update({
    id: UpdateId.make(`${frieren.id}:sequel:2`),
    detectedAt: yield* DateTime.now,
    change: { _tag: "SequelAnnounced", showId: frieren.id, sequelNumber: 2 },
  });
  yield* Catalog.use((catalog) =>
    catalog.save({ shows: [], showsIfMissing: [], releases: [], updates: [sequel] }),
  ).pipe(Effect.provide(memory.layer));
  const context: GraphQLContext = {
    run: (effect) => Effect.runPromise(effect.pipe(Effect.provide(memory.layer))),
    viewer: null,
  };
  const handler = makeGraphQLHandler({ explore: false });
  const send = (request: Request) => Effect.promise(() => Promise.resolve(handler.fetch(request, context)));
  const ask = (query: string, variables: Record<string, unknown> = {}) =>
    send(post(query, variables)).pipe(Effect.flatMap((response) => Effect.promise(() => response.json())));
  return { send, ask };
});

const Refused = Schema.Struct({
  errors: Schema.Tuple([Schema.Struct({ extensions: Schema.Struct({ code: Schema.String }) })]),
});
const code = (answer: unknown) => Schema.decodeUnknownSync(Refused)(answer).errors[0].extensions.code;

describe("makeGraphQLHandler", () => {
  it.live(
    "answers any operation from any site, with TVmaze's credit and without the user's cookies",
    Effect.fn(function* () {
      const api = yield* publicApi();
      const since = DateTime.formatIso(DateTime.subtract(yield* DateTime.now, { days: 1 }));

      const answer = yield* api.ask(
        `query ($since: String!) {
          shows(search: "frieren") { id title }
          updates(since: $since) { kind sequelNumber release { episode } show { title } }
        }`,
        { since },
      );
      expect(answer).toEqual({
        data: {
          shows: [{ id: frieren.id, title: frieren.title }],
          updates: [{ kind: "SequelAnnounced", sequelNumber: 2, release: null, show: { title: frieren.title } }],
        },
        extensions: { credit },
      });

      const preflight = yield* api.send(
        new Request(`https://tracker.test${graphqlPath}`, {
          method: "OPTIONS",
          headers: { origin: "https://elsewhere.test", "access-control-request-method": "POST" },
        }),
      );
      expect(preflight.headers.get("access-control-allow-origin")).toBe("https://elsewhere.test");
      expect(preflight.headers.get("access-control-allow-credentials")).toBeNull();
    }),
  );

  it.live(
    "refuses an operation that would read the store per item of a list, or too often",
    Effect.fn(function* () {
      const api = yield* publicApi();
      const perItem = yield* api.ask(`
        query { schedule(from: "2026-11-23T00:00:00Z", to: "2026-11-30T00:00:00Z") { ...Next } }
        fragment Next on ScheduledRelease { show { nextRelease { endsAt } } }
      `);
      expect(code(perItem)).toBe("QUERY_TOO_COSTLY");

      const aliases = Array.from({ length: maxStoreReads + 1 }, (_, index) => `s${index}: show(id: "x") { id }`);
      expect(code(yield* api.ask(`{ ${aliases.join(" ")} }`))).toBe("QUERY_TOO_COSTLY");

      const website = yield* api.ask(ShowQuery.document, { id: frieren.id });
      expect(website).toMatchObject({ data: { show: { title: frieren.title } } });
    }),
  );

  it.live(
    "checks fragments that spread each other many times, or in a cycle, without expanding them",
    Effect.fn(function* () {
      const api = yield* publicApi();
      const doubling = Array.from(
        { length: 40 },
        (_, index) => `fragment F${index} on Query { ...F${index + 1} ... on Query { ...F${index + 1} } }`,
      );
      const deep = yield* api.ask(`{ ...F0 } ${doubling.join(" ")} fragment F40 on Query { viewer { id } }`);
      expect(deep).toMatchObject({ data: { viewer: null } });

      const cycle = yield* api.ask(`{ ...A } fragment A on Query { ...B } fragment B on Query { ...A }`);
      expect(code(cycle)).toBe("GRAPHQL_VALIDATION_FAILED");
    }),
  );

  it.live(
    "refuses updates older than 30 days and limits past 100",
    Effect.fn(function* () {
      const api = yield* publicApi();
      const old = DateTime.formatIso(DateTime.subtract(yield* DateTime.now, { days: 31 }));
      expect(code(yield* api.ask(`{ updates(since: "${old}") { id } }`))).toBe("BAD_USER_INPUT");
      expect(code(yield* api.ask(`{ shows(search: "a", limit: 101) { id } }`))).toBe("BAD_USER_INPUT");
    }),
  );
});
