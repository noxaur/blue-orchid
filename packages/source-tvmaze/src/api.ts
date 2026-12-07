import { Schema } from "effect";

const optional = <S extends Schema.Top>(schema: S) => Schema.optional(Schema.NullOr(schema));

/** What TVmaze answers, as far as we read it. https://www.tvmaze.com/api */
export const Show = Schema.Struct({ id: Schema.Number });

/** An episode. `airstamp` is the exact UTC moment, and an empty `airtime` means TVmaze knows only the day. */
export const Episode = Schema.Struct({
  type: optional(Schema.String),
  number: optional(Schema.Number),
  airtime: optional(Schema.String),
  airstamp: optional(Schema.String),
});
