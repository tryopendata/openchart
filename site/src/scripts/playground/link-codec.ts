/**
 * Encodes and decodes the playground's fragment links: `#spec=` is
 * base64url(deflate-raw(UTF-8 JSON)), `#json=` is percent-encoded JSON.
 * Inflating stops at a size cap so a small link cannot expand without bound.
 * The formats are published for outside tools in `docs/playground-links.md`.
 */

/** The most bytes a `#spec=` payload may inflate to. */
export const MAX_INFLATED_BYTES = 5 * 1024 * 1024;

export type LinkDecodeReason = "base64" | "deflate" | "utf8" | "too-large";

/** Thrown when a `#spec=` payload cannot be decoded. `cause` is the original error when there is one. */
export class LinkDecodeError extends Error {
  readonly reason: LinkDecodeReason;
  constructor(reason: LinkDecodeReason, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "LinkDecodeError";
    this.reason = reason;
  }
}

const FRAGMENT_PATTERN = /^#?(spec|json)=(.*)$/s;
const STANDARD_BASE64 = /^[A-Za-z0-9+/]+$/;
const PERCENT_RUN = /(%[0-9A-Fa-f]{2})+/g;
/** Bytes per `String.fromCharCode` call, kept under engines' argument limits. */
const BINARY_STRING_CHUNK = 0x8000;

/** The link form and payload in a location hash, or undefined for any other hash. */
export function readFragment(hash: string): { kind: "spec" | "json"; payload: string } | undefined {
  const match = FRAGMENT_PATTERN.exec(hash);
  if (!match) return undefined;
  return { kind: match[1] as "spec" | "json", payload: match[2] ?? "" };
}

/** Compresses spec text into a `#spec=` payload (without the `spec=` prefix). */
export async function encodeSpecPayload(text: string): Promise<string> {
  const compressed = new Blob([text]).stream().pipeThrough(new CompressionStream("deflate-raw"));
  const bytes = new Uint8Array(await new Response(compressed).arrayBuffer());
  return toBase64Url(bytes);
}

/**
 * Decodes a `#spec=` payload back to spec text.
 * Accepts base64url and standard base64, with or without `=` padding.
 *
 * @throws {LinkDecodeError} When the payload is not base64, not deflate, not UTF-8, or inflates past MAX_INFLATED_BYTES.
 */
export async function decodeSpecPayload(payload: string): Promise<string> {
  const compressed = fromBase64(payload);
  const inflated = await inflateWithinLimit(compressed);
  return decodeUtf8(inflated);
}

/**
 * Decodes a `#json=` payload. When the whole payload is not valid
 * percent-encoding, decodes each valid run of `%XX` and leaves stray `%` as written.
 */
export function decodeJsonPayload(payload: string): string {
  try {
    return decodeURIComponent(payload);
  } catch {
    // A hand-written link often has a bare `%` (as in "100%"), while the browser
    // still percent-encodes its quotes, so decode what can be decoded.
    return payload.replace(PERCENT_RUN, decodePercentRun);
  }
}

/** One run of `%XX` escapes, kept as written when it is not valid UTF-8. */
function decodePercentRun(run: string): string {
  try {
    return decodeURIComponent(run);
  } catch {
    // A run that is not UTF-8 (`%FF`) is more likely literal text than an escape.
    return run;
  }
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let start = 0; start < bytes.length; start += BINARY_STRING_CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(start, start + BINARY_STRING_CHUNK));
  }
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

/** @throws {LinkDecodeError} reason `base64` for anything outside the base64 alphabets. */
function fromBase64(payload: string): Uint8Array {
  const standard = payload.replaceAll("-", "+").replaceAll("_", "/").replace(/=+$/, "");
  // A length of 4n+1 leaves 6 stray bits, which no encoder produces.
  if (!STANDARD_BASE64.test(standard) || standard.length % 4 === 1) throw notBase64();
  try {
    return Uint8Array.from(atob(standard), (char) => char.charCodeAt(0));
  } catch (error) {
    throw notBase64(error);
  }
}

function notBase64(cause?: unknown): LinkDecodeError {
  return new LinkDecodeError(
    "base64",
    "The link's spec payload is not base64url. Copy the whole link again.",
    cause === undefined ? undefined : { cause },
  );
}

/**
 * Inflates deflate-raw bytes, counting output as it arrives and cancelling the
 * stream once it passes MAX_INFLATED_BYTES, so a deflate bomb never fills memory.
 */
async function inflateWithinLimit(compressed: Uint8Array): Promise<Uint8Array> {
  const reader = new Blob([compressed as Uint8Array<ArrayBuffer>])
    .stream()
    .pipeThrough(new DecompressionStream("deflate-raw"))
    .getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await readInflated(reader);
    if (done) break;
    total += value.byteLength;
    if (total > MAX_INFLATED_BYTES) {
      await reader.cancel();
      throw new LinkDecodeError(
        "too-large",
        `The link's spec inflates past ${MAX_INFLATED_BYTES} bytes, the most the playground opens.`,
      );
    }
    chunks.push(value);
  }
  return concatBytes(chunks, total);
}

/** @throws {LinkDecodeError} reason `deflate` when the stream rejects the bytes. */
async function readInflated(
  reader: ReadableStreamDefaultReader<Uint8Array>,
): Promise<ReadableStreamReadResult<Uint8Array>> {
  try {
    return await reader.read();
  } catch (error) {
    throw new LinkDecodeError(
      "deflate",
      "The link's spec payload is not valid deflate data. The link may be cut short.",
      { cause: error },
    );
  }
}

function concatBytes(chunks: readonly Uint8Array[], total: number): Uint8Array {
  const joined = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    joined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return joined;
}

/** @throws {LinkDecodeError} reason `utf8` for bytes that are not valid UTF-8. */
function decodeUtf8(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch (error) {
    throw new LinkDecodeError("utf8", "The link's spec is not UTF-8 text.", { cause: error });
  }
}
