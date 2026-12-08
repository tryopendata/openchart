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

const ISSUE_TITLE = "Playground: a valid spec failed to render";

/** Whether the payload fits in a share link, and the hash when it does. */
export function shareState(payload: string): ShareState {
  if (payload.length > MAX_FRAGMENT_CHARS) return { kind: "too-large", length: payload.length };
  return { kind: "link", hash: `#spec=${payload}` };
}

/**
 * A prefilled GitHub issue URL for a mount failure. The body carries the
 * playground link only when `payload` is under MAX_ISSUE_LINK_CHARS, since
 * GitHub truncates long prefill URLs; otherwise it asks for the JSON as an attachment.
 *
 * @param repo - `owner/name` on GitHub.
 * @param payload - The encoded `#spec=` payload, when there is one.
 */
export function reportIssueUrl(input: {
  repo: string;
  version: string;
  message: string;
  payload?: string;
  origin: string;
}): string {
  const query = new URLSearchParams({ title: ISSUE_TITLE, body: issueBody(input) });
  return `https://github.com/${input.repo}/issues/new?${query}`;
}

function issueBody(input: {
  version: string;
  message: string;
  payload?: string;
  origin: string;
}): string {
  const spec =
    input.payload !== undefined && input.payload.length < MAX_ISSUE_LINK_CHARS
      ? `Playground link: ${input.origin}/playground/#spec=${input.payload}`
      : "The spec is too long for a link. Please attach the spec JSON to this issue.";
  return [
    `OpenChart version: ${input.version}`,
    "",
    "Error:",
    "```",
    input.message,
    "```",
    "",
    spec,
  ].join("\n");
}
