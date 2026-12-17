/** How the website names the catalog's values. Words from docs/internals/glossary.md, written for readers. */
export const statusLabel = {
  upcoming: "Upcoming",
  airing: "Airing",
  finished: "Finished",
  hiatus: "On hiatus",
  cancelled: "Cancelled",
} as const;

export const formatLabel = { tv: "TV", movie: "Movie", ova: "OVA", ona: "ONA", special: "Special" } as const;

export const seasonLabel = { winter: "Winter", spring: "Spring", summer: "Summer", fall: "Fall" } as const;

export const kindLabel = { raw: "Japan", sub: "Sub", dub: "Dub" } as const;
