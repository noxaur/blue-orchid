import type { Reply } from "@blue-orchid/core";
import type { Update } from "@blue-orchid/domain";

import {
  accent,
  catalogContainer,
  fitLines,
  more,
  notice,
  releaseLabel,
  separator,
  stamp,
  text,
  title,
} from "./blocks.ts";

/** What changed, in one line. */
const changeLine = ({ change }: Update) => {
  switch (change._tag) {
    case "EpisodeScheduled":
      return `New: ${releaseLabel(change.release)}, ${stamp(change.release.airsAt, "f")}`;
    case "EpisodeRescheduled":
      return `Moved: ${releaseLabel(change.release)}, ~~${stamp(change.previousAirsAt, "f")}~~ ${stamp(change.release.airsAt, "f")}`;
    case "SequelAnnounced":
      return `Season ${change.sequelNumber} announced`;
  }
};

/** C8: the last seven days' updates, of the shows you follow or of every show. */
export const updatesView = ({ scope, updates }: Extract<Reply, { _tag: "Updates" }>) => {
  if (updates.length === 0) {
    return scope === "following"
      ? notice(
          accent.neutral,
          "No changes to the shows you follow this week",
          "See every show with /updates shows: All.",
        )
      : notice(accent.neutral, "No changes this week", "Check back after the next schedule sync.");
  }
  const list = fitLines(
    updates.map(({ show, update }) => `**${title(show)}** · ${stamp(update.detectedAt, "R")}\n${changeLine(update)}`),
  );
  return catalogContainer(accent.reply, [
    text(`## Last seven days${scope === "all" ? "\n-# All shows" : ""}`),
    separator(),
    text(list.text),
    ...more(updates.length - list.count),
  ]);
};
