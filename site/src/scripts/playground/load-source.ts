/**
 * Decides where the editor's first text comes from (fragment link, `?src=`,
 * saved draft, default sample) and fetches `?src=` within its limits.
 * The `?src=` rules are published for outside tools in `docs/playground-links.md`.
 */
import { decodeJsonPayload, decodeSpecPayload, LinkDecodeError, readFragment } from "./link-codec";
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

const RENDERERS: readonly string[] = ["svg", "canvas"];

/**
 * Picks the initial text in the order `#spec=`, `#json=`, `?src=`, saved draft,
 * default sample. A link that fails to load falls back to the draft or sample
 * and carries a `LINK_DECODE` or `SOURCE_FETCH` problem saying why. Never
 * rejects: an unexpected failure is logged and falls back the same way.
 */
export async function loadInitialSource(deps: LoadDeps): Promise<LoadResult> {
  const host = readHostOptions(deps.url.searchParams);
  try {
    const linked = await loadLinkedSource(deps);
    return { source: linked ?? savedSource(deps), host };
  } catch (error) {
    if (!(error instanceof LinkDecodeError || error instanceof SourceFetchError)) {
      // A blank page is the one outcome the playground must avoid, so even an
      // unexpected failure falls back to the draft or sample; the log keeps it visible.
      console.error(error);
    }
    return { source: savedSource(deps), host, problem: problemForLoadFailure(error, deps.url) };
  }
}

/**
 * Fetches a `?src=` spec as text. `raw` must be an absolute `https:` URL or a
 * same-origin path starting with `/`; credentials are never sent.
 *
 * @throws {SourceFetchError} When the URL is refused, times out, fails, answers non-2xx, or is too large.
 */
export async function fetchSource(
  raw: string,
  origin: string,
  fetchFn: typeof fetch,
): Promise<{ text: string; url: string }> {
  const url = resolveSourceUrl(raw, origin);
  try {
    const response = await fetchFn(url.href, {
      credentials: "omit",
      signal: AbortSignal.timeout(SOURCE_TIMEOUT_MS),
    });
    if (!response.ok) {
      throw new SourceFetchError(
        url.host,
        "status",
        `${url.host} answered ${response.status} for ${url.href}. Check the ?src= address.`,
      );
    }
    return { text: await readTextWithinLimit(response, url.host), url: url.href };
  } catch (error) {
    throw toSourceFetchError(error, url.host);
  }
}

/** The text a fragment link or `?src=` names, or undefined when the URL names none. */
async function loadLinkedSource(deps: LoadDeps): Promise<LoadedSource | undefined> {
  const fragment = readFragment(deps.url.hash);
  if (fragment?.kind === "spec") {
    return { kind: "spec", text: await decodeSpecPayload(fragment.payload) };
  }
  if (fragment?.kind === "json") {
    return { kind: "json", text: decodeJsonPayload(fragment.payload) };
  }
  const src = deps.url.searchParams.get("src");
  if (src === null) return undefined;
  const fetched = await fetchSource(src, deps.url.origin, deps.fetch);
  return { kind: "src", text: fetched.text, url: fetched.url };
}

function savedSource(deps: LoadDeps): LoadedSource {
  if (deps.draft !== undefined) return { kind: "draft", text: deps.draft };
  return { kind: "sample", text: deps.sample };
}

/** The problem to show for a link that failed to load; an unexpected error is blamed on the link the URL carries. */
function problemForLoadFailure(error: unknown, url: URL): Problem {
  if (error instanceof LinkDecodeError) {
    return {
      severity: "error",
      code: "LINK_DECODE",
      message: `This link's spec could not be decoded (${error.reason}). ${error.message}`,
    };
  }
  if (error instanceof SourceFetchError) {
    return { severity: "error", code: "SOURCE_FETCH", message: error.message };
  }
  if (readFragment(url.hash)) {
    return {
      severity: "error",
      code: "LINK_DECODE",
      message: "This link's spec could not be decoded.",
    };
  }
  return {
    severity: "error",
    code: "SOURCE_FETCH",
    message: "The ?src= spec could not be loaded.",
  };
}

function readHostOptions(params: URLSearchParams): HostOptions {
  const theme = params.get("theme") === "site" ? "site" : "spec";
  const renderer = params.get("renderer");
  if (renderer !== null && RENDERERS.includes(renderer)) {
    return { theme, renderer: renderer as "svg" | "canvas" };
  }
  return { theme };
}

/**
 * Turns `?src=` into the URL to fetch. A path starting with `/` resolves
 * against the page's origin; anything else must be an absolute `https:` URL,
 * so relative paths, `http:`, `data:` and `javascript:` are refused.
 *
 * @throws {SourceFetchError} reason `scheme` for any other form.
 */
function resolveSourceUrl(raw: string, origin: string): URL {
  const sameOrigin = raw.startsWith("/") && !raw.startsWith("//");
  const url = parseUrl(raw, sameOrigin ? origin : undefined);
  // `/\evil.com/x` and `/<tab>/evil.com/x` start with one slash yet resolve to
  // another host, so the same-origin branch checks where it actually landed.
  const accepted = sameOrigin
    ? url?.origin === parseUrl(origin)?.origin
    : url?.protocol === "https:";
  if (url && accepted) return url;
  throw new SourceFetchError(
    url?.host ?? "",
    "scheme",
    `The playground loads ?src= only from https: URLs or paths on this site starting with /; got "${raw.slice(0, 100)}".`,
  );
}

/** The parsed URL, or undefined when `raw` is not one; `URL.parse` is missing before Safari 18. */
function parseUrl(raw: string, base?: string): URL | undefined {
  try {
    return new URL(raw, base);
  } catch {
    // The only failure is "not a URL", which the caller reports as a refused `?src=`.
    return undefined;
  }
}

/**
 * Reads the body, counting bytes as they arrive and cancelling past
 * MAX_SOURCE_BYTES. Content-Length is not trusted: a server can omit it or lie.
 *
 * @throws {SourceFetchError} reason `too-large` past the limit.
 */
async function readTextWithinLimit(response: Response, host: string): Promise<string> {
  if (!response.body) {
    const text = await response.text();
    if (new TextEncoder().encode(text).byteLength > MAX_SOURCE_BYTES) throw tooLarge(host);
    return text;
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_SOURCE_BYTES) {
      await reader.cancel();
      throw tooLarge(host);
    }
    chunks.push(value);
  }
  return decodeChunks(chunks);
}

function decodeChunks(chunks: readonly Uint8Array[]): string {
  const decoder = new TextDecoder();
  let text = "";
  for (const chunk of chunks) text += decoder.decode(chunk, { stream: true });
  return text + decoder.decode();
}

function tooLarge(host: string): SourceFetchError {
  return new SourceFetchError(
    host,
    "too-large",
    `The spec from ${host} is over ${MAX_SOURCE_BYTES} bytes, the most the playground loads.`,
  );
}

/** Classifies a fetch or body-read failure; errors it does not recognize pass through unchanged. */
function toSourceFetchError(error: unknown, host: string): unknown {
  if (error instanceof SourceFetchError) return error;
  if (
    error instanceof DOMException &&
    (error.name === "TimeoutError" || error.name === "AbortError")
  ) {
    return new SourceFetchError(
      host,
      "timeout",
      `${host} did not answer within ${SOURCE_TIMEOUT_MS / 1000} s. Try again or host the spec elsewhere.`,
      { cause: error },
    );
  }
  if (error instanceof TypeError) {
    return new SourceFetchError(
      host,
      "network",
      `Could not load the spec from ${host}. The server must send Access-Control-Allow-Origin; raw.githubusercontent.com does.`,
      { cause: error },
    );
  }
  return error;
}
