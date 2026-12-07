import { Schema } from "effect";

const optional = <S extends Schema.Top>(schema: S) => Schema.optional(Schema.NullOr(schema));

/** What TVmaze answers, as far as we read it. https://www.tvmaze.com/api */

/** An episode. `airstamp` is the exact UTC moment, and an empty `airtime` means TVmaze knows only the day. */
export const Episode = Schema.Struct({
  type: optional(Schema.String),
  season: optional(Schema.Number),
  number: optional(Schema.Number),
  airtime: optional(Schema.String),
  airstamp: optional(Schema.String),
});
export type Episode = typeof Episode.Type;

/** A season. TVmaze lists an announced season before any of its episodes. */
const Season = Schema.Struct({ number: optional(Schema.Number) });

/** A show, with its episodes and seasons where the request embeds them. */
export const Show = Schema.Struct({
  id: Schema.Number,
  name: optional(Schema.String),
  type: optional(Schema.String),
  language: optional(Schema.String),
  genres: optional(Schema.Array(Schema.String)),
  status: optional(Schema.String),
  averageRuntime: optional(Schema.Number),
  premiered: optional(Schema.String),
  ended: optional(Schema.String),
  externals: optional(Schema.Struct({ thetvdb: optional(Schema.Number) })),
  embedded: optional(
    Schema.Struct({ episodes: optional(Schema.Array(Episode)), seasons: optional(Schema.Array(Season)) }),
  ),
}).pipe(Schema.encodeKeys({ embedded: "_embedded" }));
export type Show = typeof Show.Type;

/** A schedule entry: one episode, with the show it belongs to. */
export const ScheduledEpisode = Schema.Struct({ show: optional(Show) });

/** The shows updated recently, as show id to epoch seconds. */
export const ShowUpdates = Schema.Record(Schema.String, Schema.Number);
