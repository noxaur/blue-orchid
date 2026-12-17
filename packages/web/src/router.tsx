import {
  FollowMutation,
  SeasonShowsQuery,
  ShowQuery,
  ShowsQuery,
  UnfollowMutation,
  ViewerQuery,
} from "@blue-orchid/graphql/operations";
import {
  createRootRouteWithContext,
  createRoute,
  createRouter,
  Link,
  Outlet,
  retainSearchParams,
  useNavigate,
  useRouter,
} from "@tanstack/react-router";
import { DateTime } from "effect";
import { useState } from "react";

import { query } from "./api.ts";
import { FollowingPage } from "./follows/FollowingPage.tsx";
import { run } from "./runtime.ts";
import { isTimeZone, localTimeZone } from "./schedule/days.ts";
import { loadWeek } from "./schedule/loadWeek.ts";
import { SchedulePage } from "./schedule/SchedulePage.tsx";
import { seasonAt, seasons } from "./seasons/seasons.ts";
import { SeasonsPage } from "./seasons/SeasonsPage.tsx";
import { SearchPage } from "./search/SearchPage.tsx";
import { ShowPage } from "./show/ShowPage.tsx";
import type { Follows } from "./ui/FollowButton.tsx";
import { useNow } from "./ui/useNow.ts";
import { ZonePicker } from "./zone/ZonePicker.tsx";

/** Sign-in lives in the app, which owns Better Auth. The website only asks for it. */
export interface Auth {
  readonly signIn: () => Promise<unknown>;
  readonly signOut: () => Promise<unknown>;
}

interface RouterContext {
  readonly auth: Auth;
}

const OrchidMark = () => (
  <svg
    width="22"
    height="22"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M12 13c-3-1-6-4-5-8 3 0 5 3 5 8z" />
    <path d="M12 13c3-1 6-4 5-8-3 0-5 3-5 8z" />
    <path d="M12 13c-2 2-6 3-8 1 2-3 5-3 8-1z" />
    <path d="M12 13c2 2 6 3 8 1-2-3-5-3-8-1z" />
    <path d="M12 13v8" />
  </svg>
);

const SearchIcon = () => (
  <svg
    width="16"
    height="16"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    aria-hidden="true"
  >
    <circle cx="11" cy="11" r="7" />
    <path d="M20 20l-3.5-3.5" />
  </svg>
);

/** The time zone picker's `?tz=` stays on every link, so the reader's pick follows them from page to page. */
const rootRoute = createRootRouteWithContext<RouterContext>()({
  validateSearch: (search: Record<string, unknown>): { tz?: string } =>
    typeof search["tz"] === "string" && isTimeZone(search["tz"]) ? { tz: search["tz"] } : {},
  search: { middlewares: [retainSearchParams(["tz"])] },
  loader: () => run(query(ViewerQuery)),
  component: function Layout() {
    const { viewer } = rootRoute.useLoaderData();
    const { auth } = rootRoute.useRouteContext();
    const { tz } = rootRoute.useSearch();
    const navigate = useNavigate();
    const now = useNow();
    const [search, setSearch] = useState("");
    return (
      <div className="min-h-dvh">
        <header className="header">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-3 gap-y-3 px-[var(--gutter)] py-3 sm:gap-x-6">
            <Link to="/" className="brand order-1">
              <span className="brand-mark">
                <OrchidMark />
              </span>
              Blue Orchid
            </Link>
            <nav aria-label="Main" className="nav order-3 sm:order-2">
              <Link to="/" activeOptions={{ exact: true, includeSearch: false }}>
                Home
              </Link>
              <Link to="/seasons" activeOptions={{ includeSearch: false }}>
                Seasons
              </Link>
              <Link to="/following" activeOptions={{ includeSearch: false }}>
                Following
              </Link>
            </nav>
            <div className="order-2 ml-auto flex items-center gap-2 sm:order-4 sm:ml-0">
              <ZonePicker
                timeZone={tz ?? localTimeZone()}
                localZone={localTimeZone()}
                now={now}
                onPick={(zone) => void navigate({ to: ".", search: (previous) => ({ ...previous, tz: zone }) })}
              />
              {viewer === null ? (
                <button type="button" className="pill pill-accent" onClick={() => void auth.signIn()}>
                  Sign in<span className="hidden md:inline">&nbsp;with Discord</span>
                </button>
              ) : (
                <button type="button" className="pill pill-ghost" onClick={() => void auth.signOut()}>
                  Sign out<span className="hidden md:inline">&nbsp;{viewer.name}</span>
                </button>
              )}
            </div>
            <form
              role="search"
              className="search-field order-4 sm:order-3"
              onSubmit={(event) => {
                event.preventDefault();
                void navigate({ to: "/search", search: (previous) => ({ ...previous, q: search.trim() }) });
              }}
            >
              <SearchIcon />
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search shows"
                aria-label="Search shows"
              />
            </form>
          </div>
        </header>
        <Outlet />
        {/* TVmaze's CC BY-SA asks for this credit, with a link, wherever its data is shown. */}
        <footer className="mx-auto mt-24 flex max-w-7xl flex-wrap justify-between gap-4 px-[var(--gutter)] pb-12 text-sm text-faint">
          <span>Blue Orchid</span>
          <span>
            Shows, air times and pictures from{" "}
            <a className="underline decoration-faint underline-offset-4 hover:text-text" href="https://www.tvmaze.com/">
              TVmaze
            </a>
            , under{" "}
            <a
              className="underline decoration-faint underline-offset-4 hover:text-text"
              href="https://creativecommons.org/licenses/by-sa/4.0/"
            >
              CC BY-SA
            </a>
            .
          </span>
        </footer>
      </div>
    );
  },
});

/** Follow state for the page: who is signed in, what they follow, and how to change it. */
const useFollows = (): Follows => {
  const { viewer } = rootRoute.useLoaderData();
  const { auth } = rootRoute.useRouteContext();
  const router = useRouter();
  const ids = new Set(viewer?.following.map((row) => row.show.id));
  return {
    signedIn: viewer !== null,
    isFollowing: (showId) => ids.has(showId),
    set: (showId, follow) =>
      (follow ? run(query(FollowMutation, { showId })) : run(query(UnfollowMutation, { showId }))).then(() =>
        router.invalidate(),
      ),
    signIn: auth.signIn,
  };
};

const scheduleRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  loaderDeps: ({ search }) => ({ timeZone: search.tz ?? localTimeZone() }),
  loader: ({ deps }) => run(loadWeek(deps.timeZone)).then((rows) => ({ rows, timeZone: deps.timeZone })),
  component: function Schedule() {
    const { rows, timeZone } = scheduleRoute.useLoaderData();
    const { viewer } = rootRoute.useLoaderData();
    return <SchedulePage rows={rows} timeZone={timeZone} now={useNow()} following={viewer?.following ?? null} />;
  },
});

const showRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/shows/$id",
  loader: ({ params }) => run(query(ShowQuery, { id: params.id })),
  component: function Show() {
    const { show } = showRoute.useLoaderData();
    const { tz } = rootRoute.useSearch();
    const now = useNow();
    const follows = useFollows();
    if (show === null) {
      return (
        <main className="page pt-10">
          <h1 className="display rise">No such show</h1>
          <p className="rise mt-4 text-soft" style={{ "--i": 1 }}>
            We have no show with that id.{" "}
            <Link to="/" className="text-orchid underline underline-offset-4">
              See this week
            </Link>
            .
          </p>
        </main>
      );
    }
    return <ShowPage show={show} timeZone={tz ?? localTimeZone()} now={now} follows={follows} />;
  },
});

const searchRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/search",
  validateSearch: (search: Record<string, unknown>): { q?: string } =>
    typeof search["q"] === "string" ? { q: search["q"] } : {},
  loaderDeps: ({ search }) => ({ search: search.q?.trim() ?? "" }),
  loader: ({ deps }) =>
    deps.search === ""
      ? Promise.resolve({ search: "", shows: [] })
      : run(query(ShowsQuery, { search: deps.search })).then(({ shows }) => ({ search: deps.search, shows })),
  component: function Search() {
    const { search, shows } = searchRoute.useLoaderData();
    return <SearchPage search={search} shows={shows} />;
  },
});

const seasonsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/seasons",
  validateSearch: (search: Record<string, unknown>): { season?: (typeof seasons)[number]; year?: number } => {
    const season = seasons.find((each) => each === search["season"]);
    const year = search["year"];
    return season !== undefined && typeof year === "number" && Number.isInteger(year) ? { season, year } : {};
  },
  loaderDeps: ({ search }) => ({ season: search.season, year: search.year, timeZone: search.tz ?? localTimeZone() }),
  loader: ({ deps }) => {
    const current = seasonAt(DateTime.nowUnsafe(), deps.timeZone);
    const picked =
      deps.season === undefined || deps.year === undefined ? current : { season: deps.season, year: deps.year };
    return run(query(SeasonShowsQuery, { season: picked.season, year: picked.year })).then(({ seasonShows }) => ({
      current,
      picked,
      shows: seasonShows,
    }));
  },
  component: function Seasons() {
    const { current, picked, shows } = seasonsRoute.useLoaderData();
    return <SeasonsPage current={current} picked={picked} shows={shows} />;
  },
});

const followingRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/following",
  component: function Following() {
    const { viewer } = rootRoute.useLoaderData();
    const { tz } = rootRoute.useSearch();
    return (
      <FollowingPage
        following={viewer?.following ?? null}
        timeZone={tz ?? localTimeZone()}
        now={useNow()}
        follows={useFollows()}
      />
    );
  },
});

/** Every page. Add a route here and the router's types follow. */
const routeTree = rootRoute.addChildren([scheduleRoute, showRoute, searchRoute, seasonsRoute, followingRoute]);

/** Page changes run as view transitions: the stylesheet fades pages and morphs a poster into the show page's. */
export const makeRouter = (auth: Auth) =>
  createRouter({ routeTree, context: { auth }, defaultViewTransition: true, defaultPreload: "intent" });

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof makeRouter>;
  }
}
