import { ChatIdentity, releaseKey, ShowId, SourceUnavailable } from "@blue-orchid/domain";
import type { Release } from "@blue-orchid/domain";
import { describe, expect, it } from "@effect/vitest";
import { DateTime, Effect, Layer, Option, Ref } from "effect";
import { TestClock } from "effect/testing";

import { deliverNotifications } from "../notifications/deliver.ts";
import { Catalog } from "../ports/Catalog.ts";
import type { Source } from "../ports/Source.ts";
import { Subscriptions } from "../ports/Subscriptions.ts";
import { frieren, release, show } from "../testing/fixtures.ts";
import { makeInMemory } from "../testing/InMemory.ts";
import { fakeSource } from "../testing/source.ts";
import { reconcileParts, syncSchedule } from "./sync.ts";

const reader = new ChatIdentity({ platform: "discord", userId: "1001" });
const at = (iso: string) => DateTime.makeUnsafe(iso);
const monday = at("2026-01-05T00:00:00Z");
const unavailable = new SourceUnavailable({ source: "fake", cause: "down" });

/** A source that lists Frieren as changed on every read, with a release the test moves between runs. */
const makeSource = Effect.fn("makeSource")(function* (initial: Release, answers: Partial<Source["Service"]> = {}) {
  const current = yield* Ref.make(initial);
  const layer = fakeSource({
    changes: (since) => Effect.succeed([{ id: initial.showId, changedAt: since }]),
    load: () => Ref.get(current).pipe(Effect.map((r) => Option.some({ show: frieren, releases: [r] }))),
    ...answers,
  });
  return { layer, move: (iso: string) => Ref.set(current, release({ airsAt: at(iso) })) };
});

/** One run in every turn of the rotation, so each due show is loaded once. Returns the updates recorded. */
const syncEveryTurn = Effect.fn("syncEveryTurn")(function* () {
  let updates = 0;
  for (let turn = 0; turn < reconcileParts; turn++) {
    updates += (yield* syncSchedule()).updates;
    yield* TestClock.adjust("30 minutes");
  }
  return updates;
});

describe("syncSchedule then deliverNotifications", () => {
  it.effect(
    "files a source's release under the stored show that has its site id, so that show's followers hear of it",
    Effect.fn(function* () {
      yield* TestClock.setTime(DateTime.toEpochMillis(monday));
      const memory = yield* makeInMemory({ shows: [frieren], releases: [release()] });
      const alias = ShowId.make("myanimelist:52991");
      const named = show({ id: alias, title: "葬送のフリーレン", siteIds: [alias] });
      const source = fakeSource({
        airing: () => Effect.succeed([alias]),
        load: () =>
          Effect.succeed(
            Option.some({ show: named, releases: [release({ showId: alias, airsAt: at("2026-01-09T16:30:00Z") })] }),
          ),
      });
      const layer = Layer.merge(memory.layer, source);

      yield* Subscriptions.use((subscriptions) => subscriptions.follow(reader, frieren.id)).pipe(Effect.provide(layer));
      expect(yield* syncEveryTurn().pipe(Effect.provide(layer))).toBe(1);
      expect(yield* syncEveryTurn().pipe(Effect.provide(layer))).toBe(0);
      yield* deliverNotifications().pipe(Effect.provide(layer));

      const sent = yield* memory.sent;
      expect(sent).toHaveLength(1);
      expect(sent[0]?.reply).toMatchObject({ _tag: "ShowUpdate", update: { change: { _tag: "EpisodeRescheduled" } } });
      // The show keeps its id and follows, and takes the details the source gives now.
      const stored = yield* Catalog.use((catalog) => catalog.show(alias)).pipe(Effect.provide(layer));
      expect(stored).toMatchObject({ id: frieren.id, title: "葬送のフリーレン", siteIds: [frieren.id, alias] });
    }),
  );

  it.effect(
    "tells a follower once when a changed show's episode moves, and a second run changes nothing",
    Effect.fn(function* () {
      yield* TestClock.setTime(DateTime.toEpochMillis(monday));
      const memory = yield* makeInMemory({ shows: [frieren], releases: [release()] });
      const source = yield* makeSource(release({ airsAt: at("2026-01-09T16:30:00Z") }));
      const layer = Layer.merge(memory.layer, source.layer);
      const sync = syncSchedule().pipe(Effect.provide(layer));

      yield* Subscriptions.use((subscriptions) => subscriptions.follow(reader, frieren.id)).pipe(Effect.provide(layer));
      // The first run has no cursor yet, so it reads no changes and starts the cursor.
      expect(yield* sync).toEqual({ changed: 0, reconciled: 0, notLoaded: 0, releases: 0, updates: 0 });
      expect(yield* sync).toEqual({ changed: 1, reconciled: 0, notLoaded: 0, releases: 1, updates: 1 });
      yield* deliverNotifications().pipe(Effect.provide(layer));
      expect(yield* sync).toEqual({ changed: 1, reconciled: 0, notLoaded: 0, releases: 1, updates: 0 });
      yield* deliverNotifications().pipe(Effect.provide(layer));

      const sent = yield* memory.sent;
      expect(sent).toHaveLength(1);
      expect(sent[0]?.userId).toBe("1001");
      expect(sent[0]?.reply).toMatchObject({ _tag: "ShowUpdate", update: { change: { _tag: "EpisodeRescheduled" } } });
    }),
  );

  it.effect(
    "records every move, even back to an earlier time",
    Effect.fn(function* () {
      const memory = yield* makeInMemory({
        shows: [frieren],
        releases: [release({ airsAt: at("2026-01-09T15:00:00Z") })],
      });
      const source = yield* makeSource(release({ airsAt: at("2026-01-09T16:00:00Z") }));
      const layer = Layer.merge(memory.layer, source.layer);
      yield* syncSchedule().pipe(Effect.provide(layer));
      yield* syncSchedule().pipe(Effect.provide(layer));
      yield* source.move("2026-01-09T15:00:00Z");
      yield* syncSchedule().pipe(Effect.provide(layer));
      yield* source.move("2026-01-09T16:00:00Z");
      yield* syncSchedule().pipe(Effect.provide(layer));
      expect((yield* memory.updates).map((update) => update.id)).toHaveLength(3);
    }),
  );

  it.effect(
    "keeps the first of two saves of the same revision, so the release matches its update",
    Effect.fn(function* () {
      const memory = yield* makeInMemory({ shows: [frieren], releases: [release()] });
      const save = (iso: string) =>
        Catalog.use((catalog) =>
          catalog.save({ shows: [], releases: [{ release: release({ airsAt: at(iso) }), revision: 1 }], updates: [] }),
        ).pipe(Effect.provide(memory.layer));
      yield* save("2026-01-09T16:00:00Z");
      yield* save("2026-01-09T17:00:00Z");
      const [stored] = yield* Catalog.use((catalog) => catalog.releasesByKey([releaseKey(release())])).pipe(
        Effect.provide(memory.layer),
      );
      expect(stored && DateTime.formatIso(stored.release.airsAt)).toBe("2026-01-09T16:00:00.000Z");
    }),
  );
});

describe("syncSchedule's cursor", () => {
  it.effect(
    "reads changes from a little before the last run, and loads only the shows the catalog has",
    Effect.fn(function* () {
      yield* TestClock.setTime(DateTime.toEpochMillis(monday));
      const memory = yield* makeInMemory({ shows: [frieren] });
      const asked: Array<string> = [];
      const loadedIds: Array<string> = [];
      const layer = Layer.merge(
        memory.layer,
        fakeSource({
          changes: (since) =>
            Effect.sync(() => {
              asked.push(DateTime.formatIso(since));
              return [
                { id: ShowId.make("thetvdb:1"), changedAt: since },
                { id: frieren.id, changedAt: since },
              ];
            }),
          load: (id) =>
            Effect.sync(() => {
              loadedIds.push(id);
              return Option.none();
            }),
        }),
      );
      yield* syncSchedule().pipe(Effect.provide(layer));
      yield* TestClock.adjust("30 minutes");
      yield* syncSchedule().pipe(Effect.provide(layer));

      expect(asked).toEqual(["2026-01-04T23:55:00.000Z"]);
      expect(loadedIds).toEqual([frieren.id]);
      expect(Option.map(yield* memory.cursor("fake"), DateTime.formatIso)).toEqual(
        Option.some("2026-01-05T00:25:00.000Z"),
      );
    }),
  );

  it.effect(
    "stays where it was when the changes can't be read, so the next run reads them again",
    Effect.fn(function* () {
      yield* TestClock.setTime(DateTime.toEpochMillis(monday));
      const memory = yield* makeInMemory({ shows: [frieren] });
      const down = yield* Ref.make(false);
      const source = yield* makeSource(release(), {
        changes: (since) =>
          Ref.get(down).pipe(
            Effect.flatMap((isDown) =>
              isDown ? Effect.fail(unavailable) : Effect.succeed([{ id: frieren.id, changedAt: since }]),
            ),
          ),
      });
      const layer = Layer.merge(memory.layer, source.layer);
      yield* syncSchedule().pipe(Effect.provide(layer));
      const started = yield* memory.cursor("fake");

      yield* Ref.set(down, true);
      yield* TestClock.adjust("30 minutes");
      expect((yield* syncSchedule().pipe(Effect.provide(layer))).updates).toBe(0);
      expect(yield* memory.cursor("fake")).toEqual(started);

      yield* Ref.set(down, false);
      expect((yield* syncSchedule().pipe(Effect.provide(layer))).updates).toBe(1);
    }),
  );

  it.effect(
    "works off a gap 100 shows a run, oldest first, without skipping one",
    Effect.fn(function* () {
      yield* TestClock.setTime(DateTime.toEpochMillis(monday));
      const many = Array.from({ length: 150 }, (_, index) => {
        const id = ShowId.make(`thetvdb:${index}`);
        return show({ id, siteIds: [id] });
      });
      const memory = yield* makeInMemory({ shows: many });
      const layer = Layer.merge(
        memory.layer,
        fakeSource({
          changes: (since) =>
            Effect.succeed(
              many
                .map((each, index) => ({ id: each.id, changedAt: DateTime.add(monday, { seconds: index }) }))
                .filter((change) => DateTime.isGreaterThanOrEqualTo(change.changedAt, since)),
            ),
          load: (id) =>
            Effect.succeed(
              Option.some({
                show: many.find((each) => each.id === id) ?? frieren,
                releases: [release({ showId: id })],
              }),
            ),
        }),
      );
      yield* syncSchedule().pipe(Effect.provide(layer));
      yield* TestClock.adjust("30 minutes");

      expect(yield* syncSchedule().pipe(Effect.provide(layer))).toMatchObject({ changed: 100, updates: 100 });
      expect(Option.map(yield* memory.cursor("fake"), DateTime.formatIso)).toEqual(
        Option.some("2026-01-05T00:01:40.000Z"),
      );
      expect(yield* syncSchedule().pipe(Effect.provide(layer))).toMatchObject({ changed: 50, updates: 50 });
      expect(yield* syncSchedule().pipe(Effect.provide(layer))).toMatchObject({ changed: 0, updates: 0 });
    }),
  );

  it.effect(
    "takes every show changed at the same moment in one run, so the cursor can pass that moment",
    Effect.fn(function* () {
      yield* TestClock.setTime(DateTime.toEpochMillis(monday));
      const many = Array.from({ length: 150 }, (_, index) => {
        const id = ShowId.make(`thetvdb:${index}`);
        return show({ id, siteIds: [id] });
      });
      const memory = yield* makeInMemory({ shows: many });
      const layer = Layer.merge(
        memory.layer,
        fakeSource({
          changes: (since) =>
            Effect.succeed(
              DateTime.isLessThanOrEqualTo(since, monday)
                ? many.map((each) => ({ id: each.id, changedAt: monday }))
                : [],
            ),
          load: (id) => Effect.succeed(Option.some({ show: frieren, releases: [release({ showId: id })] })),
        }),
      );
      yield* syncSchedule().pipe(Effect.provide(layer));
      yield* TestClock.adjust("30 minutes");

      expect(yield* syncSchedule().pipe(Effect.provide(layer))).toMatchObject({ changed: 150, updates: 150 });
      expect(yield* syncSchedule().pipe(Effect.provide(layer))).toMatchObject({ changed: 0, updates: 0 });
    }),
  );

  it.effect(
    "starts again from now when the cursor is older than a rotation or two",
    Effect.fn(function* () {
      yield* TestClock.setTime(DateTime.toEpochMillis(monday));
      const memory = yield* makeInMemory({ shows: [frieren] });
      const source = yield* makeSource(release());
      const layer = Layer.merge(memory.layer, source.layer);
      yield* syncSchedule().pipe(Effect.provide(layer));
      yield* TestClock.adjust("7 hours");

      expect((yield* syncSchedule().pipe(Effect.provide(layer))).changed).toBe(0);
      expect(Option.map(yield* memory.cursor("fake"), DateTime.formatIso)).toEqual(
        Option.some("2026-01-05T06:55:00.000Z"),
      );
    }),
  );
});

describe("syncSchedule's rotation", () => {
  it.effect(
    "loads every due show once a rotation, changed or not, and a show that fails to load stops nothing",
    Effect.fn(function* () {
      yield* TestClock.setTime(DateTime.toEpochMillis(monday));
      const due = Array.from({ length: 24 }, (_, index) => ShowId.make(`thetvdb:${index}`));
      const broken = ShowId.make("thetvdb:7");
      const memory = yield* makeInMemory({});
      const loadedIds: Array<string> = [];
      const layer = Layer.merge(
        memory.layer,
        fakeSource({
          airing: () => Effect.succeed(due),
          load: (id) =>
            id === broken
              ? Effect.fail(unavailable)
              : Effect.sync(() => {
                  loadedIds.push(id);
                  return Option.some({ show: show({ id, siteIds: [id] }), releases: [release({ showId: id })] });
                }),
        }),
      );

      expect(yield* syncEveryTurn().pipe(Effect.provide(layer))).toBe(23);
      expect(loadedIds.toSorted()).toEqual(due.filter((id) => id !== broken).toSorted());
      expect(Option.isSome(yield* memory.cursor("fake"))).toBe(true);
      expect(yield* syncEveryTurn().pipe(Effect.provide(layer))).toBe(0);
    }),
  );

  it.effect(
    "still loads changed shows when the due shows can't be listed",
    Effect.fn(function* () {
      const memory = yield* makeInMemory({ shows: [frieren] });
      const source = yield* makeSource(release(), { airing: () => Effect.fail(unavailable) });
      const layer = Layer.merge(memory.layer, source.layer);
      yield* syncSchedule().pipe(Effect.provide(layer));
      expect((yield* syncSchedule().pipe(Effect.provide(layer))).updates).toBe(1);
    }),
  );
});

describe("syncSchedule's sequels", () => {
  /** A source that lists Frieren as changed on every read, with the sequel number the test sets between runs. */
  const sequelSource = Effect.fn("sequelSource")(function* (sequelNumber: number) {
    const current = yield* Ref.make(sequelNumber);
    const layer = fakeSource({
      changes: (since) => Effect.succeed([{ id: frieren.id, changedAt: since }]),
      load: () =>
        Ref.get(current).pipe(
          Effect.map((number) => Option.some({ show: show({ sequelNumber: number }), releases: [release()] })),
        ),
    });
    return { layer, announce: (number: number) => Ref.set(current, number) };
  });

  it.effect(
    "tells a follower once when a followed show gains a season, through repeated runs and an older snapshot",
    Effect.fn(function* () {
      yield* TestClock.setTime(DateTime.toEpochMillis(monday));
      const memory = yield* makeInMemory({ shows: [frieren], releases: [release()] });
      const source = yield* sequelSource(1);
      const layer = Layer.merge(memory.layer, source.layer);
      const sync = syncSchedule().pipe(Effect.provide(layer));
      const deliver = deliverNotifications().pipe(Effect.provide(layer));

      yield* Subscriptions.use((subscriptions) => subscriptions.follow(reader, frieren.id)).pipe(Effect.provide(layer));
      yield* sync;
      expect((yield* sync).updates).toBe(0);
      yield* source.announce(2);
      expect((yield* sync).updates).toBe(1);
      yield* deliver;
      expect((yield* sync).updates).toBe(0);
      // An overlapping run that loaded the show before the announcement saves last, so the next run sees season 2
      // again. Its update has the same id, so nobody hears of it twice.
      yield* Catalog.use((catalog) => catalog.save({ shows: [frieren], releases: [], updates: [] })).pipe(
        Effect.provide(layer),
      );
      yield* sync;
      yield* deliver;

      expect((yield* memory.updates).map((update) => update.id)).toEqual([`${frieren.id}:sequel:2`]);
      const sent = yield* memory.sent;
      expect(sent).toHaveLength(1);
      expect(sent[0]?.reply).toMatchObject({
        _tag: "ShowUpdate",
        update: { change: { _tag: "SequelAnnounced", showId: frieren.id, sequelNumber: 2 } },
      });
    }),
  );

  it.effect(
    "only learns the season of a show stored without one, so a first load announces nothing",
    Effect.fn(function* () {
      yield* TestClock.setTime(DateTime.toEpochMillis(monday));
      const memory = yield* makeInMemory({ shows: [show({ sequelNumber: null })], releases: [release()] });
      const source = yield* sequelSource(3);
      const sync = syncSchedule().pipe(Effect.provide(Layer.merge(memory.layer, source.layer)));
      yield* sync;
      expect((yield* sync).updates).toBe(0);
      expect((yield* sync).updates).toBe(0);
      expect(yield* memory.updates).toEqual([]);
    }),
  );
});
