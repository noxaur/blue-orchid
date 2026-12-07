import { DateTime, Effect, Result } from "effect";

import { Catalog } from "../ports/Catalog.ts";
import type { CatalogSlice } from "../ports/Source.ts";
import { Source } from "../ports/Source.ts";
import { keepStoredIds } from "./storedIds.ts";

/** Hourly runs alternate airing and upcoming shows. */
export const sliceFor = (now: DateTime.Utc): CatalogSlice =>
  Math.floor(DateTime.toEpochMillis(now) / 3_600_000) % 2 === 0 ? { _tag: "Airing" } : { _tag: "Upcoming" };

export const importCatalog = Effect.fn("Catalog.import")(function* () {
  const source = yield* Source;
  const catalog = yield* Catalog;
  const slice = sliceFor(yield* DateTime.now);
  const result = yield* Effect.result(source.shows(slice));
  if (Result.isFailure(result)) {
    yield* Effect.logWarning("Source failed", result.failure);
    return { slice, shows: 0 };
  }
  const { shows } = yield* keepStoredIds(result.success);
  yield* catalog.save({ shows: [], showsIfMissing: shows, releases: [], updates: [] });
  return { slice, shows: result.success.length };
});
