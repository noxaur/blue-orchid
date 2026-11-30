import { Effect, Layer, Option } from "effect";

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
