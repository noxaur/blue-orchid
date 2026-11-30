# source-thetvdb

TheTVDB (API v4) as core's Source. Imports `core`, `domain` and `effect`.

- `api.ts` holds what TheTVDB answers, `client.ts` signs in and pages, `mapping.ts` turns a series into a show and
  its releases, and `source.ts` answers the port. A new field starts in `api.ts` and is used in `mapping.ts`.
- One sign-in with `THETVDB_API_KEY` serves a Worker instance. The Anime genre and the series statuses are looked up
  by name, because TheTVDB asks not to hard-code their ids.
- A list names a series in Japanese. A loaded series takes its English name from its translations when it has one.
- Times are Tokyo time, UTC+9. Episodes are numbered by their absolute number, so seasons never share a release key.
- The free key requires a visible link to TheTVDB wherever its data is shown, does not cover artwork, and forbids
  passing the data on: https://thetvdb.com/api-information and https://thetvdb.com/tos
