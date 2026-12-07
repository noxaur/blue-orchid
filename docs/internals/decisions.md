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

**The API is private GraphQL.** Only the website calls it. A public API would pass on data whose sources limit
redistribution; see the Data sources doc in Linear.

**Schedules live in the cron files.** Void reads `export const cron` from each file in `crons/`, so the schedule
cannot come from core. Core's `jobs` table holds what each job does, and a test keeps the two lists equal.

**Dependencies must be 14 days old.** `minimumReleaseAge` in `pnpm-workspace.yaml` gives a hijacked release time
to be caught before it reaches us.

**TheTVDB is the catalog source, and TVmaze gives air times.** TheTVDB replaced Wikidata (catalog) and Syoboi
Calendar (schedule) so one source names every show and episode. Its free key needs a visible credit with a link on every surface, does not cover
artwork, and forbids passing data on, so shows have no images and the API stays private. It gives an air date per
episode and one air time per series, so each episode takes TVmaze's own air time where TVmaze has the show (found by
its TheTVDB id) and that time is within a day of TheTVDB's. TVmaze needs no key and is CC BY-SA. Kitsu was rejected
because it gives no air times; AnimeSchedule.net, for sub and dub times, needs an app token and permission for
commercial use.
