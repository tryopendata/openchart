/**
 * Builds the URLs the playground hands out: the share fragment for the current
 * text, within the size a chat app or issue tracker keeps intact, and the
 * prefilled issue for a spec the library failed to mount. Pure.
 */

/** Longest `#spec=` payload the playground writes into a link. */
export const MAX_FRAGMENT_CHARS = 16_000;
/** Longest payload a prefilled GitHub issue link carries. */
export const MAX_ISSUE_LINK_CHARS = 6_000;

export type ShareState = { kind: "link"; hash: string } | { kind: "too-large"; length: number };

/** Whether the payload fits in a share link, and the hash when it does. */
export function shareState(_payload: string): ShareState {
  throw new Error("not implemented");
}

/** A prefilled GitHub issue URL for a mount failure. */
export function reportIssueUrl(_input: {
  repo: string;
  version: string;
  message: string;
  payload?: string;
  origin: string;
}): string {
  throw new Error("not implemented");
}
