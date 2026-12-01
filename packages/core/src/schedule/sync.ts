import type { ShowId, SourceUnavailable } from "@blue-orchid/domain";
import { Release, releaseKey, Update, UpdateId } from "@blue-orchid/domain";
import { DateTime, Duration, Effect, Option, Result } from "effect";

import { keepStoredIds } from "../catalog/storedIds.ts";
import { Catalog } from "../ports/Catalog.ts";
import { Cursors } from "../ports/Cursors.ts";
import { Source } from "../ports/Source.ts";
import { diffReleases } from "./diff.ts";

/** How often the cron runs this job. Each run takes the next turn of the reconcile rotation. */
const runEvery = Duration.minutes(30);
/**
 * Each run reloads one part in this many of the shows with an episode due, changed or not. That finds what the
 * source's changes never list: a show new to the catalog, an episode coming into the window, a change we missed.
 */
export const reconcileParts = 6;
/** Changes are read again from this long before the run. The source's clock is not ours, and a second read is harmless. */
const changesOverlap = Duration.minutes(5);
/**
 * A cursor older than this starts again from now. By then the rotation has reloaded every due show, and reading
 * further back would only cost requests.
 */
const changesGoBack = Duration.hours(6);
/** After a gap the changes are worked off this many shows a run, oldest first. */
const maxChangedShows = 100;
const loadsAtOnce = 4;

const partOf = (id: ShowId) => {
  let hash = 0;
  for (let index = 0; index < id.length; index++) {
    hash = (hash * 31 + id.charCodeAt(index)) >>> 0;
  }
  return hash % reconcileParts;
};

const warn = <A>(asked: Effect.Effect<A, SourceUnavailable>) =>
  asked.pipe(Effect.tapError((error) => Effect.logWarning("Source failed", error)));

const firstBy = <A>(items: ReadonlyArray<A>, key: (item: A) => string): ReadonlyArray<A> => {
  const seen = new Map<string, A>();
  for (const item of items) {
    if (!seen.has(key(item))) {
      seen.set(key(item), item);
    }
  }
  return [...seen.values()];
};

/**
 * Loads the shows the source changed since the cursor, and this run's part of the shows with an episode due, and
 * records an update for each release that is new or moved and for each sequel. The cursor moves only after the save, so a failed run
 * reads the same changes again.
 */
export const syncSchedule = Effect.fn("Schedule.sync")(function* () {
  const source = yield* Source;
  const catalog = yield* Catalog;
  const cursors = yield* Cursors;
  const now = yield* DateTime.now;
  const from = DateTime.subtract(now, { days: 1 });
  const to = DateTime.add(now, { days: 35 });

  const since = Option.filter(yield* cursors.get(source.name), (cursor) =>
    DateTime.isGreaterThan(cursor, DateTime.subtractDuration(now, changesGoBack)),
  );
  const changes = yield* (Option.isSome(since) ? source.changes(since.value) : Effect.succeed([])).pipe(
    warn,
    Effect.result,
  );
  const airing = yield* source.airing(from, to).pipe(warn, Effect.result);

  // Only shows the catalog has: the source's changes cover everything it holds, anime or not.
  const listed = Result.isSuccess(changes) ? changes.success : [];
  const known = yield* catalog.ownersOf([...new Set(listed.map((change) => change.id))]);
  const changed = new Set<ShowId>();
  let readTo = DateTime.subtractDuration(now, changesOverlap);
  let lastTaken = readTo;
  for (const change of listed.filter((each) => known.has(each.id))) {
    // The limit never splits changes of one moment: the next read starts at a moment, so it could not get past it.
    if (changed.size >= maxChangedShows && !DateTime.Equivalence(change.changedAt, lastTaken)) {
      readTo = change.changedAt;
      break;
    }
    changed.add(change.id);
    lastTaken = change.changedAt;
  }
  const turn = Math.floor(DateTime.toEpochMillis(now) / Duration.toMillis(runEvery)) % reconcileParts;
  const due = (Result.isSuccess(airing) ? airing.success : []).filter((id) => partOf(id) === turn);

  // A show that fails to load is left for its turn of the rotation, so one bad record never holds the cursor back.
  const loads = yield* Effect.forEach(
    [...new Set([...changed, ...due])],
    (id) => source.load(id, from, to).pipe(warn, Effect.result),
    { concurrency: loadsAtOnce },
  );
  const notLoaded = loads.filter(Result.isFailure);
  const loaded = loads.flatMap((load) => (Result.isSuccess(load) ? Option.toArray(load.success) : []));

  const { shows, idOf } = yield* keepStoredIds(loaded.map((each) => each.show));
  const releases: ReadonlyArray<Release> = firstBy(
    loaded.flatMap((each) =>
      each.releases.map(
        (release) =>
          new Release({
            showId: idOf(release.showId),
            episode: release.episode,
            kind: release.kind,
            region: release.region,
            airsAt: release.airsAt,
          }),
      ),
    ),
    releaseKey,
  );
  const stored = yield* catalog.releasesByKey(releases.map(releaseKey));
  const revisions = new Map(stored.map((row) => [releaseKey(row.release), row.revision]));
  const moved = diffReleases(
    stored.map((row) => row.release),
    releases,
    now,
  ).map((change) => {
    const key = releaseKey(change.release);
    const revision = (revisions.get(key) ?? 0) + 1;
    return {
      release: { release: change.release, revision },
      update: new Update({ id: UpdateId.make(`${key}:r${revision}`), detectedAt: now, change }),
    };
  });
  // A show's first load only learns its sequel number. Later loads announce a higher one, once: the update id names
  // the sequel, so an overlapping run or a retry stores the same update again, which the catalog drops.
  const before = new Map((yield* catalog.showsById(shows.map((show) => show.id))).map((show) => [show.id, show]));
  const sequels = shows.flatMap((show) => {
    const previous = before.get(show.id)?.sequelNumber ?? null;
    return previous === null || show.sequelNumber === null || show.sequelNumber <= previous
      ? []
      : [
          new Update({
            id: UpdateId.make(`${show.id}:sequel:${show.sequelNumber}`),
            detectedAt: now,
            change: { _tag: "SequelAnnounced", showId: show.id, sequelNumber: show.sequelNumber },
          }),
        ];
  });
  yield* catalog.save({
    shows,
    releases: moved.map((row) => row.release),
    updates: [...moved.map((row) => row.update), ...sequels],
  });
  if (Result.isSuccess(changes)) {
    yield* cursors.advance(source.name, readTo);
  }
  return {
    changed: changed.size,
    reconciled: due.length,
    notLoaded: notLoaded.length,
    releases: releases.length,
    updates: moved.length + sequels.length,
  };
});
