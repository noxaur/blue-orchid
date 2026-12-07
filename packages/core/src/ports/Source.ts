import type { Release, Show, ShowId, SourceUnavailable } from "@blue-orchid/domain";
import type { DateTime, Effect, Option } from "effect";
import { Context } from "effect";

export type CatalogSlice =
  | { readonly _tag: "Airing" }
  | { readonly _tag: "Upcoming" }
  | { readonly _tag: "Year"; readonly year: number }
  | { readonly _tag: "Undated" };

export interface SourceShow {
  readonly show: Show;
  readonly releases: ReadonlyArray<Release>;
}

export interface ShowChange {
  readonly id: ShowId;
  readonly changedAt: DateTime.Utc;
}

/**
 * The outside system that shows and releases come from, such as TheTVDB. The jobs ask it which shows to look at,
 * cheaply, and then load only those. Ids are the source's own site ids.
 */
export class Source extends Context.Service<
  Source,
  {
    readonly name: string;
    /** Every show of one catalog slice, with the details a listing gives. `load` gives more, such as the English title. */
    readonly shows: (slice: CatalogSlice) => Effect.Effect<ReadonlyArray<Show>, SourceUnavailable>;
    /** The shows that may have an episode due between `from` and `to`. `load` tells. */
    readonly airing: (from: DateTime.Utc, to: DateTime.Utc) => Effect.Effect<ReadonlyArray<ShowId>, SourceUnavailable>;
    /** The shows changed at or after `since`, oldest change first. A show may be listed more than once. */
    readonly changes: (since: DateTime.Utc) => Effect.Effect<ReadonlyArray<ShowChange>, SourceUnavailable>;
    /** One show and its releases with `from <= airsAt < to`, or none when the source no longer has the show. */
    readonly load: (
      id: ShowId,
      from: DateTime.Utc,
      to: DateTime.Utc,
    ) => Effect.Effect<Option.Option<SourceShow>, SourceUnavailable>;
  }
>()("orchid/core/Source") {}

/**
 * Each episode's own air time, by episode number, from a second site such as TVmaze. Empty when the site lacks the
 * show. A failure fails the show's load, so a run never falls back to the source's time and moves the episode back.
 */
export type AirTimes = (id: ShowId) => Effect.Effect<ReadonlyMap<number, DateTime.Utc>, SourceUnavailable>;
