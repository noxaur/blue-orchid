import type { MouseEvent } from "react";

/**
 * Names the clicked card's poster `poster`, the name the show page gives its own, so the page change morphs one
 * into the other. Only the clicked one gets it: a name must be unique on the page, and a show can be listed twice.
 */
export const morphPoster = (event: MouseEvent<HTMLElement>) => {
  event.currentTarget.querySelector<HTMLElement>("[data-poster]")?.style.setProperty("view-transition-name", "poster");
};
