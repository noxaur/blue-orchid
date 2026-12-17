import { Format, PartialDate, Region, ReleaseKind, Season, Status } from "@blue-orchid/domain";
import { Schema } from "effect";

/**
 * Every query the website sends, with the shape of its answer. The website imports only this file.
 * A test in this package checks each document against the schema and decodes a real answer with `result`.
 */
export interface Operation<A> {
  readonly name: string;
  readonly document: string;
  readonly result: Schema.Codec<A, unknown>;
}

const ScheduleResult = Schema.Struct({
  schedule: Schema.Array(
    Schema.Struct({
      show: Schema.Struct({
        id: Schema.String,
        title: Schema.String,
        imageUrl: Schema.NullOr(Schema.String),
        thumbnailUrl: Schema.NullOr(Schema.String),
        bannerUrl: Schema.NullOr(Schema.String),
      }),
      release: Schema.Struct({
        episode: Schema.Int,
        kind: ReleaseKind,
        region: Region,
        airsAt: Schema.DateTimeUtcFromString,
      }),
    }),
  ),
});

export const ScheduleQuery = {
  name: "Schedule",
  document: /* GraphQL */ `
    query Schedule($from: String!, $to: String!) {
      schedule(from: $from, to: $to) {
        show {
          id
          title
          imageUrl
          thumbnailUrl
          bannerUrl
        }
        release {
          episode
          kind
          region
          airsAt
        }
      }
    }
  `,
  result: ScheduleResult,
} satisfies Operation<typeof ScheduleResult.Type>;

const ReleaseResult = Schema.Struct({
  release: Schema.Struct({
    episode: Schema.Int,
    kind: ReleaseKind,
    region: Region,
    airsAt: Schema.DateTimeUtcFromString,
  }),
  endsAt: Schema.NullOr(Schema.DateTimeUtcFromString),
});

const ShowResult = Schema.Struct({
  show: Schema.NullOr(
    Schema.Struct({
      id: Schema.String,
      title: Schema.String,
      imageUrl: Schema.NullOr(Schema.String),
      bannerUrl: Schema.NullOr(Schema.String),
      episodes: Schema.NullOr(Schema.Int),
      format: Schema.NullOr(Format),
      status: Schema.NullOr(Status),
      season: Schema.NullOr(Season),
      year: Schema.NullOr(Schema.Int),
      startDate: Schema.NullOr(PartialDate),
      endDate: Schema.NullOr(PartialDate),
      episodeMinutes: Schema.NullOr(Schema.Int),
      siteIds: Schema.Array(Schema.String),
      nextRelease: Schema.NullOr(ReleaseResult),
      releases: Schema.Array(ReleaseResult),
    }),
  ),
});

export const ShowQuery = {
  name: "Show",
  document: /* GraphQL */ `
    query Show($id: ID!) {
      show(id: $id) {
        id
        title
        imageUrl
        bannerUrl
        episodes
        format
        status
        season
        year
        startDate
        endDate
        episodeMinutes
        siteIds
        nextRelease {
          release {
            episode
            kind
            region
            airsAt
          }
          endsAt
        }
        releases {
          release {
            episode
            kind
            region
            airsAt
          }
          endsAt
        }
      }
    }
  `,
  result: ShowResult,
} satisfies Operation<typeof ShowResult.Type>;

const ShowsResult = Schema.Struct({
  shows: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      title: Schema.String,
      thumbnailUrl: Schema.NullOr(Schema.String),
      season: Schema.NullOr(Season),
      year: Schema.NullOr(Schema.Int),
      status: Schema.NullOr(Status),
    }),
  ),
});

export const ShowsQuery = {
  name: "Shows",
  document: /* GraphQL */ `
    query Shows($search: String!) {
      shows(search: $search, limit: 48) {
        id
        title
        thumbnailUrl
        season
        year
        status
      }
    }
  `,
  result: ShowsResult,
} satisfies Operation<typeof ShowsResult.Type>;

const SeasonShowsResult = Schema.Struct({
  seasonShows: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      title: Schema.String,
      thumbnailUrl: Schema.NullOr(Schema.String),
      startDate: Schema.NullOr(PartialDate),
      status: Schema.NullOr(Status),
    }),
  ),
});

export const SeasonShowsQuery = {
  name: "SeasonShows",
  document: /* GraphQL */ `
    query SeasonShows($season: Season!, $year: Int!) {
      seasonShows(season: $season, year: $year) {
        id
        title
        thumbnailUrl
        startDate
        status
      }
    }
  `,
  result: SeasonShowsResult,
} satisfies Operation<typeof SeasonShowsResult.Type>;

const ViewerResult = Schema.Struct({
  viewer: Schema.NullOr(
    Schema.Struct({
      id: Schema.String,
      name: Schema.String,
      following: Schema.Array(
        Schema.Struct({
          show: Schema.Struct({
            id: Schema.String,
            title: Schema.String,
            imageUrl: Schema.NullOr(Schema.String),
          }),
          nextRelease: Schema.NullOr(ReleaseResult.fields.release),
        }),
      ),
    }),
  ),
});

/** The signed-in person and the shows they follow, with each one's next episode. */
export const ViewerQuery = {
  name: "Viewer",
  document: /* GraphQL */ `
    query Viewer {
      viewer {
        id
        name
        following {
          show {
            id
            title
            imageUrl
          }
          nextRelease {
            episode
            kind
            region
            airsAt
          }
        }
      }
    }
  `,
  result: ViewerResult,
} satisfies Operation<typeof ViewerResult.Type>;

const FollowResult = Schema.Struct({ follow: Schema.Struct({ id: Schema.String }) });

export const FollowMutation = {
  name: "Follow",
  document: /* GraphQL */ `
    mutation Follow($showId: ID!) {
      follow(showId: $showId) {
        id
      }
    }
  `,
  result: FollowResult,
} satisfies Operation<typeof FollowResult.Type>;

const UnfollowResult = Schema.Struct({ unfollow: Schema.Struct({ id: Schema.String }) });

export const UnfollowMutation = {
  name: "Unfollow",
  document: /* GraphQL */ `
    mutation Unfollow($showId: ID!) {
      unfollow(showId: $showId) {
        id
      }
    }
  `,
  result: UnfollowResult,
} satisfies Operation<typeof UnfollowResult.Type>;

export const operations = [
  ScheduleQuery,
  ShowQuery,
  ShowsQuery,
  SeasonShowsQuery,
  ViewerQuery,
  FollowMutation,
  UnfollowMutation,
] as const;
