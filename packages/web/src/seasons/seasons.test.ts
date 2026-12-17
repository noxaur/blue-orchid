import { describe, expect, it } from "@effect/vitest";
import { DateTime } from "effect";

import { seasonAt, shiftSeason } from "./seasons.ts";

describe("seasons", () => {
  it("names the season by the reader's own calendar", () => {
    const newYear = DateTime.makeUnsafe("2026-12-31T20:00:00Z");
    expect(seasonAt(newYear, "Europe/Oslo")).toEqual({ season: "fall", year: 2026 });
    expect(seasonAt(newYear, "Asia/Tokyo")).toEqual({ season: "winter", year: 2027 });
  });

  it("steps across years both ways", () => {
    expect(shiftSeason({ season: "fall", year: 2026 }, 1)).toEqual({ season: "winter", year: 2027 });
    expect(shiftSeason({ season: "winter", year: 2027 }, -2)).toEqual({ season: "summer", year: 2026 });
  });
});
