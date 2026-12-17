import type { CSSProperties, ReactNode } from "react";

declare module "react" {
  /** Lets a style set CSS custom properties, such as a poster's `--hue` or a list item's `--i`, for the stylesheet. */
  interface CSSProperties {
    [variable: `--${string}`]: string | number;
  }
}

/** A steady hue per show, so its typographic poster keeps its colour from page to page. */
export const hueOf = (id: string) =>
  Array.from({ length: id.length }, (_, index) => id.charCodeAt(index)).reduce(
    (hash, code) => (hash * 31 + code) % 360,
    7,
  );

const initialOf = (title: string) =>
  title
    .replace(/^(the|a|an)\s+/i, "")
    .replace(/^[^\p{L}\p{N}]+/u, "")
    .charAt(0)
    .toUpperCase();

/**
 * A show's poster: TVmaze's image when we have one, over a tinted typographic poster that shows while it loads
 * and stays when there is none. `children` sit on top, such as the air time.
 */
export function Poster(props: {
  readonly id: string;
  readonly title: string;
  readonly imageUrl: string | null;
  readonly size: "s" | "m" | "l";
  readonly dim?: boolean;
  readonly ring?: boolean;
  readonly style?: CSSProperties;
  readonly children?: ReactNode;
}) {
  const hue = hueOf(props.id);
  return (
    <div
      data-poster=""
      data-dim={props.dim === true ? "" : undefined}
      data-ring={props.ring === true ? "" : undefined}
      className={`poster poster-${props.size}`}
      style={{ "--hue": hue, ...props.style }}
    >
      <span aria-hidden="true" className="poster-initial">
        {initialOf(props.title)}
      </span>
      {props.size === "s" ? null : (
        <span aria-hidden="true" className="poster-title">
          {props.title}
        </span>
      )}
      {props.imageUrl === null ? null : (
        <img
          src={props.imageUrl}
          alt=""
          loading="lazy"
          decoding="async"
          onLoad={(event) => event.currentTarget.setAttribute("data-loaded", "")}
          onError={(event) => event.currentTarget.remove()}
        />
      )}
      {props.children === undefined ? null : <div className="poster-overlay">{props.children}</div>}
    </div>
  );
}
