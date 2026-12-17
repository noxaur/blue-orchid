import type { Season, Status } from "@blue-orchid/domain";
import { Release, Show, ShowId } from "@blue-orchid/domain";
import { DateTime, Option } from "effect";

import type { Episode, Show as TvmazeShow } from "./api.ts";

/** TVmaze's show statuses and ours. */
const statuses = [
  ["Running", "airing"],
  ["In Development", "upcoming"],
  ["To Be Determined", "hiatus"],
  ["Ended", "finished"],
] as const satisfies ReadonlyArray<readonly [string, Status]>;

const day = /^\d{4}-\d{2}-\d{2}$/;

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

export const showIdOf = (tvmazeId: number) => ShowId.make(`tvmaze:${tvmazeId}`);

/** The TVmaze show a show id names, or null for another site's id. */
export const tvmazeIdOf = (id: ShowId) => /^tvmaze:(\d+)$/.exec(id)?.[1] ?? null;

/** A Japanese-language animated show, which is how TVmaze tells an anime. */
export const isAnime = (show: TvmazeShow) =>
  show.language === "Japanese" && (show.type === "Animation" || (show.genres ?? []).includes("Anime"));

/**
 * A show's regular episodes, numbered across its seasons as anime count them, with the moment each airs. An episode
 * whose time TVmaze does not know keeps its number but has no release.
 */
const regularEpisodes = (episodes: ReadonlyArray<Episode>) =>
  episodes
    .filter((episode) => (episode.type ?? "regular") === "regular" && (episode.number ?? null) !== null)
    .flatMap((episode, index) => {
      const airsAt = (episode.airtime ?? "") === "" ? Option.none() : DateTime.make(episode.airstamp ?? "");
      return Option.isSome(airsAt) ? [{ number: index + 1, airsAt: DateTime.toUtc(airsAt.value) }] : [];
    });

export const showOf = (show: TvmazeShow) => {
  const status = statuses.find(([name]) => name === show.status)?.[1] ?? null;
  const startDate = day.test(show.premiered ?? "") ? (show.premiered ?? null) : null;
  const endDate = status === "finished" && day.test(show.ended ?? "") ? (show.ended ?? null) : null;
  const { episodes, seasons: announced, images } = show.embedded ?? {};
  const backgrounds = (images ?? []).filter((image) => image.type === "background");
  const background = backgrounds.find((image) => image.main === true) ?? backgrounds[0];
  const seasonNumbers = [
    ...(episodes ?? []).map((episode) => episode.season ?? 0),
    ...(announced ?? []).map((season) => season.number ?? 0),
  ].filter((number) => number > 0);
  const thetvdb = show.externals?.thetvdb;
  return new Show({
    id: showIdOf(show.id),
    title: show.name ?? `TVmaze show ${show.id}`,
    // We link to TVmaze's copy of the artwork rather than keep one; see docs/internals/decisions.md.
    imageUrl: show.image?.original ?? show.image?.medium ?? null,
    thumbnailUrl: show.image?.medium ?? show.image?.original ?? null,
    bannerUrl: background?.resolutions?.original?.url ?? null,
    episodes: null,
    format: "tv",
    status,
    season: seasonOf(startDate),
    year: startDate === null ? null : Number(startDate.slice(0, 4)),
    startDate,
    endDate,
    episodeMinutes: show.averageRuntime ?? null,
    sequelNumber:
      (show.embedded ?? null) === null ? null : seasonNumbers.length === 0 ? null : Math.max(...seasonNumbers),
    // The TheTVDB id lets a show keep the id that follows already use.
    siteIds: [showIdOf(show.id), ...((thetvdb ?? null) === null ? [] : [ShowId.make(`thetvdb:${thetvdb}`)])],
  });
};

/** Each regular episode from `from` up to `to`, as a raw JP release at its TVmaze air time. */
export const releasesOf = (show: TvmazeShow, from: DateTime.Utc, to: DateTime.Utc) =>
  regularEpisodes(show.embedded?.episodes ?? []).flatMap(({ number, airsAt }) =>
    DateTime.isLessThan(airsAt, from) || DateTime.isGreaterThanOrEqualTo(airsAt, to)
      ? []
      : [new Release({ showId: showIdOf(show.id), episode: number, kind: "raw", region: "JP", airsAt })],
  );
