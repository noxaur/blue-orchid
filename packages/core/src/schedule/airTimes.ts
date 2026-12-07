import { Release } from "@blue-orchid/domain";
import { DateTime, Duration, Effect, Option } from "effect";

import type { AirTimes } from "../ports/Source.ts";
import { Source } from "../ports/Source.ts";

/** Another site may number episodes its own way. An air time this far from the source's is another episode's. */
const sameEpisode = Duration.days(1);

/** The source, with each loaded release at its air time where `airTimes` has one for the same episode. */
export const withAirTimes = (source: Source["Service"], airTimes: AirTimes): Source["Service"] =>
  Source.of({
    ...source,
    load: (id, from, to) =>
      source.load(id, from, to).pipe(
        Effect.flatMap((loaded) =>
          Option.isNone(loaded) || loaded.value.releases.length === 0
            ? Effect.succeed(loaded)
            : airTimes(id).pipe(
                Effect.map((times) =>
                  Option.some({
                    show: loaded.value.show,
                    releases: loaded.value.releases.flatMap((release) => {
                      const exact = times.get(release.episode);
                      if (
                        exact === undefined ||
                        Duration.isGreaterThan(Duration.abs(DateTime.distance(release.airsAt, exact)), sameEpisode)
                      ) {
                        return [release];
                      }
                      return DateTime.isLessThan(exact, from) || DateTime.isGreaterThanOrEqualTo(exact, to)
                        ? []
                        : [
                            new Release({
                              showId: release.showId,
                              episode: release.episode,
                              kind: release.kind,
                              region: release.region,
                              airsAt: exact,
                            }),
                          ];
                    }),
                  }),
                ),
              ),
        ),
      ),
  });
