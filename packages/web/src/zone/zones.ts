import { DateTime } from "effect";

export interface Zone {
  readonly id: string;
  readonly city: string;
  readonly region: string;
  readonly offset: string;
}

/** Names people search for that the zone id doesn't contain. */
const aliases: Readonly<Record<string, string>> = { "Asia/Tokyo": "JST Japan", UTC: "GMT Coordinated" };

/** The zone's offset from UTC at `at`, such as `UTC+1` or `UTC+5:30`. It moves when clocks change. */
export const zoneOffset = (timeZone: string, at: DateTime.Utc) => {
  const part = new Intl.DateTimeFormat("en", { timeZone, timeZoneName: "shortOffset" })
    .formatToParts(DateTime.toDate(at))
    .find((piece) => piece.type === "timeZoneName");
  return (part?.value ?? "GMT").replace("GMT", "UTC");
};

export const zoneOf = (id: string, at: DateTime.Utc): Zone => {
  const parts = id.split("/");
  return {
    id,
    city: (parts.at(-1) ?? id).replaceAll("_", " "),
    region: parts.length > 1 ? (parts[0] ?? "").replaceAll("_", " ") : "",
    offset: zoneOffset(id, at),
  };
};

/** Every zone the browser knows, best match first: the city's start, then anywhere in its name, id or offset. */
export const searchZones = (query: string, at: DateTime.Utc): ReadonlyArray<Zone> => {
  const wanted = query.trim().toLowerCase();
  const zones = [...Intl.supportedValuesOf("timeZone"), "UTC"].map((id) => zoneOf(id, at));
  if (wanted === "") {
    return zones;
  }
  const text = (zone: Zone) => `${zone.city} ${zone.id} ${zone.offset} ${aliases[zone.id] ?? ""}`.toLowerCase();
  return [
    ...zones.filter((zone) => zone.city.toLowerCase().startsWith(wanted)),
    ...zones.filter((zone) => !zone.city.toLowerCase().startsWith(wanted) && text(zone).includes(wanted)),
  ];
};
