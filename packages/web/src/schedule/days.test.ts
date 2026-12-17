import { describe, expect, it } from "@effect/vitest";
import { DateTime } from "effect";

import { countdown, dayKey, formatTime, groupByDay, nextDayKey } from "./days.ts";

const at = (iso: string) => ({ airsAt: DateTime.makeUnsafe(iso) });

describe("groupByDay", () => {
  it("puts a late UTC release on the next day in Oslo", () => {
    const days = groupByDay(
      [at("2026-01-09T12:00:00Z"), at("2026-01-09T23:30:00Z")],
      (row) => row.airsAt,
      "Europe/Oslo",
    );
    expect(days.map((day) => [day.label, day.rows.length])).toEqual([
      ["Friday 9 January", 1],
      ["Saturday 10 January", 1],
    ]);
  });

  it("formats times on a 24-hour clock in the given zone", () => {
    expect(formatTime(DateTime.makeUnsafe("2026-01-09T23:30:00Z"), "Europe/Oslo")).toBe("00:30");
  });
});

describe("countdown", () => {
  const now = DateTime.makeUnsafe("2026-01-09T12:00:00Z");
  it.each([
    ["2026-01-09T12:45:00Z", "in 45 min"],
    ["2026-01-09T16:05:00Z", "in 4 h 5 min"],
    ["2026-01-11T15:00:00Z", "in 2 d 3 h"],
  ])("says %s as %s", (iso, said) => {
    expect(countdown(DateTime.makeUnsafe(iso), now)).toBe(said);
  });
});

describe("nextDayKey", () => {
  it("is the next calendar day even in the hour that clocks fall back", () => {
    // 00:30 in New York on 1 November 2026; 24 hours later is still 1 November there.
    const today = dayKey(DateTime.makeUnsafe("2026-11-01T04:30:00Z"), "America/New_York");
    expect(today).toBe("2026-11-01");
    expect(dayKey(DateTime.makeUnsafe("2026-11-02T04:30:00Z"), "America/New_York")).toBe("2026-11-01");
    expect(nextDayKey(today)).toBe("2026-11-02");
    expect(nextDayKey("2026-12-31")).toBe("2027-01-01");
  });
});
