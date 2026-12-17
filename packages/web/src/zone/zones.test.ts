import { describe, expect, it } from "@effect/vitest";
import { DateTime } from "effect";

import { searchZones, zoneOf, zoneOffset } from "./zones.ts";

const winter = DateTime.makeUnsafe("2026-12-17T12:00:00Z");
const summer = DateTime.makeUnsafe("2026-07-01T12:00:00Z");

describe("zones", () => {
  it("names a zone by its city and its offset at that moment", () => {
    expect(zoneOf("America/New_York", winter)).toEqual({
      id: "America/New_York",
      city: "New York",
      region: "America",
      offset: "UTC-5",
    });
    expect(zoneOffset("Europe/Oslo", summer)).toBe("UTC+2");
  });

  it("finds Tokyo when the reader types JST", () => {
    expect(searchZones("jst", winter).map((zone) => zone.id)).toEqual(["Asia/Tokyo"]);
  });

  it("puts cities that start with the text before ones that only contain it", () => {
    expect(searchZones("os", winter)[0]?.id).toBe("Europe/Oslo");
  });
});
