import { Show, ShowId, SourceUnavailable } from "@blue-orchid/domain";
import { describe, expect, it } from "@effect/vitest";
import { DateTime, Effect, Layer } from "effect";
import { TestClock } from "effect/testing";

import { Catalog } from "../ports/Catalog.ts";
import { fakeSource } from "../testing/source.ts";
import { frieren, show as showWith } from "../testing/fixtures.ts";
import { makeInMemory } from "../testing/InMemory.ts";
import { importCatalog, sliceFor } from "./importCatalog.ts";

const at = (iso: string) => DateTime.makeUnsafe(iso);

describe("sliceFor", () => {
  it("alternates airing and upcoming shows by hour", () => {
    const hours = ["2026-11-23T00:00:00Z", "2026-11-23T01:00:00Z", "2026-11-23T02:00:00Z"];
    expect(hours.map((iso) => sliceFor(at(iso))._tag)).toEqual(["Airing", "Upcoming", "Airing"]);
  });
});

describe("importCatalog", () => {
  it.effect(
    "stores the slice's shows, and a second run changes nothing",
    Effect.fn(function* () {
      yield* TestClock.setTime(DateTime.toEpochMillis(at("2026-11-23T00:00:00Z")));
      const memory = yield* makeInMemory({});
      const layer = Layer.merge(memory.layer, fakeSource({ shows: () => Effect.succeed([frieren]) }));
      const read = Catalog.use((catalog) => catalog.searchShows("", 100)).pipe(Effect.provide(layer));

      expect((yield* importCatalog().pipe(Effect.provide(layer))).shows).toBe(1);
      const first = yield* read;
      yield* importCatalog().pipe(Effect.provide(layer));
      expect(yield* read).toEqual(first);
      expect(first.map((show) => show.id)).toEqual([frieren.id]);
    }),
  );

  it.effect(
    "keeps the catalog as it was when the source fails",
    Effect.fn(function* () {
      const memory = yield* makeInMemory({ shows: [frieren] });
      const layer = Layer.merge(
        memory.layer,
        fakeSource({ shows: () => Effect.fail(new SourceUnavailable({ source: "fake", cause: "down" })) }),
      );
      expect((yield* importCatalog().pipe(Effect.provide(layer))).shows).toBe(0);
      const show = yield* Catalog.use((catalog) => catalog.show(frieren.id)).pipe(Effect.provide(layer));
      expect(show).toEqual(frieren);
    }),
  );
  it.effect(
    "never changes a stored show, so a listing's Japanese title never replaces a loaded English one",
    Effect.fn(function* () {
      const memory = yield* makeInMemory({ shows: [frieren] });
      const listed = showWith({ title: "葬送のフリーレン", status: "airing" });
      const layer = Layer.merge(memory.layer, fakeSource({ shows: () => Effect.succeed([listed]) }));
      yield* importCatalog().pipe(Effect.provide(layer));
      expect(yield* Catalog.use((catalog) => catalog.show(frieren.id)).pipe(Effect.provide(layer))).toEqual(frieren);
    }),
  );

  it.effect(
    "keeps a stored show's id when the source now names it by another site first",
    Effect.fn(function* () {
      yield* TestClock.setTime(DateTime.toEpochMillis(at("2026-11-23T00:00:00Z")));
      const memory = yield* makeInMemory({ shows: [frieren] });
      const syoboi = ShowId.make("syoboi:6680");
      const renamed = new Show({
        id: syoboi,
        title: frieren.title,
        imageUrl: null,
        thumbnailUrl: null,
        bannerUrl: null,
        episodes: 28,
        format: "tv",
        status: "finished",
        season: "fall",
        year: 2023,
        startDate: "2023-09-29",
        endDate: "2024-03-22",
        episodeMinutes: null,
        sequelNumber: null,
        siteIds: [syoboi, ...frieren.siteIds],
      });
      const layer = Layer.merge(memory.layer, fakeSource({ shows: () => Effect.succeed([renamed]) }));
      yield* importCatalog().pipe(Effect.provide(layer));
      const found = yield* Catalog.use((catalog) =>
        Effect.all([catalog.show(syoboi), catalog.searchShows("", 100)]),
      ).pipe(Effect.provide(layer));

      expect(found[0].id).toBe(frieren.id);
      expect(found[1]).toHaveLength(1);
    }),
  );
});
