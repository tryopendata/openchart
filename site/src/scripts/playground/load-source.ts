/**
 * Decides where the editor's first text comes from (fragment link, `?src=`,
 * saved draft, default sample) and fetches `?src=` within its limits.
 */
import type { LoadedSource, Problem } from "./types";

/** The most bytes a `?src=` response may have. */
export const MAX_SOURCE_BYTES = 5 * 1024 * 1024;
/** How long a `?src=` fetch may take. */
export const SOURCE_TIMEOUT_MS = 10_000;

export type SourceFetchReason = "scheme" | "timeout" | "network" | "status" | "too-large";

/** Thrown when a `?src=` spec cannot be loaded. `host` names the server asked. */
export class SourceFetchError extends Error {
  readonly host: string;
  readonly reason: SourceFetchReason;
  constructor(host: string, reason: SourceFetchReason, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "SourceFetchError";
    this.host = host;
    this.reason = reason;
  }
}

/** Host options a link may carry in its query: the theme to render with and the point renderer. */
export type HostOptions = { theme: "spec" | "site"; renderer?: "svg" | "canvas" };

export type LoadDeps = { url: URL; fetch: typeof fetch; draft: string | undefined; sample: string };

export type LoadResult = { source: LoadedSource; host: HostOptions; problem?: Problem };

/** Picks the initial text; a link that fails to load falls back to the draft or sample with a problem. */
export function loadInitialSource(_deps: LoadDeps): Promise<LoadResult> {
  throw new Error("not implemented");
}

/**
 * Fetches a `?src=` spec as text.
 *
 * @throws {SourceFetchError} When the URL is refused, times out, fails, answers non-2xx, or is too large.
 */
export function fetchSource(
  _raw: string,
  _origin: string,
  _fetchFn: typeof fetch,
): Promise<{ text: string; url: string }> {
  throw new Error("not implemented");
}
