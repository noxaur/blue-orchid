# Decisions

**Updates are schedule changes and sequels.** An update is a newly scheduled or moved episode, or a new season,
which the sync job can detect by diffing what the source gives with what we stored. A sequel's update id names the
show and its sequel number, so overlapping runs that both see it store it once. Only seasons the source adds to a
series count: movies, spin-offs and sequels the source lists as a separate series need links between shows that we
do not have, and news needs another source.

**Follows belong to chat identities.** A follow is keyed by platform and user id, such as `discord:123`, so the
bot works without a website account. Linking a website account to a chat identity is later work.

**Raw, sub and dub are separate releases.** One episode can have a Japanese broadcast, a subbed and a dubbed
release, each with its own time and region. Each has its own key, so moving one never moves the others.

**The API is public GraphQL.** The website, agents and other sites share one schema, so there is one API to keep
right, and a caller asks for only the fields it needs. Anyone may send any operation, so a validation rule bounds
the store reads one operation makes instead of an allow-list. Other sites call it without the user's cookies.
TVmaze's CC BY-SA lets us pass its data on with the credit that every answer carries.

**Schedules live in the cron files.** Void reads `export const cron` from each file in `crons/`, so the schedule
cannot come from core. Core's `jobs` table holds what each job does, and a test keeps the two lists equal.

**Dependencies must be 14 days old.** `minimumReleaseAge` in `pnpm-workspace.yaml` gives a hijacked release time
to be caught before it reaches us.

**TVmaze is the only data source.** TheTVDB was the catalog for a week, but its licence, free key or not, forbids
passing data on, which rules out the public API, the MCP server and other bots, and it gives one air time per
series. TVmaze needs no key, gives each episode's own air time, and is CC BY-SA, so every surface may pass its data
on with a credit and a link. It cannot list shows by year, so the catalog holds the anime that Japan's TV schedule
lists, and finds the rest when they air again. Its artwork belongs to its owners, so we store only links to
TVmaze's copies of a show's poster and main background, never the pictures, and every page that shows them
carries the TVmaze credit (Kasper chose this on 2026-12-17).
Kitsu gives no air times; AnimeSchedule.net needs an app token and permission for commercial use.
