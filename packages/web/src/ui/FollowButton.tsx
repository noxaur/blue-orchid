import { useState } from "react";

/** Follows or stops following a show. Signed out, it asks the person to sign in first. */
export interface Follows {
  readonly signedIn: boolean;
  readonly isFollowing: (showId: string) => boolean;
  /** Sets the follow, then reloads what the page shows. */
  readonly set: (showId: string, follow: boolean) => Promise<unknown>;
  readonly signIn: () => Promise<unknown>;
}

export function FollowButton(props: { readonly showId: string; readonly follows: Follows; readonly small?: boolean }) {
  const [busy, setBusy] = useState(false);
  const following = props.follows.isFollowing(props.showId);
  const size = props.small === true ? "min-h-9 px-3.5 text-[13px]" : "px-6";
  if (!props.follows.signedIn) {
    return (
      <button type="button" className={`pill pill-accent ${size}`} onClick={() => void props.follows.signIn()}>
        Sign in to follow
      </button>
    );
  }
  return (
    <button
      type="button"
      aria-pressed={following}
      disabled={busy}
      className={`pill ${following ? "pill-line" : "pill-accent"} ${size}`}
      onClick={() => {
        setBusy(true);
        void props.follows.set(props.showId, !following).finally(() => setBusy(false));
      }}
    >
      {following ? "Following" : "Follow"}
    </button>
  );
}
