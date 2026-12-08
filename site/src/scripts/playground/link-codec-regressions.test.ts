// @vitest-environment node
/**
 * Regression tests for `#spec=` decoding that the main suite cannot observe
 * through return values alone: how much a deflate bomb is inflated before it
 * is refused.
 */
import { deflateRawSync } from "node:zlib";
import { afterEach, describe, expect, it, vi } from "vitest";
import { decodeSpecPayload, LinkDecodeError, MAX_INFLATED_BYTES } from "./link-codec";

const RealDecompressionStream = globalThis.DecompressionStream;

/** Installs a DecompressionStream that counts the bytes it hands to the reader. */
function countInflatedBytes(): { bytes: number } {
  const seen = { bytes: 0 };
  class CountingDecompressionStream {
    readonly writable: WritableStream<BufferSource>;
    readonly readable: ReadableStream<Uint8Array>;
    constructor(format: CompressionFormat) {
      const inner = new RealDecompressionStream(format);
      this.writable = inner.writable;
      this.readable = inner.readable.pipeThrough(
        new TransformStream<Uint8Array, Uint8Array>({
          transform(chunk, controller) {
            seen.bytes += chunk.byteLength;
            controller.enqueue(chunk);
          },
        }),
      );
    }
  }
  vi.stubGlobal("DecompressionStream", CountingDecompressionStream);
  return seen;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("decodeSpecPayload against a deflate bomb", () => {
  it("stops inflating soon after the limit instead of inflating the whole bomb", async () => {
    const payload = deflateRawSync(Buffer.alloc(200 * 1024 * 1024)).toString("base64url");
    const seen = countInflatedBytes();

    const error = await decodeSpecPayload(payload).catch((thrown: unknown) => thrown);

    expect(error).toBeInstanceOf(LinkDecodeError);
    expect((error as LinkDecodeError).reason).toBe("too-large");
    expect(seen.bytes).toBeLessThan(2 * MAX_INFLATED_BYTES);
  });
});
