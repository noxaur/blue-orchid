import type { ShowQuery } from "@blue-orchid/graphql/operations";
import { Link } from "@tanstack/react-router";
import { DateTime } from "effect";

import { countdown, formatDate, formatTime } from "../schedule/days.ts";
import { Banner } from "../ui/Banner.tsx";
import type { Follows } from "../ui/FollowButton.tsx";
import { FollowButton } from "../ui/FollowButton.tsx";
import { formatLabel, kindLabel, seasonLabel, statusLabel } from "../ui/labels.ts";
import { Poster } from "../ui/Poster.tsx";
import { zoneOf } from "../zone/zones.ts";

type Show = NonNullable<(typeof ShowQuery.result.Type)["show"]>;

const tvmazePage = (show: Show) => {
  const id = show.siteIds.map((siteId) => /^tvmaze:(\d+)$/.exec(siteId)?.[1]).find((found) => found !== undefined);
  return id === undefined ? "https://www.tvmaze.com/" : `https://www.tvmaze.com/shows/${id}`;
};

export function ShowPage(props: {
  readonly show: Show;
  readonly timeZone: string;
  readonly now: DateTime.Utc;
  readonly follows: Follows;
}) {
  const { show, timeZone, now } = props;
  const zone = zoneOf(timeZone, now);
  const releases = show.releases.map((row) => row.release);
  // Found again as the clock ticks, so a page left open moves on once an episode airs. The server's nextRelease
  // covers a show whose stored history is longer than the releases list holds.
  const next =
    [...releases, ...(show.nextRelease === null ? [] : [show.nextRelease.release])].find((release) =>
      DateTime.isGreaterThan(release.airsAt, now),
    ) ?? null;
  const meta = [
    show.format === null ? null : formatLabel[show.format],
    show.status === null ? null : statusLabel[show.status],
    show.episodes === null ? null : `${show.episodes} episodes`,
    show.episodeMinutes === null ? null : `${show.episodeMinutes} min`,
    show.season === null || show.year === null ? null : `${seasonLabel[show.season]} ${show.year}`,
  ].filter((part) => part !== null);
  const isFinale = next !== null && show.episodes !== null && next.episode === show.episodes;

  return (
    <main>
      <Banner id={show.id} bannerUrl={show.bannerUrl} posterUrl={show.imageUrl} label={show.title}>
        <Poster
          id={show.id}
          title={show.title}
          imageUrl={show.imageUrl}
          size="l"
          ring={next !== null}
          style={{ viewTransitionName: "poster" }}
        />
        <div className="min-w-0 flex-[1_1_28rem]">
          <p className="eyebrow rise text-orchid">
            {next === null
              ? show.status === null
                ? "No episode scheduled"
                : statusLabel[show.status]
              : `Episode ${next.episode}${isFinale ? " · Finale" : ""} · ${countdown(next.airsAt, now)}`}
          </p>
          <h1 className="display rise mt-4" style={{ "--i": 1 }}>
            {show.title}
          </h1>
          {meta.length === 0 ? null : (
            <p className="rise mt-5 text-sm text-muted" style={{ "--i": 2 }}>
              {meta.join(" · ")}
            </p>
          )}
          {next === null ? null : (
            <p className="rise mt-3 text-base text-soft sm:text-lg" style={{ "--i": 3 }}>
              Next: {formatDate(next.airsAt, timeZone, { weekday: "long", day: "numeric", month: "long" })} at{" "}
              <span className="font-mono text-text">{formatTime(next.airsAt, timeZone)}</span> in {zone.city}.
            </p>
          )}
          <div className="rise mt-7 flex flex-wrap gap-3" style={{ "--i": 4 }}>
            <FollowButton showId={show.id} follows={props.follows} />
            <a className="pill pill-line" href={tvmazePage(show)}>
              More on TVmaze
            </a>
            <Link className="pill pill-ghost" to="/">
              Back to this week
            </Link>
          </div>
        </div>
      </Banner>

      <div className="page">
        <section aria-labelledby="episodes" className="mt-12 sm:mt-16">
          <div className="mb-4 flex flex-wrap items-baseline justify-between gap-3">
            <h2 id="episodes" className="headline-s reveal">
              Episodes
            </h2>
            <span className="text-sm text-muted">Times in {zone.city} and Tokyo.</span>
          </div>
          {releases.length === 0 ? (
            <p className="text-muted">No episode dates yet. We add them as soon as TVmaze lists them.</p>
          ) : (
            <ol className="flex flex-col gap-1">
              {releases.map((release, index) => {
                const aired = DateTime.isLessThanOrEqualTo(release.airsAt, now);
                const isNext = next !== null && release.episode === next.episode && release.kind === next.kind;
                return (
                  <li
                    key={`${release.episode}:${release.kind}:${release.region}`}
                    className="episode reveal"
                    data-next={isNext ? "" : undefined}
                    data-aired={aired ? "" : undefined}
                    style={{ "--i": Math.min(index, 14) }}
                  >
                    <div className="text-center">
                      <div className="episode-day">{formatDate(release.airsAt, timeZone, { day: "numeric" })}</div>
                      <div className="label mt-1 text-[10px] text-faint">
                        {formatDate(release.airsAt, timeZone, { month: "short" })}
                      </div>
                    </div>
                    <div className="min-w-0">
                      <div className="label text-[11px] text-faint">
                        {formatDate(release.airsAt, timeZone, { weekday: "short" })} · {kindLabel[release.kind]}
                      </div>
                      <div className="episode-name mt-1 truncate">
                        Episode {release.episode}
                        {isFinale && isNext ? " · Finale" : ""}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="episode-time font-mono">{formatTime(release.airsAt, timeZone)}</div>
                      <div className="mt-1 font-mono text-[11px] text-faint">
                        {formatTime(release.airsAt, "Asia/Tokyo")} JST
                      </div>
                    </div>
                    <div className="episode-status">
                      <span className="status-pill">
                        {isNext ? countdown(release.airsAt, now) : aired ? "Aired" : "Upcoming"}
                      </span>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </section>
      </div>
    </main>
  );
}
