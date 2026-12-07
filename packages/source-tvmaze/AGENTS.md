# source-tvmaze

TVmaze as the site of each episode's own air time, which core's `withAirTimes` puts on TheTVDB's releases. Imports
`core`, `domain` and `effect`.

- `api.ts` holds what TVmaze answers and `airTimes.ts` answers core's `AirTimes`.
- A show is found by its TheTVDB id. TVmaze numbers episodes per season, so an episode's number is its place among
  the show's regular episodes, and core keeps TheTVDB's time when TVmaze's is more than a day away.
- No key. About 20 requests in 10 seconds, then 429. The data is CC BY-SA and needs a visible credit to TVmaze:
  https://www.tvmaze.com/api
