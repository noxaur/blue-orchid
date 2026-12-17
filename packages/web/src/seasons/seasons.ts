import type { DateTime } from "effect";

import { dayKey } from "../schedule/days.ts";

export const seasons = ["winter", "spring", "summer", "fall"] as const;
type Season = (typeof seasons)[number];

export interface SeasonYear {
  readonly season: Season;
  readonly year: number;
}

/** The season a time falls in, in a time zone: winter is January to March, and so on by quarter. */
export const seasonAt = (at: DateTime.Utc, timeZone: string): SeasonYear => {
  const [year = 0, month = 1] = dayKey(at, timeZone).split("-").map(Number);
  return { season: seasons[Math.floor((month - 1) / 3)] ?? "winter", year };
};

/** The season `steps` seasons after this one, or before it for a negative number. */
export const shiftSeason = ({ season, year }: SeasonYear, steps: number): SeasonYear => {
  const index = year * 4 + seasons.indexOf(season) + steps;
  return { season: seasons[((index % 4) + 4) % 4] ?? "winter", year: Math.floor(index / 4) };
};
