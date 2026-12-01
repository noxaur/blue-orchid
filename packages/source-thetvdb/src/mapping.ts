import type { Season, Status } from "@blue-orchid/domain";
import { Release, Show, ShowId } from "@blue-orchid/domain";
import { DateTime } from "effect";

import type { Series } from "./api.ts";

/** TheTVDB's series statuses and ours. Continuing and Upcoming series can still have an episode ahead. */
const statuses = [
  ["Continuing", "airing"],
  ["Upcoming", "upcoming"],
  ["Ended", "finished"],
] as const satisfies ReadonlyArray<readonly [string, Status]>;

const day = /^(\d{4})-(\d{2})-(\d{2})$/;

/** TheTVDB gives a non-US series' times in its country's capital: Tokyo, which keeps UTC+9 all year. */
const tokyoToUtc = (date: string, time: string) => {
  const parts = day.exec(date);
  const clock = /^(\d{1,2}):(\d{2})/.exec(time);
  if (parts === null || clock === null) {
    return null;
  }
  // Japanese listings run past midnight, so 25:30 is 1:30 the next morning.
  return DateTime.makeUnsafe(
    Date.UTC(Number(parts[1]), Number(parts[2]) - 1, Number(parts[3]), Number(clock[1]) - 9, Number(clock[2])),
  );
};

const seasons = ["winter", "spring", "summer", "fall"] as const;

/** Quarters, except that a show starting in the second half of a quarter's last month opens the next season. */
const seasonOf = (date: string | null): Season | null => {
  if (date === null) {
    return null;
  }
  const month = Number(date.slice(5, 7));
  const late = month % 3 === 0 && Number(date.slice(8, 10)) >= 15;
  return seasons[(Math.floor((month - 1) / 3) + (late ? 1 : 0)) % 4] ?? null;
};

export const showIdOf = (seriesId: number) => ShowId.make(`thetvdb:${seriesId}`);

/** The series a show id names, or null for another site's id. */
export const seriesIdOf = (id: ShowId) => /^thetvdb:(\d+)$/.exec(id)?.[1] ?? null;

/**
 * The series' latest aired-order season, from its seasons and its episodes, or null when a list left both out.
 * TheTVDB adds a season when a sequel is announced, often before it has episodes. Season 0 holds specials.
 */
const sequelNumberOf = (series: Series) => {
  if ((series.seasons ?? null) === null && (series.episodes ?? null) === null) {
    return null;
  }
  const numbers = [
    ...(series.seasons ?? []).filter((season) => season.type?.type === "official").map((season) => season.number),
    ...(series.episodes ?? []).map((episode) => episode.seasonNumber),
  ].filter((number) => Number.isInteger(number) && number > 0);
  return numbers.length === 0 ? null : Math.max(...numbers);
};

export const showOf = (series: Series) => {
  const status = statuses.find(([name]) => name === series.status?.name)?.[1] ?? null;
  const startDate = day.test(series.firstAired ?? "") ? (series.firstAired ?? null) : null;
  const endDate = status === "finished" && day.test(series.lastAired ?? "") ? (series.lastAired ?? null) : null;
  // A series is named in its own language. Only a loaded series brings its translations.
  const english = series.translations?.nameTranslations?.find(
    (translation) => translation.language === "eng" && translation.isAlias !== true && (translation.name ?? "") !== "",
  )?.name;
  return new Show({
    id: showIdOf(series.id),
    title: english ?? series.name,
    // TheTVDB's licence does not cover its artwork.
    imageUrl: null,
    episodes: null,
    format: "tv",
    status,
    season: seasonOf(startDate),
    year: startDate === null ? null : Number(startDate.slice(0, 4)),
    startDate,
    endDate,
    episodeMinutes: series.averageRuntime ?? null,
    sequelNumber: sequelNumberOf(series),
    siteIds: [showIdOf(series.id)],
  });
};

/** Each regular episode from `from` up to `to`, as a raw JP release at its air date and the series' air time. */
export const releasesOf = (series: Series, from: DateTime.Utc, to: DateTime.Utc) => {
  const regular = (series.episodes ?? []).filter((episode) => episode.seasonNumber > 0);
  const oneSeason = regular.every((episode) => episode.seasonNumber === 1);
  return regular.flatMap((episode) => {
    // The episode's place in the whole series, so season 2's third episode never takes season 1's key.
    const absolute = episode.absoluteNumber ?? 0;
    const number = absolute > 0 ? absolute : oneSeason ? episode.number : 0;
    const airsAt = tokyoToUtc(episode.aired ?? "", series.airsTime ?? "");
    return !Number.isInteger(number) ||
      number <= 0 ||
      airsAt === null ||
      DateTime.isLessThan(airsAt, from) ||
      DateTime.isGreaterThanOrEqualTo(airsAt, to)
      ? []
      : [new Release({ showId: showIdOf(series.id), episode: number, kind: "raw", region: "JP", airsAt })];
  });
};
