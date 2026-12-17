import { readdirSync, readFileSync } from "node:fs";

import type { Messengers, Source } from "@blue-orchid/core";
import { Catalog, Cursors, deliverNotifications, Subscriptions, syncSchedule } from "@blue-orchid/core";
import { fakeSource, frieren, makeInMemory, release, show as showWith } from "@blue-orchid/core/testing";
import { ChatIdentity, releaseKey, Show, ShowId, Update, UpdateId } from "@blue-orchid/domain";
import { describe, expect, it } from "@effect/vitest";
import { DateTime, Effect, Layer, Option } from "effect";
import { TestClock } from "effect/testing";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import { createDb } from "void/db";

import { makeStore } from "../server/store.ts";

const migrations = new URL("../db/migrations/", import.meta.url);

/** The store on a fresh local D1, the one `pnpm dev` runs, with every migration applied. */
const localStore = Effect.acquireRelease(
  Effect.promise(async () => {
    const miniflare = new Miniflare(
      convertV4MiniflareOptions({ modules: true, script: "export default {}", d1Databases: ["DB"] }),
    );
    const d1 = await miniflare.getD1Database("DB");
    for (const file of readdirSync(migrations)
      .filter((name) => name.endsWith(".sql"))
      .toSorted()) {
      const statements = readFileSync(new URL(file, migrations), "utf8")
        .split("--> statement-breakpoint")
        .map((statement) => statement.trim())
        .filter((statement) => statement.length > 0);
      await d1.batch(statements.map((statement) => d1.prepare(statement)));
    }
    return { miniflare, store: makeStore(createDb(d1)) };
  }),
  ({ miniflare }) => Effect.promise(() => miniflare.dispose()),
).pipe(Effect.map(({ store }) => store));

const reader = new ChatIdentity({ platform: "discord", userId: "1001" });
const at = (iso: string) => DateTime.makeUnsafe(iso);

const show = (id: string, siteIds: ReadonlyArray<string> = []) =>
  new Show({
    id: ShowId.make(id),
    title: `Show ${id}`,
    imageUrl: null,
    thumbnailUrl: null,
    bannerUrl: null,
    episodes: null,
    format: null,
    status: null,
    season: null,
    year: null,
    startDate: null,
    endDate: null,
    episodeMinutes: null,
    sequelNumber: null,
    siteIds: [id, ...siteIds].map((site) => ShowId.make(site)),
  });

const started = (id: string, season: "fall" | "winter", startDate: string) =>
  showWith({ id: ShowId.make(id), title: id, season, startDate, siteIds: [ShowId.make(id)] });

/** A show as a listing names it, with its poster. */
const listed = (id: string) =>
  showWith({
    id: ShowId.make(id),
    siteIds: [ShowId.make(id)],
    imageUrl: `https://p/${id}.jpg`,
    thumbnailUrl: `https://t/${id}.jpg`,
  });

const announced = (id: string, iso: string) =>
  new Update({
    id: UpdateId.make(`${id}:sequel:2`),
    detectedAt: at(iso),
    change: { _tag: "SequelAnnounced", showId: ShowId.make(id), sequelNumber: 2 },
  });

describe("store on D1", () => {
  it.effect(
    "syncs and delivers a moved episode to a follower once, and a second run changes nothing",
    Effect.fn(function* () {
      yield* TestClock.setTime(DateTime.toEpochMillis(at("2026-01-05T00:00:00Z")));
      const store = yield* localStore;
      const memory = yield* makeInMemory({});
      const moved = release({ airsAt: at("2026-01-09T16:30:00Z") });
      const source = fakeSource({
        changes: (since) => Effect.succeed([{ id: frieren.id, changedAt: since }]),
        load: () => Effect.succeed(Option.some({ show: frieren, releases: [moved] })),
      });
      const run = <A, E>(effect: Effect.Effect<A, E, Catalog | Cursors | Subscriptions | Source | Messengers>) =>
        effect.pipe(Effect.provide(store), Effect.provide(Layer.merge(memory.layer, source)));

      yield* run(
        Catalog.use((catalog) =>
          catalog.save({ shows: [frieren], releases: [{ release: release(), revision: 0 }], updates: [] }),
        ),
      );
      yield* run(Subscriptions.use((subscriptions) => subscriptions.follow(reader, frieren.id)));

      // The first run starts the cursor, and the later ones read the changes since it.
      expect(yield* run(syncSchedule())).toMatchObject({ changed: 0, updates: 0 });
      expect(yield* run(syncSchedule())).toMatchObject({ changed: 1, releases: 1, updates: 1 });
      yield* run(deliverNotifications());
      expect(yield* run(syncSchedule())).toMatchObject({ changed: 1, releases: 1, updates: 0 });
      yield* run(deliverNotifications());

      expect((yield* memory.sent).map((sent) => sent.userId)).toEqual(["1001"]);
      const stored = yield* run(Catalog.use((catalog) => catalog.releasesByKey([releaseKey(moved)])));
      expect(stored.map((row) => DateTime.formatIso(row.release.airsAt))).toEqual(["2026-01-09T16:30:00.000Z"]);
    }),
  );

  it.effect(
    "syncs and delivers a new season to a follower once, through repeated runs and an older snapshot",
    Effect.fn(function* () {
      yield* TestClock.setTime(DateTime.toEpochMillis(at("2026-01-05T00:00:00Z")));
      const store = yield* localStore;
      const memory = yield* makeInMemory({});
      const source = fakeSource({
        changes: (since) => Effect.succeed([{ id: frieren.id, changedAt: since }]),
        load: () => Effect.succeed(Option.some({ show: showWith({ sequelNumber: 2 }), releases: [release()] })),
      });
      const run = <A, E>(effect: Effect.Effect<A, E, Catalog | Cursors | Subscriptions | Source | Messengers>) =>
        effect.pipe(Effect.provide(store), Effect.provide(Layer.merge(memory.layer, source)));
      const saveFrieren = run(
        Catalog.use((catalog) =>
          catalog.save({ shows: [frieren], releases: [{ release: release(), revision: 0 }], updates: [] }),
        ),
      );

      yield* saveFrieren;
      yield* run(Subscriptions.use((subscriptions) => subscriptions.follow(reader, frieren.id)));
      yield* run(syncSchedule());
      expect(yield* run(syncSchedule())).toMatchObject({ changed: 1, updates: 1 });
      yield* run(deliverNotifications());
      expect(yield* run(syncSchedule())).toMatchObject({ changed: 1, updates: 0 });
      // A run that loaded the show before the announcement saves last; the next run finds season 2 again.
      yield* saveFrieren;
      yield* run(syncSchedule());
      yield* run(deliverNotifications());

      expect((yield* memory.sent).map((sent) => sent.reply)).toMatchObject([
        { _tag: "ShowUpdate", update: { change: { _tag: "SequelAnnounced", sequelNumber: 2 } } },
      ]);
      const stored = yield* run(Catalog.use((catalog) => catalog.showsById([frieren.id])));
      expect(stored.map((each) => each.sequelNumber)).toEqual([2]);
    }),
  );

  it.effect(
    "lists recent updates newest first, of the given shows however many, or of all of them",
    Effect.fn(function* () {
      const store = yield* localStore;
      const [a, b, c] = [show("tvmaze:1"), show("tvmaze:2"), show("tvmaze:3")];
      const found = yield* Effect.gen(function* () {
        const catalog = yield* Catalog;
        yield* catalog.save({
          shows: [a, b, c],
          releases: [],
          updates: [
            announced(a.id, "2026-01-01T00:00:00Z"),
            announced(b.id, "2026-01-03T00:00:00Z"),
            announced(c.id, "2026-01-02T00:00:00Z"),
          ],
        });
        // More ids than one D1 statement can bind.
        const many = [...Array.from({ length: 150 }, (_, index) => ShowId.make(`tvmaze:x${index}`)), a.id, c.id];
        return {
          mine: yield* catalog.recentUpdates(at("2026-01-01T12:00:00Z"), many, 10),
          all: yield* catalog.recentUpdates(at("2026-01-01T00:00:00Z"), "all", 2),
        };
      }).pipe(Effect.provide(store));
      expect(found.mine.map((row) => row.show.id)).toEqual([c.id]);
      expect(found.all.map((row) => row.update.id)).toEqual([`${b.id}:sequel:2`, `${c.id}:sequel:2`]);
    }),
  );

  it.effect(
    "moves a cursor forward only, so a late run never takes it back",
    Effect.fn(function* () {
      const store = yield* localStore;
      const read = yield* Effect.gen(function* () {
        const cursors = yield* Cursors;
        const before = yield* cursors.get("fake");
        yield* cursors.advance("fake", at("2026-01-05T10:00:00Z"));
        yield* cursors.advance("fake", at("2026-01-05T09:00:00Z"));
        yield* cursors.advance("other", at("2026-01-01T00:00:00Z"));
        return { before, after: yield* cursors.get("fake") };
      }).pipe(Effect.provide(store));
      expect(read.before).toEqual(Option.none());
      expect(Option.map(read.after, DateTime.formatIso)).toEqual(Option.some("2026-01-05T10:00:00.000Z"));
    }),
  );

  it.effect(
    "claims each delivery for one of two overlapping runs",
    Effect.fn(function* () {
      const store = yield* localStore;
      const now = yield* DateTime.now;
      const change = { _tag: "EpisodeScheduled" as const, release: release() };
      const deliveries = yield* Effect.gen(function* () {
        const catalog = yield* Catalog;
        const subscriptions = yield* Subscriptions;
        yield* catalog.save({ shows: [frieren], releases: [], updates: [] });
        yield* subscriptions.follow(reader, frieren.id);
        yield* catalog.save({
          shows: [],
          releases: [{ release: change.release, revision: 1 }],
          updates: [new Update({ id: UpdateId.make("u1"), detectedAt: now, change })],
        });
        return yield* Effect.all([subscriptions.claim(10), subscriptions.claim(10)], { concurrency: 2 });
      }).pipe(Effect.provide(store));
      expect(deliveries.flat().map((delivery) => delivery.update.id)).toEqual(["u1"]);
    }),
  );

  it.effect(
    "keeps the newer time when an overlapping sync saves an older revision of a release",
    Effect.fn(function* () {
      const store = yield* localStore;
      const newer = release({ airsAt: at("2026-01-09T17:00:00Z") });
      const stored = yield* Effect.gen(function* () {
        const catalog = yield* Catalog;
        yield* catalog.save({ shows: [frieren], releases: [{ release: newer, revision: 2 }], updates: [] });
        yield* catalog.save({ shows: [], releases: [{ release: release(), revision: 1 }], updates: [] });
        return yield* catalog.releasesByKey([releaseKey(newer)]);
      }).pipe(Effect.provide(store));
      expect(stored.map((row) => [DateTime.formatIso(row.release.airsAt), row.revision])).toEqual([
        ["2026-01-09T17:00:00.000Z", 2],
      ]);
    }),
  );

  it.effect(
    "never lets an overlapping run that started earlier roll a release back, and stores no update for a lost write",
    Effect.fn(function* () {
      const store = yield* localStore;
      const key = releaseKey(release());
      const first = release({ airsAt: at("2026-01-09T17:00:00Z") });
      const older = release({ airsAt: at("2026-01-09T15:00:00Z") });
      const result = yield* Effect.gen(function* () {
        const catalog = yield* Catalog;
        const subscriptions = yield* Subscriptions;
        yield* catalog.save({ shows: [frieren], releases: [], updates: [] });
        yield* subscriptions.follow(reader, frieren.id);
        // The later run stores revision 1.
        yield* catalog.save({
          shows: [],
          releases: [{ release: first, revision: 1 }],
          updates: [
            new Update({
              id: UpdateId.make(`${key}:r1`),
              detectedAt: at("2026-01-05T10:00:00Z"),
              change: { _tag: "EpisodeScheduled", release: first },
            }),
          ],
        });
        // A run that started earlier read revision 1 late, and proposes its older time as revision 2.
        yield* catalog.save({
          shows: [],
          releases: [{ release: older, revision: 2 }],
          updates: [
            new Update({
              id: UpdateId.make(`${key}:r2`),
              detectedAt: at("2026-01-05T09:59:00Z"),
              change: { _tag: "EpisodeRescheduled", release: older, previousAirsAt: first.airsAt },
            }),
          ],
        });
        // A run that read nothing proposes revision 1 again, with another time.
        yield* catalog.save({
          shows: [],
          releases: [{ release: older, revision: 1 }],
          updates: [
            new Update({
              id: UpdateId.make(`${key}:r1`),
              detectedAt: at("2026-01-05T10:00:30Z"),
              change: { _tag: "EpisodeScheduled", release: older },
            }),
          ],
        });
        return {
          stored: yield* catalog.releasesByKey([key]),
          claimed: yield* subscriptions.claim(10),
        };
      }).pipe(Effect.provide(store));
      expect(result.stored.map((row) => [DateTime.formatIso(row.release.airsAt), row.revision])).toEqual([
        ["2026-01-09T17:00:00.000Z", 1],
      ]);
      expect(result.claimed.map((delivery) => delivery.update.id)).toEqual([`${key}:r1`]);
    }),
  );

  it.effect(
    "finds a show by any of its site ids, and a site id two shows claim goes to the one saved last",
    Effect.fn(function* () {
      const store = yield* localStore;
      const found = yield* Effect.gen(function* () {
        const catalog = yield* Catalog;
        yield* catalog.save({ shows: [frieren], releases: [], updates: [] });
        const before = yield* catalog.show(ShowId.make("myanimelist:52991"));
        yield* catalog.save({ shows: [show("kitsu:1", ["myanimelist:52991"])], releases: [], updates: [] });
        const after = yield* catalog.show(ShowId.make("myanimelist:52991"));
        return { before, after };
      }).pipe(Effect.provide(store));
      expect(found.before.id).toBe(frieren.id);
      expect(found.before.siteIds).toEqual(["anilist:154587", "myanimelist:52991"]);
      expect(found.after.id).toBe("kitsu:1");
    }),
  );

  it.effect(
    "names the stored show that owns each known site id",
    Effect.fn(function* () {
      const store = yield* localStore;
      const owners = yield* Effect.gen(function* () {
        const catalog = yield* Catalog;
        yield* catalog.save({ shows: [frieren], releases: [], updates: [] });
        return yield* catalog.ownersOf([ShowId.make("myanimelist:52991"), ShowId.make("syoboi:1")]);
      }).pipe(Effect.provide(store));
      expect([...owners]).toEqual([["myanimelist:52991", frieren.id]]);
    }),
  );

  it.effect(
    "keeps a show's poster and banner links, and a later save replaces them",
    Effect.fn(function* () {
      const store = yield* localStore;
      const pictured = showWith({
        imageUrl: "https://p/1.jpg",
        thumbnailUrl: "https://t/1.jpg",
        bannerUrl: "https://b/1.jpg",
      });
      const moved = showWith({
        imageUrl: "https://p/1.jpg",
        thumbnailUrl: "https://t/1.jpg",
        bannerUrl: "https://b/2.jpg",
      });
      const read = yield* Effect.gen(function* () {
        const catalog = yield* Catalog;
        yield* catalog.save({ shows: [pictured], releases: [], updates: [] });
        const first = yield* catalog.show(pictured.id);
        yield* catalog.save({ shows: [moved], releases: [], updates: [] });
        return { first, second: yield* catalog.show(pictured.id) };
      }).pipe(Effect.provide(store));
      expect(read.first).toEqual(pictured);
      expect(read.second.bannerUrl).toBe("https://b/2.jpg");
    }),
  );

  it.effect(
    "lists a season's shows, earliest start first, up to a limit",
    Effect.fn(function* () {
      const store = yield* localStore;
      const titles = yield* Effect.gen(function* () {
        const catalog = yield* Catalog;
        yield* catalog.save({
          shows: [
            started("late", "fall", "2023-10-20"),
            started("early", "fall", "2023-10-01"),
            started("winter", "winter", "2023-01-10"),
            started("last", "fall", "2023-12-01"),
          ],
          releases: [],
          updates: [],
        });
        return (yield* catalog.seasonShows("fall", 2023, 2)).map((each) => each.title);
      }).pipe(Effect.provide(store));
      expect(titles).toEqual(["early", "late"]);
    }),
  );

  it.effect(
    "stores a synced show only when the catalog lacks it, so catalog details stay",
    Effect.fn(function* () {
      const store = yield* localStore;
      const found = yield* Effect.gen(function* () {
        const catalog = yield* Catalog;
        yield* catalog.save({ shows: [frieren], releases: [], updates: [] });
        yield* catalog.save({
          shows: [],
          showsIfMissing: [show(frieren.id), show("syoboi:6000")],
          releases: [],
          updates: [],
        });
        return { known: yield* catalog.show(frieren.id), added: yield* catalog.show(ShowId.make("syoboi:6000")) };
      }).pipe(Effect.provide(store));
      expect(found.known).toEqual(frieren);
      expect(found.added.title).toBe("Show syoboi:6000");
    }),
  );

  it.effect(
    "gives a known show a listing's poster only when it has none",
    Effect.fn(function* () {
      const store = yield* localStore;
      const posters = yield* Effect.gen(function* () {
        const catalog = yield* Catalog;
        yield* catalog.save({
          shows: [show("tvmaze:1"), started("tvmaze:2", "fall", "2023-10-01")],
          releases: [],
          updates: [],
        });
        yield* catalog.save({
          shows: [],
          showsIfMissing: [
            showWith({ id: ShowId.make("tvmaze:2"), siteIds: [ShowId.make("tvmaze:2")], imageUrl: "https://p/2a.jpg" }),
          ],
          releases: [],
          updates: [],
        });
        yield* catalog.save({
          shows: [],
          showsIfMissing: [listed("tvmaze:1"), listed("tvmaze:2")],
          releases: [],
          updates: [],
        });
        const one = yield* catalog.show(ShowId.make("tvmaze:1"));
        const two = yield* catalog.show(ShowId.make("tvmaze:2"));
        return { one: [one.imageUrl, one.thumbnailUrl, one.title], two: [two.imageUrl, two.thumbnailUrl] };
      }).pipe(Effect.provide(store));
      expect(posters.one).toEqual(["https://p/tvmaze:1.jpg", "https://t/tvmaze:1.jpg", "Show tvmaze:1"]);
      expect(posters.two).toEqual(["https://p/2a.jpg", "https://t/tvmaze:2.jpg"]);
    }),
  );

  it.effect(
    "saves a catalog slice's 1,000 shows, and more releases than one statement can bind",
    Effect.fn(function* () {
      const store = yield* localStore;
      const shows = Array.from({ length: 1000 }, (_, index) => show(`anilist:${index}`, [`myanimelist:${index}`]));
      const releases = shows.slice(0, 30).flatMap((each) =>
        Array.from({ length: 10 }, (_, episode) => ({
          release: release({ showId: each.id, episode: episode + 1 }),
          revision: 0,
        })),
      );
      const stored = yield* Effect.gen(function* () {
        const catalog = yield* Catalog;
        yield* catalog.save({ shows, releases, updates: [] });
        return {
          releases: yield* catalog.releasesBetween(at("2026-01-01T00:00:00Z"), at("2026-02-01T00:00:00Z")),
          last: yield* catalog.show(ShowId.make("myanimelist:999")),
        };
      }).pipe(Effect.provide(store));
      expect(stored.releases).toHaveLength(300);
      expect(stored.last.id).toBe("anilist:999");
    }),
  );

  it.effect(
    "finds each show's next release in one call, leaving out shows with none",
    Effect.fn(function* () {
      const store = yield* localStore;
      const other = showWith({ id: ShowId.make("anilist:2"), siteIds: [ShowId.make("anilist:2")], title: "Other" });
      const quiet = showWith({ id: ShowId.make("anilist:3"), siteIds: [ShowId.make("anilist:3")], title: "Quiet" });
      const rows = [
        release({ episode: 1, airsAt: at("2026-01-01T15:00:00Z") }),
        release({ episode: 3, airsAt: at("2026-01-16T15:00:00Z") }),
        release({ episode: 2, airsAt: at("2026-01-09T15:00:00Z") }),
        release({ showId: other.id, episode: 5, airsAt: at("2026-01-10T15:00:00Z") }),
      ];
      const next = yield* Catalog.use((catalog) =>
        catalog
          .save({
            shows: [frieren, other, quiet],
            releases: rows.map((row) => ({ release: row, revision: 0 })),
            updates: [],
          })
          .pipe(Effect.andThen(catalog.nextReleases([frieren.id, other.id, quiet.id], at("2026-01-05T00:00:00Z")))),
      ).pipe(Effect.provide(store));
      expect([...next].map(([id, row]) => [id, row.episode])).toEqual([
        [frieren.id, 2],
        [other.id, 5],
      ]);
    }),
  );

  it.effect(
    "stops several follows in one call, and only the caller's",
    Effect.fn(function* () {
      const store = yield* localStore;
      const other = showWith({ id: ShowId.make("anilist:2"), siteIds: [ShowId.make("anilist:2")], title: "Other" });
      const someoneElse = new ChatIdentity({ platform: "discord", userId: "2002" });
      const result = yield* Effect.gen(function* () {
        const catalog = yield* Catalog;
        const subscriptions = yield* Subscriptions;
        yield* catalog.save({ shows: [frieren, other], releases: [], updates: [] });
        yield* subscriptions.follow(reader, frieren.id);
        yield* subscriptions.follow(reader, other.id);
        yield* subscriptions.follow(someoneElse, frieren.id);
        const removed = yield* subscriptions.unfollow(reader, [frieren.id, other.id, ShowId.make("anilist:404")]);
        const again = yield* subscriptions.unfollow(reader, [frieren.id]);
        return {
          removed,
          again,
          mine: yield* subscriptions.followed(reader),
          theirs: yield* subscriptions.followed(someoneElse),
        };
      }).pipe(Effect.provide(store));
      expect(result.removed).toBe(2);
      expect(result.again).toBe(0);
      expect(result.mine).toEqual([]);
      expect(result.theirs.map((followedShow) => followedShow.id)).toEqual([frieren.id]);
    }),
  );
});
