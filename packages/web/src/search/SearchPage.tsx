import type { ShowsQuery } from "@blue-orchid/graphql/operations";
import { Link } from "@tanstack/react-router";

import { morphPoster } from "../ui/morph.ts";
import { seasonLabel, statusLabel } from "../ui/labels.ts";
import { Poster } from "../ui/Poster.tsx";

type Show = (typeof ShowsQuery.result.Type)["shows"][number];

export function SearchPage(props: { readonly search: string; readonly shows: ReadonlyArray<Show> }) {
  return (
    <main className="page">
      <p className="eyebrow rise pt-6 text-muted sm:pt-10">Search</p>
      <h1 className="display rise mt-4" style={{ "--i": 1 }}>
        {props.search === "" ? "Find a show" : `“${props.search}”`}
      </h1>
      <p className="rise mt-4 text-soft" style={{ "--i": 2 }}>
        {props.search === ""
          ? "Type a title in the search field above."
          : props.shows.length === 0
            ? "No show in our catalog has that in its title."
            : `${props.shows.length} ${props.shows.length === 1 ? "show" : "shows"} in our catalog.`}
      </p>
      <ul className="grid mt-12 grid-cols-[repeat(auto-fill,minmax(min(100%,10rem),1fr))] gap-x-5 gap-y-8">
        {props.shows.map((show, index) => (
          <li key={show.id} className="rise min-w-0" style={{ "--i": Math.min(index + 3, 14) }}>
            <Link to="/shows/$id" params={{ id: show.id }} className="poster-card" onClick={morphPoster}>
              <Poster id={show.id} title={show.title} imageUrl={show.thumbnailUrl} size="m" />
              <span className="mt-2.5 line-clamp-2 text-sm leading-snug font-semibold">{show.title}</span>
              <span className="mt-0.5 block text-xs text-muted">
                {[
                  show.season === null || show.year === null ? null : `${seasonLabel[show.season]} ${show.year}`,
                  show.status === null ? null : statusLabel[show.status],
                ]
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
