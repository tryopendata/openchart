// @vitest-environment node
/**
 * Behavior tests for the `#spec=` and `#json=` fragment formats: round trips, the
 * encodings other tools write, every refused payload with its full error, and how
 * little of a deflate bomb is inflated. Fixtures are built with Node's zlib so a
 * bug shared by encode and decode cannot hide.
 */
import { deflateRawSync, inflateRawSync } from "node:zlib";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  decodeJsonPayload,
  decodeSpecPayload,
  encodeSpecPayload,
  LinkDecodeError,
  MAX_INFLATED_BYTES,
  readFragment,
} from "./link-codec";

function base64url(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("base64url");
}

function payloadFor(text: string): string {
  return base64url(deflateRawSync(Buffer.from(text, "utf8")));
}

async function decodeFailure(payload: string): Promise<LinkDecodeError> {
  const error = await decodeSpecPayload(payload).then(
    () => undefined,
    (thrown: unknown) => thrown,
  );
  expect(error).toBeInstanceOf(LinkDecodeError);
  return error as LinkDecodeError;
}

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

const NOT_BASE64 = "The link's spec payload is not base64url. Copy the whole link again.";

/** Deflates `size` zero bytes: a few KB of input that inflate to `size` bytes. */
function zerosPayload(size: number): string {
  return base64url(deflateRawSync(Buffer.alloc(size)));
}

describe("encodeSpecPayload", () => {
  it.each([
    ["ASCII", '{"type":"line","data":[{"x":1,"y":2}]}'],
    ["emoji and accents", '{"title":"Café 📈 日本語"}'],
  ])("round trips %s", async (_name, text) => {
    expect(await decodeSpecPayload(await encodeSpecPayload(text))).toBe(text);
  });

  it("round trips 1 MB of rows", async () => {
    const rows = Array.from({ length: 30_000 }, (_, i) => ({ id: i, label: `row ${i}`, v: i * 3 }));
    const text = JSON.stringify({ data: rows });
    expect(text.length).toBeGreaterThan(1_000_000);

    expect(await decodeSpecPayload(await encodeSpecPayload(text))).toBe(text);
  });

  it("writes unpadded base64url that standard deflate-raw tools can read", async () => {
    const text = '{"title":"Café 📈 ??>>"}';
    const payload = await encodeSpecPayload(text);

    expect(payload).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(inflateRawSync(Buffer.from(payload, "base64url")).toString("utf8")).toBe(text);
  });
});

describe("decodeSpecPayload", () => {
  it("decodes a base64url payload from an independent encoder", async () => {
    const text = '{"title":"Plain"}';
    expect(await decodeSpecPayload(payloadFor(text))).toBe(text);
  });

  it("decodes padded standard base64 with + / and =, as Python's base64 gives", async () => {
    // A stored (level 0) block keeps the text verbatim, so ">>>???" yields + and /.
    const text = '{"s":">>>???>>>???"}';
    const standard = deflateRawSync(Buffer.from(text, "utf8"), { level: 0 }).toString("base64");
    expect(standard).toMatch(/[+/]/);
    expect(standard.endsWith("=")).toBe(true);

    expect(await decodeSpecPayload(standard)).toBe(text);
  });

  it("decodes urlsafe base64 that keeps its padding", async () => {
    const text = '{"s":">>>???>>>???"}';
    const padded = deflateRawSync(Buffer.from(text, "utf8"), { level: 0 })
      .toString("base64")
      .replaceAll("+", "-")
      .replaceAll("/", "_");
    expect(padded.endsWith("=")).toBe(true);

    expect(await decodeSpecPayload(padded)).toBe(text);
  });

  it.each([
    ["a character outside the base64 alphabet", "abc$def"],
    ["an empty payload", ""],
    ["whitespace inside the payload", "abcd efgh"],
    // A link cut short can leave 4n+1 characters, 6 stray bits no encoder writes.
    ["a length that leaves stray bits", "abcde"],
  ])("rejects %s with reason base64", async (_name, payload) => {
    const error = await decodeFailure(payload);
    expect(error).toMatchObject({ name: "LinkDecodeError", reason: "base64", message: NOT_BASE64 });
  });

  it("rejects valid base64 that is not deflate with reason deflate and keeps the cause", async () => {
    // First byte 0x07 is a final block of the reserved type 3.
    const error = await decodeFailure(base64url(Buffer.from([0x07, 0x00, 0x00, 0x00])));

    expect(error).toMatchObject({
      name: "LinkDecodeError",
      reason: "deflate",
      message: "The link's spec payload is not valid deflate data. The link may be cut short.",
    });
    expect(error.cause).toBeInstanceOf(Error);
  });

  it("rejects a truncated deflate stream with reason deflate", async () => {
    const whole = deflateRawSync(Buffer.from(JSON.stringify({ rows: Array(200).fill("abc") })));
    const error = await decodeFailure(base64url(whole.subarray(0, Math.floor(whole.length / 2))));

    expect(error).toMatchObject({
      reason: "deflate",
      message: "The link's spec payload is not valid deflate data. The link may be cut short.",
    });
  });

  it("rejects deflated bytes that are not UTF-8 with reason utf8", async () => {
    const error = await decodeFailure(base64url(deflateRawSync(Buffer.from([0xff, 0xfe, 0x80]))));

    expect(error).toMatchObject({ reason: "utf8", message: "The link's spec is not UTF-8 text." });
    expect(error.cause).toBeInstanceOf(TypeError);
  });

  it("accepts output of exactly MAX_INFLATED_BYTES", async () => {
    const text = await decodeSpecPayload(zerosPayload(MAX_INFLATED_BYTES));

    expect(text.length).toBe(MAX_INFLATED_BYTES);
  });

  it("rejects output one byte past MAX_INFLATED_BYTES with reason too-large", async () => {
    const error = await decodeFailure(zerosPayload(MAX_INFLATED_BYTES + 1));

    expect(error).toMatchObject({
      reason: "too-large",
      message: `The link's spec inflates past ${MAX_INFLATED_BYTES} bytes, the most the playground opens.`,
    });
  });

  it("rejects a 50 MB deflate bomb with reason too-large, stopping soon after the limit", async () => {
    const payload = zerosPayload(50 * 1024 * 1024);
    expect(payload.length).toBeLessThan(100_000);
    const seen = countInflatedBytes();

    const error = await decodeFailure(payload);

    expect(error.reason).toBe("too-large");
    expect(seen.bytes).toBeGreaterThan(MAX_INFLATED_BYTES);
    expect(seen.bytes).toBeLessThan(2 * MAX_INFLATED_BYTES);
  });
});

describe("decodeJsonPayload", () => {
  it("decodes percent-encoded JSON", () => {
    expect(decodeJsonPayload("%7B%22title%22%3A%22caf%C3%A9%22%7D")).toBe('{"title":"café"}');
  });

  it("falls back to the raw text when percent-decoding throws", () => {
    const raw = '{"title":"100%"}';
    expect(decodeJsonPayload(raw)).toBe(raw);
  });

  it("decodes the quotes a browser encoded in a hand-written link and keeps a stray %", () => {
    expect(decodeJsonPayload("{%22t%22:%22100%%22}")).toBe('{"t":"100%"}');
  });

  it("returns an empty payload as empty text", () => {
    expect(decodeJsonPayload("")).toBe("");
  });
});

describe("readFragment", () => {
  it.each([
    ["#spec=abc_-", { kind: "spec", payload: "abc_-" }],
    ["spec=abc", { kind: "spec", payload: "abc" }],
    ["#json=%7B%7D", { kind: "json", payload: "%7B%7D" }],
    ["#spec=a=b", { kind: "spec", payload: "a=b" }],
  ])("recognizes %s", (hash, expected) => {
    expect(readFragment(hash)).toEqual(expected);
  });

  it.each([
    [""],
    ["#"],
    ["#section-2"],
    ["#other=abc"],
    ["#xspec=abc"],
    ["#specs=abc"],
    ["#jsonx=abc"],
  ])("ignores the hash %j", (hash) => {
    expect(readFragment(hash)).toBeUndefined();
  });
});
