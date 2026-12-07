import { SourceUnavailable } from "@blue-orchid/domain";
import type { DateTime } from "effect";
import { Effect, Layer, Option } from "effect";

import type { AirTimes } from "../ports/Source.ts";
import { Source } from "../ports/Source.ts";

/** A source that knows nothing, except for the answers a test gives it. */
export const fakeSource = (answers: Partial<Source["Service"]>) =>
  Layer.succeed(
    Source,
    Source.of({
      name: "fake",
      shows: () => Effect.succeed([]),
      airing: () => Effect.succeed([]),
      changes: () => Effect.succeed([]),
      load: () => Effect.succeed(Option.none()),
      ...answers,
    }),
  );

/** Air times that give `times` for every show, and fail while `isDown` answers true. */
export const fakeAirTimes =
  (times: ReadonlyMap<number, DateTime.Utc>, isDown: Effect.Effect<boolean> = Effect.succeed(false)): AirTimes =>
  () =>
    isDown.pipe(
      Effect.flatMap((down) =>
        down ? Effect.fail(new SourceUnavailable({ source: "fake", cause: "down" })) : Effect.succeed(times),
      ),
    );
