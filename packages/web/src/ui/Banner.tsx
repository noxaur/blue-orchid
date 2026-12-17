import type { ReactNode } from "react";

import { hueOf } from "./Poster.tsx";

/**
 * A full-width band behind a page's lead: the show's wide picture over its tint, fading into the page. A show
 * without one shows its poster, sharp, across the right side instead, and with neither the tint alone carries it.
 */
export function Banner(props: {
  readonly id: string;
  readonly bannerUrl: string | null;
  readonly posterUrl: string | null;
  readonly label: string;
  readonly children: ReactNode;
}) {
  const art = props.bannerUrl ?? props.posterUrl;
  return (
    <section aria-label={props.label} className="banner" style={{ "--hue": hueOf(props.id) }}>
      <div aria-hidden="true" className={props.bannerUrl === null ? "banner-art banner-art-poster" : "banner-art"}>
        {art === null ? null : (
          <img
            src={art}
            alt=""
            decoding="async"
            onLoad={(event) => event.currentTarget.setAttribute("data-loaded", "")}
            onError={(event) => event.currentTarget.remove()}
          />
        )}
      </div>
      <div className="banner-content">{props.children}</div>
    </section>
  );
}
