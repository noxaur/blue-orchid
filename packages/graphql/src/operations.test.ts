import { frieren, makeInMemory, release, show } from "@blue-orchid/core/testing";
import { describe, expect, it } from "@effect/vitest";
import { ChatIdentity, ShowId } from "@blue-orchid/domain";
import { DateTime, Effect, Schema } from "effect";
import { execute, parse, specifiedRules, validate } from "graphql";

import { boundedStoreReads } from "./cost.ts";

import type { GraphQLContext } from "./context.ts";
import {
  FollowMutation,
  operations,
  ScheduleQuery,
  SeasonShowsQuery,
  ShowQuery,
  ShowsQuery,
  UnfollowMutation,
  ViewerQuery,
} from "./operations.ts";
import { schema } from "./schema.ts";

/** A show other than Frieren, with Frieren's details where not given. */
const other = (id: string, fields: Parameters<typeof show>[0]) =>
  show({ id: ShowId.make(id), siteIds: [ShowId.make(id)], ...fields });

describe("operations", () => {
  for (const operation of operations) {
    it(`${operation.name} is valid against the schema and within the API's store reads`, () => {
      expect(
        validate(schema, parse(operation.document), [...specifiedRules, boundedStoreReads]).map(
          (error) => error.message,
        ),
      ).toEqual([]);
    });
  }

  it.effect(
    "Schedule's result schema decodes what the server answers",
    Effect.fn(function* () {
      const memory = yield* makeInMemory({ shows: [frieren], releases: [release()] });
      const contextValue: GraphQLContext = {
        run: (effect) => Effect.runPromise(effect.pipe(Effect.provide(memory.layer))),
        viewer: null,
      };
      const answer = yield* Effect.promise(() =>
        Promise.resolve(
          execute({
            schema,
            document: parse(ScheduleQuery.document),
            variableValues: { from: "2026-01-05T00:00:00Z", to: "2026-01-12T00:00:00Z" },
            contextValue,
          }),
        ),
      );
      expect(answer.errors).toBeUndefined();
      const decoded = yield* Schema.decodeUnknownEffect(ScheduleQuery.result)(answer.data);
      expect(decoded.schedule.map((row) => row.show.title)).toEqual([frieren.title]);
      expect(DateTime.formatIso(decoded.schedule[0]!.release.airsAt)).toBe("2026-01-09T15:00:00.000Z");
    }),
  );

  it.effect(
    "Show's result schema decodes a show found by another site's id, with its releases",
    Effect.fn(function* () {
      const memory = yield* makeInMemory({
        shows: [frieren],
        releases: [
          release({ episode: 1 }),
          release({ episode: 2, airsAt: DateTime.makeUnsafe("2026-01-16T15:00:00Z") }),
        ],
      });
      const contextValue: GraphQLContext = {
        run: (effect) => Effect.runPromise(effect.pipe(Effect.provide(memory.layer))),
        viewer: null,
      };
      const answer = yield* Effect.promise(() =>
        Promise.resolve(
          execute({
            schema,
            document: parse(ShowQuery.document),
            variableValues: { id: "myanimelist:52991" },
            contextValue,
          }),
        ),
      );
      expect(answer.errors).toBeUndefined();
      const found = (yield* Schema.decodeUnknownEffect(ShowQuery.result)(answer.data)).show;
      expect(found?.id).toBe(frieren.id);
      expect(found?.releases.map((row) => row.release.episode)).toEqual([1, 2]);
      expect(DateTime.formatIso(found!.releases[0]!.endsAt!)).toBe("2026-01-09T15:24:00.000Z");
    }),
  );

  it.effect(
    "Shows' result schema decodes the shows a search finds",
    Effect.fn(function* () {
      const memory = yield* makeInMemory({ shows: [frieren] });
      const answer = yield* Effect.promise(() =>
        Promise.resolve(
          execute({
            schema,
            document: parse(ShowsQuery.document),
            variableValues: { search: "frie" },
            contextValue: {
              run: (effect) => Effect.runPromise(effect.pipe(Effect.provide(memory.layer))),
              viewer: null,
            } satisfies GraphQLContext,
          }),
        ),
      );
      expect(answer.errors).toBeUndefined();
      const decoded = yield* Schema.decodeUnknownEffect(ShowsQuery.result)(answer.data);
      expect(decoded.shows.map((each) => each.title)).toEqual([frieren.title]);
    }),
  );

  it.effect(
    "SeasonShows' result schema decodes a season's shows, earliest start first",
    Effect.fn(function* () {
      const memory = yield* makeInMemory({
        shows: [
          other("anilist:1", { title: "Later", startDate: "2023-10-20" }),
          frieren,
          other("anilist:2", { title: "Spring", season: "spring" }),
        ],
      });
      const answer = yield* Effect.promise(() =>
        Promise.resolve(
          execute({
            schema,
            document: parse(SeasonShowsQuery.document),
            variableValues: { season: "fall", year: 2023 },
            contextValue: {
              run: (effect) => Effect.runPromise(effect.pipe(Effect.provide(memory.layer))),
              viewer: null,
            } satisfies GraphQLContext,
          }),
        ),
      );
      expect(answer.errors).toBeUndefined();
      const decoded = yield* Schema.decodeUnknownEffect(SeasonShowsQuery.result)(answer.data);
      expect(decoded.seasonShows.map((each) => each.title)).toEqual([frieren.title, "Later"]);
    }),
  );

  it.effect(
    "Follow and Unfollow change the viewer's follows, which Viewer lists with each next episode, and need a viewer",
    Effect.fn(function* () {
      // Far ahead, so it is still the next episode whenever the test runs.
      const memory = yield* makeInMemory({
        shows: [frieren],
        releases: [release({ airsAt: DateTime.makeUnsafe("2999-01-01T00:00:00Z") })],
      });
      const viewer = {
        id: "user-1",
        name: "Kasper",
        identity: new ChatIdentity({ platform: "discord", userId: "1001" }),
      };
      const send = (document: string, viewerValue: typeof viewer | null, variableValues = {}) =>
        Effect.promise(() =>
          Promise.resolve(
            execute({
              schema,
              document: parse(document),
              variableValues,
              contextValue: {
                run: (effect) => Effect.runPromise(effect.pipe(Effect.provide(memory.layer))),
                viewer: viewerValue,
              } satisfies GraphQLContext,
            }),
          ),
        );
      const signedOut = yield* send(FollowMutation.document, null, { showId: frieren.id });
      expect(signedOut.errors?.[0]?.extensions["code"]).toBe("UNAUTHENTICATED");

      const followed = yield* send(FollowMutation.document, viewer, { showId: "myanimelist:52991" });
      expect(followed.errors).toBeUndefined();
      expect((yield* Schema.decodeUnknownEffect(FollowMutation.result)(followed.data)).follow.id).toBe(frieren.id);

      const read = yield* send(ViewerQuery.document, viewer);
      expect(read.errors).toBeUndefined();
      const decoded = yield* Schema.decodeUnknownEffect(ViewerQuery.result)(read.data);
      expect(decoded.viewer?.following.map((each) => [each.show.title, each.nextRelease?.episode])).toEqual([
        [frieren.title, 1],
      ]);

      yield* send(UnfollowMutation.document, viewer, { showId: frieren.id });
      const after = yield* Schema.decodeUnknownEffect(ViewerQuery.result)(
        (yield* send(ViewerQuery.document, viewer)).data,
      );
      expect(after.viewer?.following).toEqual([]);
    }),
  );

  it.effect(
    "rejects a window longer than 31 days with a client error",
    Effect.fn(function* () {
      const memory = yield* makeInMemory({});
      const answer = yield* Effect.promise(() =>
        Promise.resolve(
          execute({
            schema,
            document: parse(ScheduleQuery.document),
            variableValues: { from: "2026-01-01T00:00:00Z", to: "2026-03-01T00:00:00Z" },
            contextValue: {
              run: (effect) => Effect.runPromise(effect.pipe(Effect.provide(memory.layer))),
              viewer: null,
            } satisfies GraphQLContext,
          }),
        ),
      );
      expect(answer.errors?.[0]?.extensions["code"]).toBe("BAD_USER_INPUT");
    }),
  );
});
