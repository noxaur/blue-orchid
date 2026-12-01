import { Schema } from "effect";

import { ShowId, UpdateId } from "./ids.ts";
import { Release } from "./Release.ts";

/** An update is a change to a show that the sync job saw: a new or moved episode, or a sequel. */
export const Change = Schema.TaggedUnion({
  EpisodeScheduled: { release: Release },
  EpisodeRescheduled: { release: Release, previousAirsAt: Schema.DateTimeUtc },
  SequelAnnounced: { showId: ShowId, sequelNumber: Schema.Int },
});
export type Change = typeof Change.Type;

/** How a Change is stored as text. toCodecJson turns its DateTimes into ISO strings, so it survives JSON. */
export const ChangeJson = Schema.fromJsonString(Schema.toCodecJson(Change));

export class Update extends Schema.Class<Update>("Update")({
  id: UpdateId,
  detectedAt: Schema.DateTimeUtc,
  change: Change,
}) {
  get showId(): ShowId {
    return this.change._tag === "SequelAnnounced" ? this.change.showId : this.change.release.showId;
  }
}
