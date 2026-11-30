import type { StoreFailed } from "@blue-orchid/domain";
import type { DateTime, Effect, Option } from "effect";
import { Context } from "effect";

/** Each source's cursor, kept between runs. */
export class Cursors extends Context.Service<
  Cursors,
  {
    readonly get: (source: string) => Effect.Effect<Option.Option<DateTime.Utc>, StoreFailed>;
    /** Moves the cursor forward only, so a late or overlapping run never takes it back. */
    readonly advance: (source: string, to: DateTime.Utc) => Effect.Effect<void, StoreFailed>;
  }
>()("orchid/core/Cursors") {}
