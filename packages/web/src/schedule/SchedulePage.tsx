import type { ScheduleQuery } from "@blue-orchid/graphql/operations";
import { Link } from "@tanstack/react-router";
import { DateTime } from "effect";

import type { Followed } from "../follows/FollowingPage.tsx";
import { FollowedCard, soonestFirst } from "../follows/FollowingPage.tsx";
import { kindLabel } from "../ui/labels.ts";
import { morphPoster } from "../ui/morph.ts";
import { Poster } from "../ui/Poster.tsx";
import { zoneOf } from "../zone/zones.ts";
import { countdown, dayKey, formatDate, formatTime, groupByDay } from "./days.ts";

type Row = (typeof ScheduleQuery.result.Type)["schedule"][number];

const rowKey = (row: Row) => `${row.show.id}:${row.release.episode}:${row.release.kind}:${row.release.region}`;

/** Stagger for entrance animations, capped so a long list doesn't keep the last poster waiting. */
const stagger = (index: number) => ({ "--i": Math.min(index, 14) });

function PosterCard(props: {
  readonly row: Row;
  readonly index: number;
  readonly timeZone: string;
  readonly now: DateTime.Utc;
  readonly isNext: boolean;
  readonly size: "s" | "m";
}) {
  const { row } = props;
  const aired = DateTime.isLessThanOrEqualTo(row.release.airsAt, props.now);
  return (
    <li className="rise min-w-0" style={stagger(props.index)}>
      <Link to="/shows/$id" params={{ id: row.show.id }} className="poster-card" onClick={morphPoster}>
        <Poster
          id={row.show.id}
          title={row.show.title}
          imageUrl={row.show.thumbnailUrl}
          size={props.size}
          dim={aired}
          ring={props.isNext}
        >
          <div className="flex items-start justify-between gap-2">
            <time
              dateTime={DateTime.formatIso(row.release.airsAt)}
              className="poster-time font-mono font-semibold tracking-tight"
            >
              {formatTime(row.release.airsAt, props.timeZone)}
            </time>
            {row.release.kind === "raw" ? null : <span className="tag">{kindLabel[row.release.kind]}</span>}
          </div>
          {props.isNext ? (
            <span className="next-pill">
              <span aria-hidden="true" className="pulse-dot" />
              {countdown(row.release.airsAt, props.now)}
            </span>
          ) : null}
        </Poster>
        <span
          className={`mt-2.5 line-clamp-2 text-sm leading-snug font-semibold ${aired ? "text-muted" : "text-text"}`}
        >
          {row.show.title}
        </span>
        <span className="mt-0.5 block text-xs text-muted">
          Episode {row.release.episode}
          {aired ? " · Aired" : ""}
        </span>
      </Link>
    </li>
  );
}

/** This week's schedule: today and tomorrow as a poster wall, then the rest of the week a row per day. */
export function SchedulePage(props: {
  readonly rows: ReadonlyArray<Row>;
  readonly timeZone: string;
  readonly now: DateTime.Utc;
  /** The shows the signed-in person follows; null when signed out. */
  readonly following: ReadonlyArray<Followed> | null;
}) {
  const { now, timeZone } = props;
  const zone = zoneOf(timeZone, now);
  const days = groupByDay(props.rows, (row) => row.release.airsAt, timeZone);
  const today = dayKey(now, timeZone);
  const tomorrow = dayKey(DateTime.add(now, { days: 1 }), timeZone);
  const soon = days.filter((day) => day.key === today || day.key === tomorrow);
  const later = days.filter((day) => day.key !== today && day.key !== tomorrow);
  const next = props.rows.find((row) => DateTime.isGreaterThan(row.release.airsAt, now));

  // The next episode of each show, soonest first: the big cards at the top of the page.
  const upcoming = props.rows
    .filter((row) => DateTime.isGreaterThan(row.release.airsAt, now))
    .filter((row, index, all) => all.findIndex((other) => other.show.id === row.show.id) === index)
    .slice(0, 5);
  const dayName = (key: string) => (key === today ? "Today" : key === tomorrow ? "Tomorrow" : null);

  return (
    <main className="page">
      {props.following !== null && props.following.length > 0 ? (
        <section aria-labelledby="yours" className="pt-8 sm:pt-12">
          <h1 id="yours" className="display rise">
            Your shows
          </h1>
          <p className="rise mt-3.5 text-base text-soft" style={stagger(1)}>
            Next episodes of the {props.following.length} {props.following.length === 1 ? "show" : "shows"} you follow,
            in {zone.city} time.
          </p>
          <ul className="cards mt-7">
            {soonestFirst(props.following).map((show, index) => (
              <FollowedCard key={show.show.id} show={show} index={index} timeZone={timeZone} now={now} />
            ))}
          </ul>
        </section>
      ) : (
        <section aria-labelledby="next" className="pt-8 sm:pt-12">
          <h1 id="next" className="display rise">
            Coming up next
          </h1>
          <p className="rise mt-3.5 text-base text-soft" style={stagger(1)}>
            The next episode of each show, in {zone.city} time.
          </p>
          {upcoming.length === 0 ? (
            <p className="rise mt-10 text-lg text-muted" style={stagger(2)}>
              No episodes this week yet. The schedule fills in after the next sync.
            </p>
          ) : (
            <ul className="cards mt-7">
              {upcoming.map((row, index) => (
                <li key={rowKey(row)} className="rise min-w-0" style={stagger(index + 2)}>
                  <Link to="/shows/$id" params={{ id: row.show.id }} className="poster-card" onClick={morphPoster}>
                    <Poster
                      id={row.show.id}
                      title={row.show.title}
                      imageUrl={row.show.imageUrl}
                      size="m"
                      ring={row === next}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className={row === next ? "next-pill" : "count-pill"}>
                          {row === next ? <span aria-hidden="true" className="pulse-dot" /> : null}
                          {countdown(row.release.airsAt, now)}
                        </span>
                        {row.release.kind === "raw" ? null : <span className="tag">{kindLabel[row.release.kind]}</span>}
                      </div>
                    </Poster>
                    <span className="mt-3 flex items-baseline justify-between gap-2">
                      <span className="font-mono text-sm font-medium">
                        {dayName(dayKey(row.release.airsAt, timeZone)) ??
                          formatDate(row.release.airsAt, timeZone, { weekday: "short" })}{" "}
                        {formatTime(row.release.airsAt, timeZone)}
                      </span>
                      <span className="text-[13px] text-muted">Episode {row.release.episode}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <section aria-labelledby="soon" className="mt-20">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 id="soon" className="headline reveal">
            Airing today and tomorrow
          </h2>
          <span className="reveal text-[13px] text-muted">
            Every new episode from Japan, in {zone.city} time ({zone.offset})
          </span>
        </div>
        {soon.map((day) => (
          <div key={day.key} className="mt-7">
            <h3 className="day-heading reveal">
              <span className={day.key === today ? "text-orchid" : "text-text"}>{dayName(day.key)}</span>
              <span className="text-muted">
                {day.label} · {day.rows.length} {day.rows.length === 1 ? "episode" : "episodes"}
              </span>
            </h3>
            <ul className="wall">
              {day.rows.map((row, index) => (
                <PosterCard
                  key={rowKey(row)}
                  row={row}
                  index={index}
                  timeZone={timeZone}
                  now={now}
                  isNext={row === next}
                  size="m"
                />
              ))}
            </ul>
          </div>
        ))}
      </section>

      {later.length === 0 ? null : (
        <section aria-labelledby="later" className="mt-20">
          <h2 id="later" className="headline reveal">
            Later this week
          </h2>
          {later.map((day) => (
            <div key={day.key} className="reveal mt-10">
              <h3 className="day-heading">
                <span className="text-text">{day.label}</span>
                <span className="text-muted">
                  {day.rows.length} {day.rows.length === 1 ? "episode" : "episodes"}
                </span>
              </h3>
              <ul className="strip">
                {day.rows.map((row, index) => (
                  <PosterCard
                    key={rowKey(row)}
                    row={row}
                    index={index}
                    timeZone={timeZone}
                    now={now}
                    isNext={row === next}
                    size="s"
                  />
                ))}
              </ul>
            </div>
          ))}
        </section>
      )}
    </main>
  );
}
