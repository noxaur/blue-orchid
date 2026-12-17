import type { SeasonShowsQuery } from "@blue-orchid/graphql/operations";
import { Link } from "@tanstack/react-router";

import { statusLabel, seasonLabel } from "../ui/labels.ts";
import { morphPoster } from "../ui/morph.ts";
import { Poster } from "../ui/Poster.tsx";
import type { SeasonYear } from "./seasons.ts";
import { shiftSeason } from "./seasons.ts";

type Show = (typeof SeasonShowsQuery.result.Type)["seasonShows"][number];

const startLabel = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

/** A season's start date, as the day and month it began. TVmaze dates have no time, so they stay in UTC. */
const started = (date: string | null) =>
  date === null || date.length < 10 ? null : startLabel.format(new Date(`${date}T00:00:00Z`));

/** The seasons a reader can pick, as picture cards: last season, this one and the next two. */
export function SeasonsPage(props: {
  readonly current: SeasonYear;
  readonly picked: SeasonYear;
  readonly shows: ReadonlyArray<Show>;
}) {
  const cards = [-1, 0, 1, 2].map((steps) => ({ steps, ...shiftSeason(props.current, steps) }));
  const name = `${seasonLabel[props.picked.season]} ${props.picked.year}`;
  return (
    <main className="page">
      <p className="eyebrow rise pt-6 text-muted sm:pt-10">Seasons</p>
      <h1 className="display rise mt-3" style={{ "--i": 1 }}>
        {name}
      </h1>
      <nav aria-label="Seasons" className="season-cards rise mt-8" style={{ "--i": 2 }}>
        {cards.map((card) => {
          const selected = card.season === props.picked.season && card.year === props.picked.year;
          return (
            <Link
              key={`${card.season}-${card.year}`}
              to="/seasons"
              resetScroll={false}
              search={(previous) => ({ ...previous, season: card.season, year: card.year })}
              className={`season-card season-${card.season}`}
              aria-current={selected ? "page" : undefined}
            >
              <span className="text-xs font-semibold opacity-75">
                {card.steps === -1 ? "Last season" : card.steps === 0 ? "This season" : "Coming"}
              </span>
              <span className="headline mt-auto">{seasonLabel[card.season]}</span>
              <span className="text-sm opacity-75">{card.year}</span>
            </Link>
          );
        })}
      </nav>
      <p className="rise mt-10 text-soft" style={{ "--i": 3 }}>
        {props.shows.length === 0
          ? `No show in our catalog started in ${name} yet.`
          : `${props.shows.length} ${props.shows.length === 1 ? "show" : "shows"} that started in ${name}.`}
      </p>
      <ul className="mt-8 grid grid-cols-[repeat(auto-fill,minmax(min(100%,10rem),1fr))] gap-x-5 gap-y-8">
        {props.shows.map((show, index) => (
          <li key={show.id} className="rise min-w-0" style={{ "--i": Math.min(index + 4, 14) }}>
            <Link to="/shows/$id" params={{ id: show.id }} className="poster-card" onClick={morphPoster}>
              <Poster id={show.id} title={show.title} imageUrl={show.thumbnailUrl} size="m" />
              <span className="mt-2.5 line-clamp-2 text-sm leading-snug font-semibold">{show.title}</span>
              <span className="mt-0.5 block text-xs text-muted">
                {[started(show.startDate), show.status === null ? null : statusLabel[show.status]]
                  .filter((part) => part !== null)
                  .join(" · ")}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
