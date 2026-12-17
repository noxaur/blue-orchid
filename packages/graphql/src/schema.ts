import type { ScheduledRelease, ShowUpdate } from "@blue-orchid/core";
import { Catalog, follow, followedWithNext, nextRelease, releasesBetween, unfollow } from "@blue-orchid/core";
import type { Release, Show, ShowNotFound, StoreFailed } from "@blue-orchid/domain";
import {
  Format as FormatSchema,
  ReleaseKind as ReleaseKindSchema,
  Region as RegionSchema,
  Season as SeasonSchema,
  ShowId,
  Status as StatusSchema,
} from "@blue-orchid/domain";
import { DateTime, Duration, Effect, Option } from "effect";

import { builder } from "./builder.ts";
import type { GraphQLContext, GraphQLServices, Viewer } from "./context.ts";
import { badInput, internal, notFound, unauthenticated } from "./errors.ts";

/** Longest window one schedule query may ask for, so one request can't read the whole table. */
const maxWindow = Duration.days(31);
/** The most shows or updates one query may return, and the most shows one updates query may name. */
const maxItems = 100;
/** How far back the updates query reads. */
const updatesGoBack = Duration.days(30);

const ReleaseKind = builder.enumType("ReleaseKind", { values: ReleaseKindSchema.literals });
const Region = builder.enumType("Region", { values: RegionSchema.literals });
const Format = builder.enumType("Format", { values: FormatSchema.literals });
const Status = builder.enumType("Status", { values: StatusSchema.literals });
const Season = builder.enumType("Season", { values: SeasonSchema.literals });
const ChangeKind = builder.enumType("ChangeKind", {
  values: ["EpisodeScheduled", "EpisodeRescheduled", "SequelAnnounced"] as const,
});

const ShowRef = builder.objectRef<Show>("Show");
const ScheduledReleaseRef = builder.objectRef<ScheduledRelease>("ScheduledRelease");

ShowRef.implement({
  fields: (t) => ({
    id: t.exposeID("id"),
    title: t.exposeString("title"),
    imageUrl: t.exposeString("imageUrl", { nullable: true }),
    thumbnailUrl: t.exposeString("thumbnailUrl", { nullable: true }),
    bannerUrl: t.exposeString("bannerUrl", { nullable: true }),
    episodes: t.exposeInt("episodes", { nullable: true }),
    format: t.field({ type: Format, nullable: true, resolve: (show) => show.format }),
    status: t.field({ type: Status, nullable: true, resolve: (show) => show.status }),
    season: t.field({ type: Season, nullable: true, resolve: (show) => show.season }),
    year: t.exposeInt("year", { nullable: true }),
    startDate: t.exposeString("startDate", { nullable: true }),
    endDate: t.exposeString("endDate", { nullable: true }),
    episodeMinutes: t.exposeInt("episodeMinutes", { nullable: true }),
    siteIds: t.idList({ resolve: (show) => show.siteIds }),
    releases: t.field({
      type: [ScheduledReleaseRef],
      resolve: (show, _, context) =>
        context.run(
          Catalog.use((catalog) => catalog.showReleases(show.id)).pipe(
            Effect.map((releases) => releases.map((release) => ({ show, release }))),
            Effect.mapError(internal),
          ),
        ),
    }),
    nextRelease: t.field({
      type: ScheduledReleaseRef,
      nullable: true,
      resolve: (show, _, context) =>
        context.run(
          nextRelease(show.id).pipe(
            Effect.map((release) => (release === undefined ? null : { show, release })),
            Effect.mapError(internal),
          ),
        ),
    }),
  }),
});

const ReleaseRef = builder.objectRef<Release>("Release").implement({
  fields: (t) => ({
    episode: t.exposeInt("episode"),
    kind: t.field({ type: ReleaseKind, resolve: (release) => release.kind }),
    region: t.field({ type: Region, resolve: (release) => release.region }),
    airsAt: t.string({
      description: "ISO 8601 time in UTC",
      resolve: (release) => DateTime.formatIso(release.airsAt),
    }),
  }),
});

ScheduledReleaseRef.implement({
  fields: (t) => ({
    show: t.field({ type: ShowRef, resolve: (row) => row.show }),
    release: t.field({ type: ReleaseRef, resolve: (row) => row.release }),
    endsAt: t.string({
      nullable: true,
      resolve: ({ show, release }) => {
        const endsAt = show.endsAt(release.airsAt);
        return endsAt === null ? null : DateTime.formatIso(endsAt);
      },
    }),
  }),
});

const iso = (time: DateTime.Utc) => DateTime.formatIso(time);

const ShowUpdateRef = builder.objectRef<ShowUpdate>("ShowUpdate").implement({
  description: "A change to a show that the sync saw: a new or moved episode, or a sequel.",
  fields: (t) => ({
    id: t.id({ resolve: ({ update }) => update.id }),
    detectedAt: t.string({ description: "ISO 8601 time in UTC", resolve: ({ update }) => iso(update.detectedAt) }),
    kind: t.field({ type: ChangeKind, resolve: ({ update }) => update.change._tag }),
    show: t.field({ type: ShowRef, resolve: ({ show }) => show }),
    release: t.field({
      type: ReleaseRef,
      nullable: true,
      description: "The new or moved episode. Null for a sequel.",
      resolve: ({ update }) => (update.change._tag === "SequelAnnounced" ? null : update.change.release),
    }),
    previousAirsAt: t.string({
      nullable: true,
      description: "Where a moved episode was before, as ISO 8601 in UTC.",
      resolve: ({ update }) => (update.change._tag === "EpisodeRescheduled" ? iso(update.change.previousAirsAt) : null),
    }),
    sequelNumber: t.int({
      nullable: true,
      description: "The new season's number, for a sequel.",
      resolve: ({ update }) => (update.change._tag === "SequelAnnounced" ? update.change.sequelNumber : null),
    }),
  }),
});

const FollowedShowRef = builder
  .objectRef<{ readonly show: Show; readonly next: Release | undefined }>("FollowedShow")
  .implement({
    fields: (t) => ({
      show: t.field({ type: ShowRef, resolve: (row) => row.show }),
      nextRelease: t.field({
        type: ReleaseRef,
        nullable: true,
        description: "The show's next release, or null when none is known.",
        resolve: (row) => row.next ?? null,
      }),
    }),
  });

const ViewerRef = builder.objectRef<Viewer>("Viewer").implement({
  fields: (t) => ({
    id: t.exposeID("id"),
    name: t.exposeString("name"),
    following: t.field({
      type: [FollowedShowRef],
      description: "The shows the viewer follows, here or with the Discord bot, each with its next release.",
      resolve: (viewer, _, context) => context.run(followedWithNext(viewer.identity).pipe(Effect.mapError(internal))),
    }),
  }),
});

/** Runs a change for the signed-in viewer; anyone else gets UNAUTHENTICATED. */
const asViewer = <A>(
  context: GraphQLContext,
  change: (viewer: Viewer) => Effect.Effect<A, ShowNotFound | StoreFailed, GraphQLServices>,
) =>
  context.viewer === null
    ? Promise.reject(unauthenticated())
    : context.run(
        change(context.viewer).pipe(
          Effect.catchTags({
            ShowNotFound: () => Effect.fail(notFound("We have no show with that id.")),
            StoreFailed: () => Effect.fail(internal()),
          }),
        ),
      );

builder.mutationType({
  fields: (t) => ({
    follow: t.field({
      type: ShowRef,
      description: "Follows a show for the signed-in viewer, who then hears about its changes.",
      args: { showId: t.arg.id({ required: true }) },
      resolve: (_, args, context) =>
        asViewer(context, (viewer) =>
          follow(viewer.identity, ShowId.make(args.showId)).pipe(Effect.map(({ show }) => show)),
        ),
    }),
    unfollow: t.field({
      type: ShowRef,
      description: "Stops following a show.",
      args: { showId: t.arg.id({ required: true }) },
      resolve: (_, args, context) =>
        asViewer(context, (viewer) =>
          unfollow(viewer.identity, ShowId.make(args.showId)).pipe(Effect.map(({ show }) => show)),
        ),
    }),
  }),
});

const instant = (name: string, value: string) =>
  Option.match(DateTime.make(value), {
    onNone: () => Effect.fail(badInput(`${name} is not an ISO 8601 time.`)),
    onSome: (time) => Effect.succeed(DateTime.toUtc(time)),
  });

builder.queryType({
  fields: (t) => ({
    schedule: t.field({
      type: [ScheduledReleaseRef],
      description: "Releases with from <= airsAt < to, earliest first. The window may be at most 31 days.",
      args: { from: t.arg.string({ required: true }), to: t.arg.string({ required: true }) },
      resolve: (_, args, context) =>
        context.run(
          Effect.gen(function* () {
            const from = yield* instant("from", args.from);
            const to = yield* instant("to", args.to);
            if (DateTime.isGreaterThan(to, DateTime.addDuration(from, maxWindow))) {
              return yield* Effect.fail(badInput("The window may be at most 31 days."));
            }
            return yield* releasesBetween(from, to).pipe(Effect.mapError(internal));
          }),
        ),
    }),
    show: t.field({
      type: ShowRef,
      nullable: true,
      args: { id: t.arg.id({ required: true }) },
      resolve: (_, args, context) =>
        context.run(
          Catalog.use((catalog) => catalog.show(ShowId.make(args.id))).pipe(
            Effect.catchTags({
              ShowNotFound: () => Effect.succeed(null),
              StoreFailed: () => Effect.fail(internal()),
            }),
          ),
        ),
    }),
    shows: t.field({
      type: [ShowRef],
      description: `Shows whose title contains the text, best match first. At most ${maxItems}.`,
      args: { search: t.arg.string({ required: true }), limit: t.arg.int({ defaultValue: 20 }) },
      resolve: (_, args, context) =>
        context.run(
          Effect.gen(function* () {
            const limit = args.limit ?? 20;
            if (limit < 1 || limit > maxItems) {
              return yield* Effect.fail(badInput(`limit must be from 1 to ${maxItems}.`));
            }
            return yield* Catalog.use((catalog) => catalog.searchShows(args.search, limit)).pipe(
              Effect.mapError(internal),
            );
          }),
        ),
    }),
    seasonShows: t.field({
      type: [ShowRef],
      description: `Shows that started in a season, earliest start first. At most ${maxItems}.`,
      args: {
        season: t.arg({ type: Season, required: true }),
        year: t.arg.int({ required: true }),
        limit: t.arg.int({ defaultValue: maxItems }),
      },
      resolve: (_, args, context) =>
        context.run(
          Effect.gen(function* () {
            const limit = args.limit ?? maxItems;
            if (limit < 1 || limit > maxItems) {
              return yield* Effect.fail(badInput(`limit must be from 1 to ${maxItems}.`));
            }
            return yield* Catalog.use((catalog) => catalog.seasonShows(args.season, args.year, limit)).pipe(
              Effect.mapError(internal),
            );
          }),
        ),
    }),
    updates: t.field({
      type: [ShowUpdateRef],
      description: `Updates the sync saw at or after since, newest first, for the given shows or all of them. since may be at most 30 days back, and showIds and limit at most ${maxItems}.`,
      args: {
        since: t.arg.string({ required: true }),
        showIds: t.arg.idList({ required: false }),
        limit: t.arg.int({ defaultValue: 50 }),
      },
      resolve: (_, args, context) =>
        context.run(
          Effect.gen(function* () {
            const since = yield* instant("since", args.since);
            const limit = args.limit ?? 50;
            const showIds = args.showIds ?? null;
            if (DateTime.isLessThan(since, DateTime.subtractDuration(yield* DateTime.now, updatesGoBack))) {
              return yield* Effect.fail(badInput("since may be at most 30 days back."));
            }
            if (limit < 1 || limit > maxItems || (showIds !== null && showIds.length > maxItems)) {
              return yield* Effect.fail(badInput(`limit and showIds may be at most ${maxItems}.`));
            }
            return yield* Catalog.use((catalog) =>
              catalog.recentUpdates(since, showIds === null ? "all" : showIds.map((id) => ShowId.make(id)), limit),
            ).pipe(Effect.mapError(internal));
          }),
        ),
    }),
    viewer: t.field({
      type: ViewerRef,
      nullable: true,
      description: "The signed-in user, or null.",
      resolve: (_, __, context) => context.viewer,
    }),
  }),
});

export const schema = builder.toSchema();
