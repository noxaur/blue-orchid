import type { ScheduleQuery } from "@blue-orchid/graphql/operations";
import { Link } from "@tanstack/react-router";
import { DateTime } from "effect";

import { Banner } from "../ui/Banner.tsx";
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
          imageUrl={row.show.imageUrl}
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
}) {
  const { now, timeZone } = props;
  const zone = zoneOf(timeZone, now);
  const days = groupByDay(props.rows, (row) => row.release.airsAt, timeZone);
  const today = dayKey(now, timeZone);
  const tomorrow = dayKey(DateTime.add(now, { days: 1 }), timeZone);
  const soon = days.filter((day) => day.key === today || day.key === tomorrow);
  const later = days.filter((day) => day.key !== today && day.key !== tomorrow);
  const next = props.rows.find((row) => DateTime.isGreaterThan(row.release.airsAt, now));

  const nextDay =
    next === undefined
      ? ""
      : dayKey(next.release.airsAt, timeZone) === today
        ? "Today"
        : dayKey(next.release.airsAt, timeZone) === tomorrow
          ? "Tomorrow"
          : formatDate(next.release.airsAt, timeZone, { weekday: "long" });

  return (
    <main>
      {next === undefined ? null : (
        <Banner id={next.show.id} bannerUrl={next.show.bannerUrl} posterUrl={next.show.imageUrl} label="Up next">
          <Link
            to="/shows/$id"
            params={{ id: next.show.id }}
            className="poster-card banner-poster rise"
            onClick={morphPoster}
            aria-label={`${next.show.title}, episode ${next.release.episode}`}
          >
            <Poster id={next.show.id} title={next.show.title} imageUrl={next.show.imageUrl} size="l" ring />
          </Link>
          <div className="min-w-0 flex-[1_1_24rem]">
            <p className="eyebrow rise text-orchid">
              <span aria-hidden="true" className="pulse-dot mr-2 inline-block align-middle" />
              Up next · {countdown(next.release.airsAt, now)}
            </p>
            <p className="display rise mt-4" style={stagger(1)}>
              {next.show.title}
            </p>
            <p className="rise mt-4 text-base text-soft sm:text-lg" style={stagger(2)}>
              Episode {next.release.episode} · {nextDay} at{" "}
              <span className="font-mono text-text">{formatTime(next.release.airsAt, timeZone)}</span> in {zone.city}
            </p>
            <div className="rise mt-7" style={stagger(3)}>
              <Link to="/shows/$id" params={{ id: next.show.id }} className="pill pill-accent px-6">
                See the show
              </Link>
            </div>
          </div>
        </Banner>
      )}

      <div className="page">
        <section aria-labelledby="soon" className="pt-10 sm:pt-14">
          <p className="eyebrow rise text-muted">
            In {zone.city} time · {zone.offset}
          </p>
          <h1 id="soon" className="display rise mt-4" style={stagger(1)}>
            Airing today and tomorrow
          </h1>
          <p className="rise mt-4 max-w-xl text-base text-soft sm:text-lg" style={stagger(2)}>
            Every new episode from Japan this week, at the time it airs where you are.
          </p>

          {days.length === 0 ? (
            <p className="rise mt-16 text-lg text-muted" style={stagger(3)}>
              No episodes this week yet. The schedule fills in after the next sync.
            </p>
          ) : null}

          {soon.map((day) => (
            <div key={day.key} className="mt-12">
              <h2 className={`label rise mb-5 ${day.key === today ? "text-orchid" : "text-muted"}`}>
                {day.key === today ? "Today" : "Tomorrow"} · {day.label} · {day.rows.length}{" "}
                {day.rows.length === 1 ? "episode" : "episodes"}
              </h2>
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
          <section aria-labelledby="later" className="mt-20 sm:mt-28">
            <h2 id="later" className="headline reveal">
              Later this week
            </h2>
            {later.map((day) => (
              <div key={day.key} className="reveal mt-10">
                <h3 className="label mb-4 text-muted">
                  {day.label} · {day.rows.length} {day.rows.length === 1 ? "episode" : "episodes"}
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
      </div>
    </main>
  );
}
