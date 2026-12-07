# source-tvmaze

TVmaze as the source of shows and releases. Imports `core`, `domain` and `effect`.

- `api.ts` holds what TVmaze answers, `mapping.ts` turns it into shows and releases, and `source.ts` answers core's
  `Source`.
- An anime is a Japanese-language show of type Animation or genre Anime. TVmaze numbers episodes per season, so an
  episode's number is its place among the show's regular episodes.
- No key. About 20 requests in 10 seconds, then 429. The data is CC BY-SA and needs a visible credit to TVmaze:
  https://www.tvmaze.com/api
