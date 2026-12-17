import { index, integer, primaryKey, sqliteTable, text } from "void/schema-d1";

/** Times are epoch milliseconds in UTC. */
export const shows = sqliteTable("shows", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  imageUrl: text("image_url"),
  thumbnailUrl: text("thumbnail_url"),
  bannerUrl: text("banner_url"),
  episodes: integer("episodes"),
  format: text("format"),
  status: text("status"),
  season: text("season"),
  year: integer("year"),
  startDate: text("start_date"),
  endDate: text("end_date"),
  episodeMinutes: integer("episode_minutes"),
  sequelNumber: integer("sequel_number"),
});

/** Every site id of a show, its own id included. A site id belongs to one show. */
export const showSiteIds = sqliteTable(
  "show_site_ids",
  {
    siteId: text("site_id").primaryKey(),
    showId: text("show_id")
      .notNull()
      .references(() => shows.id),
  },
  (table) => [index("show_site_ids_show").on(table.showId)],
);

export const releases = sqliteTable(
  "releases",
  {
    key: text("key").primaryKey(),
    showId: text("show_id")
      .notNull()
      .references(() => shows.id),
    episode: integer("episode").notNull(),
    kind: text("kind").notNull(),
    region: text("region").notNull(),
    airsAt: integer("airs_at").notNull(),
    /** How many times this release has changed. An update's id carries the revision it created. */
    revision: integer("revision").notNull().default(0),
  },
  (table) => [
    index("releases_airs_at").on(table.airsAt),
    index("releases_show_airs_at").on(table.showId, table.airsAt),
  ],
);

/** `change` is the domain Change encoded as JSON by its Schema. A sequel's update has no release. */
export const updates = sqliteTable(
  "updates",
  {
    id: text("id").primaryKey(),
    showId: text("show_id")
      .notNull()
      .references(() => shows.id),
    detectedAt: integer("detected_at").notNull(),
    change: text("change").notNull(),
  },
  (table) => [index("updates_show_detected").on(table.showId, table.detectedAt)],
);

export const follows = sqliteTable(
  "follows",
  {
    platform: text("platform").notNull(),
    userId: text("user_id").notNull(),
    showId: text("show_id")
      .notNull()
      .references(() => shows.id),
    since: integer("since").notNull(),
  },
  (table) => [primaryKey({ columns: [table.platform, table.userId, table.showId] })],
);

/** One row per update and follower once a run claims it. `status` is claimed, sent or failed. */
export const deliveries = sqliteTable(
  "deliveries",
  {
    updateId: text("update_id")
      .notNull()
      .references(() => updates.id),
    platform: text("platform").notNull(),
    userId: text("user_id").notNull(),
    status: text("status").notNull(),
    attempts: integer("attempts").notNull(),
    claimedAt: integer("claimed_at").notNull(),
    deliveredAt: integer("delivered_at"),
  },
  (table) => [primaryKey({ columns: [table.updateId, table.platform, table.userId] })],
);

/** How far into each source's changes the sync job has read. */
export const sourceCursors = sqliteTable("source_cursors", {
  source: text("source").primaryKey(),
  position: integer("position").notNull(),
});
