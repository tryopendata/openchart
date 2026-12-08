/**
 * Encodes and decodes the playground's fragment links: `#spec=` is
 * base64url(deflate-raw(UTF-8 JSON)), `#json=` is percent-encoded JSON.
 * Inflating stops at a size cap so a small link cannot expand without bound.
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

/** The link form and payload in a location hash, or undefined for any other hash. */
export function readFragment(
  _hash: string,
): { kind: "spec" | "json"; payload: string } | undefined {
  throw new Error("not implemented");
}

/** Compresses spec text into a `#spec=` payload (without the `spec=` prefix). */
export function encodeSpecPayload(_text: string): Promise<string> {
  throw new Error("not implemented");
}

/**
 * Decodes a `#spec=` payload back to spec text.
 *
 * @throws {LinkDecodeError} When the payload is not base64, not deflate, not UTF-8, or inflates past MAX_INFLATED_BYTES.
 */
export function decodeSpecPayload(_payload: string): Promise<string> {
  throw new Error("not implemented");
}

/** Decodes a `#json=` payload; falls back to the raw text when percent-decoding fails. */
export function decodeJsonPayload(_payload: string): string {
  throw new Error("not implemented");
}
