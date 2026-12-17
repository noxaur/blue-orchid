import type { ViewerQuery } from "@blue-orchid/graphql/operations";
import { Link } from "@tanstack/react-router";
import type { DateTime } from "effect";

import { countdown, formatDate, formatTime } from "../schedule/days.ts";
import type { Follows } from "../ui/FollowButton.tsx";
import { FollowButton } from "../ui/FollowButton.tsx";
import { morphPoster } from "../ui/morph.ts";
import { Poster } from "../ui/Poster.tsx";
import { zoneOf } from "../zone/zones.ts";

export type Followed = NonNullable<(typeof ViewerQuery.result.Type)["viewer"]>["following"][number];

/** Followed shows by their next episode, soonest first; those with none come last. */
export const soonestFirst = (shows: ReadonlyArray<Followed>) =>
  shows.toSorted(
    (a, b) =>
      (a.nextRelease?.airsAt.epochMilliseconds ?? Infinity) - (b.nextRelease?.airsAt.epochMilliseconds ?? Infinity),
  );

/** A followed show as a big card: its poster with a countdown, and when its next episode airs. */
export function FollowedCard(props: {
  readonly show: Followed;
  readonly index: number;
  readonly timeZone: string;
  readonly now: DateTime.Utc;
  readonly follows?: Follows;
}) {
  const { timeZone, now } = props;
  const { show } = props.show;
  const next = props.show.nextRelease;
  return (
    <li className="rise min-w-0" style={{ "--i": Math.min(props.index + 2, 14) }}>
      <Link to="/shows/$id" params={{ id: show.id }} className="poster-card" onClick={morphPoster}>
        <Poster id={show.id} title={show.title} imageUrl={show.imageUrl} size="m">
          {next === null ? null : <span className="count-pill">{countdown(next.airsAt, now)}</span>}
        </Poster>
        <span className="mt-3 block truncate text-sm font-semibold">{show.title}</span>
        <span className="mt-0.5 block text-[13px] text-muted">
          {next === null
            ? "No episode scheduled"
            : `${formatDate(next.airsAt, timeZone, { weekday: "short" })} ${formatTime(next.airsAt, timeZone)} · Episode ${next.episode}`}
        </span>
      </Link>
      {props.follows === undefined ? null : (
        <div className="mt-3">
          <FollowButton showId={show.id} follows={props.follows} small />
        </div>
      )}
    </li>
  );
}

/** Every show the person follows, on the website or with the Discord bot, soonest next episode first. */
export function FollowingPage(props: {
  readonly following: ReadonlyArray<Followed> | null;
  readonly timeZone: string;
  readonly now: DateTime.Utc;
  readonly follows: Follows;
}) {
  const zone = zoneOf(props.timeZone, props.now);
  const shows = soonestFirst(props.following ?? []);
  return (
    <main className="page">
      <h1 className="display rise pt-8 sm:pt-12">Following</h1>
      <p className="rise mt-3.5 text-base text-soft" style={{ "--i": 1 }}>
        {props.following === null
          ? "Sign in with Discord to follow shows. You get a message when one changes, here and from the bot."
          : shows.length === 0
            ? "You follow no shows yet. Open a show and press Follow."
            : `${shows.length} ${shows.length === 1 ? "show" : "shows"}, next episodes in ${zone.city} time. The Discord bot uses the same list.`}
      </p>
      {props.following === null ? (
        <div className="rise mt-7" style={{ "--i": 2 }}>
          <FollowButton showId="" follows={props.follows} />
        </div>
      ) : (
        <ul className="cards mt-7">
          {shows.map((show, index) => (
            <FollowedCard
              key={show.show.id}
              show={show}
              index={index}
              timeZone={props.timeZone}
              now={props.now}
              follows={props.follows}
            />
          ))}
        </ul>
      )}
    </main>
  );
}
