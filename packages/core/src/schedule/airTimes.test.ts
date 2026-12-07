import { releaseKey, SourceUnavailable } from "@blue-orchid/domain";
import { describe, expect, it } from "@effect/vitest";
import { DateTime, Effect, Layer, Option, Ref } from "effect";
import { TestClock } from "effect/testing";

import { Catalog } from "../ports/Catalog.ts";
import { Source } from "../ports/Source.ts";
import { frieren, release } from "../testing/fixtures.ts";
import { makeInMemory } from "../testing/InMemory.ts";
import { fakeSource } from "../testing/source.ts";
import { withAirTimes } from "./airTimes.ts";
import { syncSchedule } from "./sync.ts";

const at = (iso: string) => DateTime.makeUnsafe(iso);
const monday = at("2026-01-05T00:00:00Z");
const from = monday;

/** A source with Frieren's episodes 1 to 4 at 15:00 UTC on Friday 9 January, and episode 5 at 21:00. */
const source = Source.pipe(
  Effect.provide(
    fakeSource({
      airing: () => Effect.succeed([frieren.id]),
      load: (_, start, end) =>
        Effect.succeed(
          Option.some({
            show: frieren,
            releases: [
              ...[1, 2, 3, 4].map((episode) => release({ episode })),
              release({ episode: 5, airsAt: at("2026-01-09T21:00:00Z") }),
            ].filter((each) => !DateTime.isLessThan(each.airsAt, start) && DateTime.isLessThan(each.airsAt, end)),
          }),
        ),
    }),
  ),
);

const times = (
  load: Effect.Effect<Option.Option<{ readonly releases: ReadonlyArray<{ readonly airsAt: DateTime.Utc }> }>, unknown>,
) =>
  load.pipe(Effect.map((loaded) => Option.getOrThrow(loaded).releases.map((each) => DateTime.formatIso(each.airsAt))));

describe("withAirTimes", () => {
  it.effect(
    "takes an episode's own air time when it is within a day of the source's, and the source's otherwise",
    Effect.fn(function* () {
      const exact = withAirTimes(yield* source, () =>
        Effect.succeed(
          new Map([
            // A later slot that week.
            [1, at("2026-01-09T16:30:00Z")],
            // A week away: the other site numbers its episodes another way.
            [2, at("2026-01-16T15:00:00Z")],
            // After the end of the window asked for.
            [4, at("2026-01-09T21:00:00Z")],
            // Into the window from after its end.
            [5, at("2026-01-09T19:00:00Z")],
          ]),
        ),
      );
      expect(yield* times(exact.load(frieren.id, from, at("2026-01-09T20:00:00Z")))).toEqual([
        "2026-01-09T16:30:00.000Z",
        "2026-01-09T15:00:00.000Z",
        "2026-01-09T15:00:00.000Z",
        "2026-01-09T19:00:00.000Z",
      ]);
    }),
  );

  it.effect(
    "records one update for an episode at its own air time, and a second run changes nothing",
    Effect.fn(function* () {
      yield* TestClock.setTime(DateTime.toEpochMillis(monday));
      const memory = yield* makeInMemory({ shows: [frieren] });
      const down = yield* Ref.make(false);
      const exact = withAirTimes(yield* source, () =>
        Ref.get(down).pipe(
          Effect.flatMap((isDown) =>
            isDown
              ? Effect.fail(new SourceUnavailable({ source: "tvmaze", cause: "down" }))
              : Effect.succeed(new Map([[1, at("2026-01-09T16:30:00Z")]])),
          ),
        ),
      );
      const layer = Layer.merge(memory.layer, Layer.succeed(Source, exact));
      // Every run reloads Frieren, whichever turn of the rotation it is.
      const syncAll = Effect.gen(function* () {
        let updates = 0;
        for (let turn = 0; turn < 6; turn++) {
          updates += (yield* syncSchedule().pipe(Effect.provide(layer))).updates;
          yield* TestClock.adjust("30 minutes");
        }
        return updates;
      });

      expect(yield* syncAll).toBe(5);
      expect(yield* syncAll).toBe(0);
      // When the other site is down the show waits for its next turn, and never moves back to the source's time.
      yield* Ref.set(down, true);
      expect(yield* syncAll).toBe(0);

      const [stored] = yield* Catalog.use((catalog) =>
        catalog.releasesByKey([releaseKey(release({ episode: 1 }))]),
      ).pipe(Effect.provide(layer));
      expect(stored && DateTime.formatIso(stored.release.airsAt)).toBe("2026-01-09T16:30:00.000Z");
    }),
  );
});
