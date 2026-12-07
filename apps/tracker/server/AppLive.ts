import { DiscordConfig, DiscordRoutes, makeDiscordMessenger } from "@blue-orchid/discord";
import { Messengers, Source, withAirTimes } from "@blue-orchid/core";
import { SourceUnavailable } from "@blue-orchid/domain";
import { makeTheTvdb } from "@blue-orchid/source-thetvdb";
import { makeTvmaze } from "@blue-orchid/source-tvmaze";
import { Effect, Layer, Option, Redacted } from "effect";
import { FetchHttpClient, HttpRouter, HttpServerResponse } from "effect/http";
import { env } from "void/env";

import { StoreLive } from "./store.ts";

const discordSettings =
  env.DISCORD_APPLICATION_ID !== undefined &&
  env.DISCORD_PUBLIC_KEY !== undefined &&
  env.DISCORD_BOT_TOKEN !== undefined
    ? Option.some({
        applicationId: env.DISCORD_APPLICATION_ID,
        publicKey: env.DISCORD_PUBLIC_KEY,
        botToken: Redacted.make(env.DISCORD_BOT_TOKEN),
      })
    : Option.none();

const DiscordConfigLive = Layer.succeed(DiscordConfig, discordSettings);

/** One messenger per platform. A new platform in domain's Platform is a type error here until it has one. */
const MessengersLive = Layer.effect(
  Messengers,
  Effect.gen(function* () {
    return Messengers.of({ discord: yield* makeDiscordMessenger });
  }),
);

const missingKey = new SourceUnavailable({ source: "thetvdb", cause: "THETVDB_API_KEY is missing." });

/**
 * TheTVDB, with each episode at TVmaze's air time. Without THETVDB_API_KEY every job run logs why it got nothing, and
 * the site keeps the catalog it has.
 */
const SourceLive = Layer.effect(
  Source,
  env.THETVDB_API_KEY === undefined
    ? Effect.succeed(
        Source.of({
          name: "thetvdb",
          shows: () => Effect.fail(missingKey),
          airing: () => Effect.fail(missingKey),
          changes: () => Effect.fail(missingKey),
          load: () => Effect.fail(missingKey),
        }),
      )
    : Effect.zipWith(makeTheTvdb(Redacted.make(env.THETVDB_API_KEY)), makeTvmaze(), withAirTimes),
);

/** Every service the app's use cases need. Routes, crons and GraphQL all run on this. */
export const AppLive = Layer.mergeAll(StoreLive, SourceLive, MessengersLive).pipe(
  Layer.provideMerge(DiscordConfigLive),
  Layer.provide(FetchHttpClient.layer),
);

const HealthRoute = HttpRouter.add("GET", "/api/health", HttpServerResponse.jsonUnsafe({ ok: true }));

/** Every Effect HTTP route under /api. A chat platform's webhook routes go here. GraphQL has its own route file. */
export const RoutesLive = Layer.mergeAll(HealthRoute, DiscordRoutes);
