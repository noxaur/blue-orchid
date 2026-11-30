import { Schema } from "effect";

const optional = <S extends Schema.Top>(schema: S) => Schema.optional(Schema.NullOr(schema));

/** What TheTVDB answers, as far as we read it. https://thetvdb.github.io/v4-api/ */
export const Login = Schema.Struct({ token: Schema.String });

export const Named = Schema.Struct({ id: Schema.Number, name: Schema.String });

const Episode = Schema.Struct({
  aired: optional(Schema.String),
  seasonNumber: Schema.Number,
  number: Schema.Number,
  absoluteNumber: optional(Schema.Number),
});

/** A series base record, and the extended record's air time, episodes and translations where the request asks. */
export const Series = Schema.Struct({
  id: Schema.Number,
  name: Schema.String,
  firstAired: optional(Schema.String),
  lastAired: optional(Schema.String),
  airsTime: optional(Schema.String),
  averageRuntime: optional(Schema.Number),
  status: optional(Schema.Struct({ name: optional(Schema.String) })),
  episodes: optional(Schema.Array(Episode)),
  translations: optional(
    Schema.Struct({
      nameTranslations: optional(
        Schema.Array(
          Schema.Struct({ language: Schema.String, name: optional(Schema.String), isAlias: optional(Schema.Boolean) }),
        ),
      ),
    }),
  ),
});
export type Series = typeof Series.Type;

/** One changed record. `seriesId` comes with episode records, and `timeStamp` is in epoch seconds. */
export const EntityUpdate = Schema.Struct({
  recordId: optional(Schema.Number),
  seriesId: optional(Schema.Number),
  timeStamp: Schema.Number,
});
