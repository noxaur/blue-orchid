import type { CommandServices } from "@blue-orchid/core";
import { actions, commands, isActionName, isCommandName } from "@blue-orchid/core";
import { ChatIdentity, ShowId } from "@blue-orchid/domain";
import { InteractionContextType, InteractionResponseType, InteractionType, MessageFlags } from "discord-api-types/v10";
import type { APIContainerComponent, APIInteractionResponse } from "discord-api-types/v10";
import { Effect, Option, Schema } from "effect";

import { renderReply } from "./render.ts";
import { accent, notice } from "./views/blocks.ts";

const Interaction = Schema.Struct({
  type: Schema.Enum(InteractionType),
  data: Schema.optionalKey(
    Schema.Struct({
      /** Slash commands. */
      name: Schema.optionalKey(Schema.String),
      options: Schema.optionalKey(Schema.Array(Schema.Struct({ name: Schema.String, value: Schema.Unknown }))),
      /** Buttons and menus. */
      custom_id: Schema.optionalKey(Schema.String),
      values: Schema.optionalKey(Schema.Array(Schema.String)),
    }),
  ),
  /** Where the interaction happened. Older payloads leave it out; `member` is only set in servers. */
  context: Schema.optionalKey(Schema.Enum(InteractionContextType)),
  message: Schema.optionalKey(Schema.Struct({ flags: Schema.optionalKey(Schema.Int) })),
  user: Schema.optionalKey(Schema.Struct({ id: Schema.String })),
  member: Schema.optionalKey(Schema.Struct({ user: Schema.Struct({ id: Schema.String }) })),
});
type Interaction = typeof Interaction.Type;

export const InteractionFromJson = Schema.fromJsonString(Interaction);

const message = (components: Array<APIContainerComponent>, ephemeral: boolean) => {
  let flags: MessageFlags = MessageFlags.IsComponentsV2;
  if (ephemeral) {
    flags |= MessageFlags.Ephemeral;
  }
  return { components, allowed_mentions: { parse: [] }, flags };
};

const ShowIds = Schema.Array(ShowId);

/** A control's custom id is `action` or `action:showId`; a menu sends its chosen show ids as values. */
const readControl = (customId: string, values: ReadonlyArray<string> | undefined) => {
  const split = customId.indexOf(":");
  const name = split === -1 ? customId : customId.slice(0, split);
  const ids = Schema.decodeUnknownOption(ShowIds)(values ?? (split === -1 ? [] : [customId.slice(split + 1)]));
  return isActionName(name) && Option.isSome(ids) ? Option.some({ name, shows: ids.value }) : Option.none();
};

export const respond = Effect.fn("Discord.respond")(function* (
  interaction: Interaction,
): Effect.fn.Return<APIInteractionResponse, never, CommandServices> {
  if (interaction.type === InteractionType.Ping) {
    return { type: InteractionResponseType.Pong };
  }
  const botDm = interaction.member === undefined && interaction.context === InteractionContextType.BotDM;
  const reply = (components: Array<APIContainerComponent>): APIInteractionResponse => ({
    type: InteractionResponseType.ChannelMessageWithSource,
    data: message(components, !botDm),
  });
  const say = (heading: string) =>
    reply([notice(accent.neutral, heading, "Try /schedule, /follow, /unfollow or /following.")]);

  const userId = interaction.member?.user.id ?? interaction.user?.id;
  if (userId === undefined) {
    return say("This bot only answers people");
  }
  const caller = new ChatIdentity({ platform: "discord", userId });
  const data = interaction.data;
  if (interaction.type === InteractionType.MessageComponent && data?.custom_id !== undefined) {
    const control = readControl(data.custom_id, data.values);
    if (Option.isNone(control)) {
      return say("That button no longer works");
    }
    const answer = yield* actions[control.value.name].invoke(control.value.shows, caller);
    // Edits inherit visibility. Never replace a public message with someone's follows.
    const ephemeral = ((interaction.message?.flags ?? 0) & MessageFlags.Ephemeral) !== 0;
    if (answer._tag === "Trouble" || !(botDm || ephemeral)) {
      return reply(renderReply(answer));
    }
    return { type: InteractionResponseType.UpdateMessage, data: message(renderReply(answer), false) };
  }
  const name = data?.name;
  if (interaction.type !== InteractionType.ApplicationCommand || name === undefined) {
    return say("This bot only answers slash commands");
  }
  if (!isCommandName(name)) {
    return say(`Unknown command /${name}`);
  }
  const args = Object.fromEntries(
    (data?.options ?? []).map((option) => [option.name, typeof option.value === "string" ? option.value : ""]),
  );
  return reply(renderReply(yield* commands[name].invoke(args, caller)));
});
