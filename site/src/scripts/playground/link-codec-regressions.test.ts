// @vitest-environment node
/**
 * Regression tests for the playground's links, source loading and draft store
 * that the scaffold suites do not reach: how much a deflate bomb is inflated
 * before it is refused, malformed and browser-encoded links, `?src=` values
 * that escape the page's origin, unexpected load failures, and a full
 * previous-draft slot.
 */
import { deflateRawSync } from "node:zlib";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createDraftStore, PREVIOUS_KEY } from "./draft-store";
import {
  decodeJsonPayload,
  decodeSpecPayload,
  LinkDecodeError,
  MAX_INFLATED_BYTES,
} from "./link-codec";
import { fetchSource, loadInitialSource, SourceFetchError } from "./load-source";

const ORIGIN = "https://openchart.steamfield.io";
const PAGE = `${ORIGIN}/playground/`;
const SAMPLE = '{"sample":true}';
const DRAFT = '{"draft":true}';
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

async function rejection(promise: Promise<unknown>): Promise<unknown> {
  return promise.then(
    () => undefined,
    (thrown: unknown) => thrown,
  );
}

/** An in-memory Storage whose writes to `fullKey` fail as a full storage would. */
class StorageFullFor implements Storage {
  private items = new Map<string, string>();
  constructor(private readonly fullKey: string) {}
  get length(): number {
    return this.items.size;
  }
  clear(): void {
    this.items.clear();
  }
  getItem(key: string): string | null {
    return this.items.get(key) ?? null;
  }
  key(index: number): string | null {
    return [...this.items.keys()][index] ?? null;
  }
  removeItem(key: string): void {
    this.items.delete(key);
  }
  setItem(key: string, value: string): void {
    if (key === this.fullKey) throw new DOMException("full", "QuotaExceededError");
    this.items.set(key, value);
  }
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("decodeSpecPayload against a deflate bomb", () => {
  it("stops inflating soon after the limit instead of inflating the whole bomb", async () => {
    const payload = deflateRawSync(Buffer.alloc(200 * 1024 * 1024)).toString("base64url");
    const seen = countInflatedBytes();

    const error = await rejection(decodeSpecPayload(payload));

    expect(error).toBeInstanceOf(LinkDecodeError);
    expect((error as LinkDecodeError).reason).toBe("too-large");
    expect(seen.bytes).toBeLessThan(2 * MAX_INFLATED_BYTES);
  });
});

describe("decodeSpecPayload on a truncated link", () => {
  it("rejects a payload whose length leaves stray bits with reason base64", async () => {
    const error = await rejection(decodeSpecPayload("abcde"));

    expect(error).toBeInstanceOf(LinkDecodeError);
    expect((error as LinkDecodeError).reason).toBe("base64");
  });

  it("falls back to the draft for a link cut to a stray-bit length", async () => {
    const whole = deflateRawSync(Buffer.from('{"title":"cut short"}')).toString("base64url");
    const cut = whole.slice(0, whole.length - (whole.length % 4) - 3);
    expect(cut.length % 4).toBe(1);

    const result = await loadInitialSource({
      url: new URL(`${PAGE}#spec=${cut}`),
      fetch: async () => new Response("{}"),
      draft: DRAFT,
      sample: SAMPLE,
    });

    expect(result.source).toEqual({ kind: "draft", text: DRAFT });
    expect(result.problem?.code).toBe("LINK_DECODE");
  });
});

describe("decodeJsonPayload on a browser-encoded hand-written link", () => {
  it("decodes the quotes the browser encoded and keeps a stray %", () => {
    expect(decodeJsonPayload("{%22t%22:%22100%%22}")).toBe('{"t":"100%"}');
  });
});

describe("fetchSource paths that leave the page's origin", () => {
  it.each([
    ["a backslash after the slash", "/\\evil.com/a.json"],
    ["a tab after the slash", "/\t/evil.com/x"],
  ])("refuses %s with reason scheme before any request", async (_name, raw) => {
    const requested: string[] = [];
    const fetchFn: typeof fetch = async (input) => {
      requested.push(String(input));
      return new Response("{}");
    };

    const error = await rejection(fetchSource(raw, ORIGIN, fetchFn));

    expect(error).toBeInstanceOf(SourceFetchError);
    expect((error as SourceFetchError).reason).toBe("scheme");
    expect(requested).toEqual([]);
  });
});

describe("fetchSource in a browser without URL.parse", () => {
  it("still loads a same-origin path, as Safari before 18 must", async () => {
    vi.spyOn(URL, "parse").mockImplementation(() => {
      throw new TypeError("URL.parse is not a function");
    });

    const result = await fetchSource("/a.json", ORIGIN, async () => new Response("{}"));

    expect(result).toEqual({ text: "{}", url: `${ORIGIN}/a.json` });
  });
});

describe("loadInitialSource on an unexpected failure", () => {
  it("falls back to the draft with a SOURCE_FETCH problem and logs the error", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const failure = new Error("body stream broke");

    const result = await loadInitialSource({
      url: new URL(`${PAGE}?src=https://example.com/a.json`),
      fetch: async () => {
        throw failure;
      },
      draft: DRAFT,
      sample: SAMPLE,
    });

    expect(result.source).toEqual({ kind: "draft", text: DRAFT });
    expect(result.problem).toMatchObject({ severity: "error", code: "SOURCE_FETCH" });
    expect(logged).toHaveBeenCalledWith(failure);
  });
});

describe("draft store with a full previous slot", () => {
  it("keeps the reader's draft when it cannot be moved aside for a shared spec", () => {
    const storage = new StorageFullFor(PREVIOUS_KEY);
    const store = createDraftStore(() => storage, vi.fn());
    store.write("mine");

    expect(store.adoptShared("shared")).toBe(false);

    expect(store.read()).toBe("mine");
    expect(store.readPrevious()).toBeUndefined();
  });
});
