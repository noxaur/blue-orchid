import { DateTime } from "effect";

export interface Day<A> {
  readonly key: string;
  readonly label: string;
  readonly rows: ReadonlyArray<A>;
}

/** The local calendar day of `at` in the zone, as `YYYY-MM-DD`. Two times share a day exactly when their keys match. */
export const dayKey = (at: DateTime.Utc, timeZone: string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(
    DateTime.toDate(at),
  );

/** The calendar day after a day key. By calendar, not by adding 24 hours, which can stay on the same day when clocks fall back. */
export const nextDayKey = (key: string) => {
  const [year = 0, month = 1, day = 1] = key.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + 1)).toISOString().slice(0, 10);
};

/** Groups rows by calendar day in the reader's timezone, so a 23:30 UTC release lands on the right local day. */
export const groupByDay = <A>(rows: ReadonlyArray<A>, airsAt: (row: A) => DateTime.Utc, timeZone: string) => {
  const label = new Intl.DateTimeFormat("en-GB", { timeZone, weekday: "long", day: "numeric", month: "long" });
  const days = new Map<string, { label: string; rows: Array<A> }>();
  for (const row of rows) {
    const at = airsAt(row);
    const key = dayKey(at, timeZone);
    const day = days.get(key);
    if (day === undefined) {
      days.set(key, { label: label.format(DateTime.toDate(at)), rows: [row] });
    } else {
      day.rows.push(row);
    }
  }
  return [...days.entries()].map(([key, day]): Day<A> => ({ key, ...day }));
};

export const formatTime = (at: DateTime.Utc, timeZone: string) =>
  new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit" }).format(DateTime.toDate(at));

export const formatDate = (at: DateTime.Utc, timeZone: string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-GB", { timeZone, ...options }).format(DateTime.toDate(at));

/** How long until `at`, the way a person says it: `in 45 min`, `in 4 h 5 min`, `in 2 d 3 h`. */
export const countdown = (at: DateTime.Utc, now: DateTime.Utc) => {
  const minutes = Math.max(0, Math.round((DateTime.toEpochMillis(at) - DateTime.toEpochMillis(now)) / 60_000));
  if (minutes < 60) {
    return `in ${minutes} min`;
  }
  if (minutes < 24 * 60) {
    return `in ${Math.floor(minutes / 60)} h ${minutes % 60} min`;
  }
  return `in ${Math.floor(minutes / (24 * 60))} d ${Math.floor((minutes % (24 * 60)) / 60)} h`;
};

export const isTimeZone = (value: string) => Intl.supportedValuesOf("timeZone").includes(value) || value === "UTC";

export const localTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
