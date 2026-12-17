# Features

What a person can do with blue-orchid, in their words, where it lives, and how to see it work. Use these names when
you ask for a change or describe one, and run the feature itself before you call the change done.

## Website

Start it with `pnpm dev` and open the URL it prints.

- **This week's schedule** (`/`, Home): the next episode of each show as big cards with countdowns, then every
  release in the next seven local days. Today and tomorrow are a poster wall, the later days a sideways row each.
  Code: `packages/web/src/schedule/`. Check: the posters show times, and each day heading is a local calendar day.
- **Seasons** (`/seasons`): the shows that started in a season, picked from cards for last season, this one and the
  next two. Code: `packages/web/src/seasons/`. Check: pick each card; the posters change, and "This season" matches
  today's date where you are.
- **Show page** (`/shows/$id`): one show with its next episode and every episode date, in the reader's zone and
  JST. Code: `packages/web/src/show/`. Check: click a poster; it flies into the show page, and the next episode's row
  is lit.
- **Search** (`/search`): shows whose title contains the text, from the header's search field. Code:
  `packages/web/src/search/`. Check: search a word in a title you see on the schedule.
- **Time zone picker** (`?tz=Asia/Tokyo` on any page): a searchable list of every zone, which finds Tokyo by "JST".
  The pick stays as you move between pages. Code: `packages/web/src/zone/`. Check: change the zone, and the times
  and the day each release falls on move with it.
- **Following** (`/following`): the shows the signed-in person follows, the same list the Discord bot uses, each
  with its next episode. A show page's Follow button adds to it, and Home opens with these as "Your shows". Code:
  `packages/web/src/follows/`. Check: sign in, follow a show, and see it on Following, on Home and in the bot's
  `/following`.
- **Sign in with Discord**: the header button. Needs the `AUTH_DISCORD_` values in [Discord](operations/discord.md).
  Check: the header shows "Sign out" and your name.

## Discord bot

Commands work in servers, DMs and group chats. Only the caller sees the reply. Show updates still arrive by DM.

Commands live in `packages/core/src/chat/commands/`, and `packages/discord/src/views/` draws each reply. Locally,
`packages/core/src/chat/chat.test.ts` runs a command against the fakes, and `packages/discord/src/render.test.ts`
shows what Discord receives.

- **`/schedule`**: episodes airing in the next seven days.
- **`/updates`**: the last seven days' changes (new and moved episodes, new seasons) to the shows you follow, or
  to every show with `shows: All`.
- **`/follow`**: follow a show by title. More than one match gives a menu to pick from.
- **`/unfollow`**: stop the messages about a show.
- **`/following`**: the shows you follow and their next episodes, with a menu to unfollow some.
- **Show update DM**: the message a follower gets when a show they follow changes: a new or moved episode, or a
  new season announced. Sent by `deliver-notifications`.

## API

`POST /api/graphql`, public: anyone, an agent or another site, may send any operation. Each answer carries TVmaze's
credit in `extensions.credit`. The schema is `packages/graphql/src/schema.ts`; the website's operations are
`packages/graphql/src/operations.ts`. Check: send an operation to the running app with curl.

- **`schedule`**: releases in a window of at most 31 days.
- **`show`**: one show by id, with its releases.
- **`shows`**: shows whose title contains the search text.
- **`seasonShows`**: the shows that started in one season of one year, such as fall 2026, earliest first.
- **`updates`**: the updates of the last 30 days, for some shows or all of them.
- **`viewer`**: the signed-in person, or null, with the shows they follow.
- **`follow`** and **`unfollow`**: mutations that change the signed-in person's follows; signed out, they answer
  `UNAUTHENTICATED`.

## MCP server

`POST /api/mcp`, Streamable HTTP with no session. Its tools are `schedule`, `search_shows`, `show` and `updates`,
each one the API query of that name. Check: send `initialize`, `tools/list` and `tools/call` to the running app with
curl, or add the URL to an MCP client.

## Jobs

[Jobs](operations/jobs.md) says how to trigger one under `pnpm dev`. Check: run it twice; the second run reports no
changes.

- **`import-catalog`**: refreshes shows from the catalog source.
- **`sync-schedule`**: writes releases and updates.
- **`deliver-notifications`**: sends each update to each follower once.
