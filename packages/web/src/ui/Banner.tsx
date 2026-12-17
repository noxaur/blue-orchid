import type { ReactNode } from "react";

import { hueOf } from "./Poster.tsx";

/**
 * A full-width band behind a page's lead: the show's poster, blown up and blurred, over its tint, fading into the
 * page. Without a poster the tint alone carries it.
 */
export function Banner(props: {
  readonly id: string;
  readonly imageUrl: string | null;
  readonly label: string;
  readonly children: ReactNode;
}) {
  return (
    <section aria-label={props.label} className="banner" style={{ "--hue": hueOf(props.id) }}>
      <div aria-hidden="true" className="banner-art">
        {props.imageUrl === null ? null : (
          <img
            src={props.imageUrl}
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
