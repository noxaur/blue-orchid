import { DateTime, Effect } from "effect";

import { followed } from "../../follows/follows.ts";
import { Catalog } from "../../ports/Catalog.ts";
import { defineCommand } from "../command.ts";
import { trouble } from "../Reply.ts";

/** As many as one reply can list. */
const maxUpdates = 25;

export const updates = defineCommand({
  description: "Changes from the last seven days: new and moved episodes, and new seasons",
  options: {
    shows: {
      description: "Which shows to list",
      default: "following",
      choices: [
        { value: "following", label: "Following" },
        { value: "all", label: "All" },
      ],
    },
  },
  run: (option, caller) =>
    Effect.gen(function* () {
      const catalog = yield* Catalog;
      const since = DateTime.subtract(yield* DateTime.now, { days: 7 });
      const scope = option("shows") === "all" ? "all" : "following";
      const shows = scope === "all" ? "all" : (yield* followed(caller)).map((show) => show.id);
      const found = shows.length === 0 ? [] : yield* catalog.recentUpdates(since, shows, maxUpdates);
      return { _tag: "Updates", scope, updates: found } as const;
    }).pipe(Effect.catchTag("StoreFailed", () => Effect.succeed(trouble))),
});
