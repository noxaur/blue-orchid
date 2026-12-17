import type { DateTime } from "effect";
import { useEffect, useId, useMemo, useRef, useState } from "react";

import { searchZones, zoneOf } from "./zones.ts";

const GlobeIcon = () => (
  <svg
    width="16"
    height="16"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    aria-hidden="true"
  >
    <circle cx="12" cy="12" r="9" />
    <path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" />
  </svg>
);

/** The time zone picker: a button with the zone's city and offset, opening a searchable list of every zone. */
export function ZonePicker(props: {
  readonly timeZone: string;
  readonly localZone: string;
  readonly now: DateTime.Utc;
  readonly onPick: (timeZone: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const root = useRef<HTMLDivElement>(null);
  const dialogId = useId();
  const current = zoneOf(props.timeZone, props.now);

  const zones = useMemo(() => {
    const found = searchZones(query, props.now);
    if (query.trim() !== "") {
      return found;
    }
    const pinned = [props.localZone, "Asia/Tokyo"];
    return [
      ...pinned.flatMap((id) => found.filter((zone) => zone.id === id)),
      ...found.filter((zone) => !pinned.includes(zone.id)),
    ];
  }, [query, props.now, props.localZone]);

  useEffect(() => {
    if (!open) {
      return;
    }
    const close = (event: Event) => {
      const outside =
        event instanceof MouseEvent && event.target instanceof Node && root.current?.contains(event.target) === false;
      if (outside || (event instanceof KeyboardEvent && event.key === "Escape")) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  return (
    <div ref={root} className="relative">
      <button
        type="button"
        className="pill pill-raised gap-2 px-3.5 sm:gap-2.5"
        aria-expanded={open}
        aria-controls={dialogId}
        aria-haspopup="dialog"
        onClick={() => {
          setQuery("");
          setOpen(!open);
        }}
      >
        <GlobeIcon />
        <span>{current.city}</span>
        <span className="hidden font-mono text-xs text-muted sm:inline">{current.offset}</span>
      </button>
      {open ? <div aria-hidden="true" className="zone-scrim" onClick={() => setOpen(false)} /> : null}
      {open ? (
        <div id={dialogId} role="dialog" aria-label="Pick a time zone" className="zone-sheet">
          <div className="p-3">
            <input
              type="search"
              autoFocus
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search a city, country or JST"
              aria-label="Search a city, country or zone"
              className="h-11 w-full rounded-xl bg-ink px-3.5 text-sm text-text outline-none placeholder:text-faint focus-visible:ring-2 focus-visible:ring-orchid"
            />
          </div>
          <ul className="max-h-80 overflow-y-auto overscroll-contain pb-2">
            {zones.map((zone) => (
              <li key={zone.id}>
                <button
                  type="button"
                  aria-pressed={zone.id === props.timeZone}
                  className="zone-option"
                  onClick={() => {
                    setOpen(false);
                    props.onPick(zone.id);
                  }}
                >
                  <span className="min-w-0 truncate">
                    {zone.city}
                    {zone.region === "" ? null : <span className="text-muted"> · {zone.region}</span>}
                    {zone.id === props.localZone ? <span className="text-orchid"> · Your zone</span> : null}
                  </span>
                  <span className="shrink-0 font-mono text-xs text-muted">{zone.offset}</span>
                </button>
              </li>
            ))}
          </ul>
          {zones.length === 0 ? <p className="px-4 pb-5 text-sm text-muted">No zone matches “{query}”.</p> : null}
        </div>
      ) : null}
    </div>
  );
}
