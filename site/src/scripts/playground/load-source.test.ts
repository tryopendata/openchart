/**
 * Behavior tests for choosing the editor's first text and fetching `?src=`: which
 * source wins, the full problem a refused or corrupted link falls back with, and
 * every `?src=` refusal and failure. Only the network and the clock are faked;
 * `fetch` is a function returning real `Response` objects.
 */
import { deflateRawSync } from "node:zlib";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  fetchSource,
  type LoadDeps,
  loadInitialSource,
  MAX_SOURCE_BYTES,
  SOURCE_TIMEOUT_MS,
  SourceFetchError,
} from "./load-source";

const ORIGIN = "https://openchart.steamfield.io";
const PAGE = `${ORIGIN}/playground/`;
const SAMPLE = '{"sample":true}';
const DRAFT = '{"draft":true}';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function specHash(text: string): string {
  return `#spec=${deflateRawSync(Buffer.from(text, "utf8")).toString("base64url")}`;
}

function jsonHash(text: string): string {
  return `#json=${encodeURIComponent(text)}`;
}

const respondingWith =
  (body: string, status = 200, headers?: Record<string, string>): typeof fetch =>
  async () =>
    new Response(body, { status, headers });

const failingFetch: typeof fetch = async () => {
  throw new Error("fetch must not be reached");
};

const NOT_BASE64_PROBLEM = {
  severity: "error",
  code: "LINK_DECODE",
  message:
    "This link's spec could not be decoded (base64). The link's spec payload is not base64url. Copy the whole link again.",
};

/** The message a refused `?src=` carries, naming the value as written. */
const refusedSource = (raw: string) =>
  `The playground loads ?src= only from https: URLs or paths on this site starting with /; got "${raw}".`;

function depsFor(url: string, overrides: Partial<Omit<LoadDeps, "url">> = {}): LoadDeps {
  return { url: new URL(url), fetch: failingFetch, draft: undefined, sample: SAMPLE, ...overrides };
}

/** A body that yields `chunks` chunks of `chunkBytes` bytes each and counts how many were pulled. */
function countedStream(chunks: number, chunkBytes: number) {
  const state = { pulled: 0 };
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (state.pulled >= chunks) {
        controller.close();
        return;
      }
      state.pulled += 1;
      controller.enqueue(new Uint8Array(chunkBytes).fill(97));
    },
  });
  return { state, stream };
}

async function fetchFailure(
  raw: string,
  fetchFn: typeof fetch,
  origin = ORIGIN,
): Promise<SourceFetchError> {
  const error = await fetchSource(raw, origin, fetchFn).then(
    () => undefined,
    (thrown: unknown) => thrown,
  );
  expect(error).toBeInstanceOf(SourceFetchError);
  return error as SourceFetchError;
}

describe("loadInitialSource precedence", () => {
  it("prefers #spec= over #json=, ?src=, the draft and the sample", async () => {
    const spec = '{"from":"spec"}';
    const result = await loadInitialSource(
      depsFor(`${PAGE}?src=https://example.com/a.json${specHash(spec)}`, { draft: DRAFT }),
    );

    expect(result).toEqual({ source: { kind: "spec", text: spec }, host: { theme: "spec" } });
  });

  it("prefers #json= over ?src=, the draft and the sample", async () => {
    const spec = '{"from":"json","note":"100% café"}';
    const result = await loadInitialSource(
      depsFor(`${PAGE}?src=https://example.com/a.json${jsonHash(spec)}`, { draft: DRAFT }),
    );

    expect(result).toEqual({ source: { kind: "json", text: spec }, host: { theme: "spec" } });
  });

  it("prefers ?src= over the draft and the sample", async () => {
    const result = await loadInitialSource(
      depsFor(`${PAGE}?src=https://example.com/a.json`, {
        draft: DRAFT,
        fetch: respondingWith('{"from":"src"}'),
      }),
    );

    expect(result).toEqual({
      source: { kind: "src", text: '{"from":"src"}', url: "https://example.com/a.json" },
      host: { theme: "spec" },
    });
  });

  it("resolves a same-origin ?src= path against the page origin", async () => {
    const result = await loadInitialSource(
      depsFor(`${PAGE}?src=/fixtures/a.json`, { fetch: respondingWith("{}") }),
    );

    expect(result.source).toEqual({ kind: "src", text: "{}", url: `${ORIGIN}/fixtures/a.json` });
  });

  it("prefers the draft over the sample", async () => {
    const result = await loadInitialSource(depsFor(PAGE, { draft: DRAFT }));

    expect(result).toEqual({ source: { kind: "draft", text: DRAFT }, host: { theme: "spec" } });
  });

  it("falls back to the sample when there is nothing else", async () => {
    const result = await loadInitialSource(depsFor(PAGE));

    expect(result).toEqual({ source: { kind: "sample", text: SAMPLE }, host: { theme: "spec" } });
  });

  it("ignores an unrelated hash", async () => {
    const result = await loadInitialSource(depsFor(`${PAGE}#section`, { draft: DRAFT }));

    expect(result.source).toEqual({ kind: "draft", text: DRAFT });
  });
});

describe("loadInitialSource failures fall back with a problem", () => {
  it.each([
    ["a payload that is not base64", "#spec=abc$def"],
    ["an empty #spec= payload", "#spec="],
  ])("returns the draft and a LINK_DECODE problem for %s", async (_name, hash) => {
    const result = await loadInitialSource(depsFor(`${PAGE}${hash}`, { draft: DRAFT }));

    expect(result).toEqual({
      source: { kind: "draft", text: DRAFT },
      host: { theme: "spec" },
      problem: NOT_BASE64_PROBLEM,
    });
  });

  it("returns the draft and a LINK_DECODE problem for a link cut to a stray-bit length", async () => {
    const whole = deflateRawSync(Buffer.from('{"title":"cut short"}')).toString("base64url");
    const cut = whole.slice(0, whole.length - (whole.length % 4) - 3);
    expect(cut.length % 4).toBe(1);

    const result = await loadInitialSource(depsFor(`${PAGE}#spec=${cut}`, { draft: DRAFT }));

    expect(result).toEqual({
      source: { kind: "draft", text: DRAFT },
      host: { theme: "spec" },
      problem: NOT_BASE64_PROBLEM,
    });
  });

  it("returns the draft and a LINK_DECODE problem naming the reason for a corrupted deflate stream", async () => {
    const whole = deflateRawSync(Buffer.from(JSON.stringify({ rows: Array(200).fill("abc") })));
    const truncated = whole.subarray(0, Math.floor(whole.length / 2)).toString("base64url");

    const result = await loadInitialSource(depsFor(`${PAGE}#spec=${truncated}`, { draft: DRAFT }));

    expect(result).toEqual({
      source: { kind: "draft", text: DRAFT },
      host: { theme: "spec" },
      problem: {
        severity: "error",
        code: "LINK_DECODE",
        message:
          "This link's spec could not be decoded (deflate). The link's spec payload is not valid deflate data. The link may be cut short.",
      },
    });
  });

  it("returns the sample when a bad link has no draft behind it", async () => {
    const result = await loadInitialSource(depsFor(`${PAGE}#spec=abc$def`));

    expect(result).toEqual({
      source: { kind: "sample", text: SAMPLE },
      host: { theme: "spec" },
      problem: NOT_BASE64_PROBLEM,
    });
  });

  it("returns the draft and a SOURCE_FETCH problem when ?src= fails to load", async () => {
    const result = await loadInitialSource(
      depsFor(`${PAGE}?src=https://example.com/missing.json`, {
        draft: DRAFT,
        fetch: respondingWith("nope", 404),
      }),
    );

    expect(result).toEqual({
      source: { kind: "draft", text: DRAFT },
      host: { theme: "spec" },
      problem: {
        severity: "error",
        code: "SOURCE_FETCH",
        message:
          "example.com answered 404 for https://example.com/missing.json. Check the ?src= address.",
      },
    });
  });

  it("returns the sample and a SOURCE_FETCH problem when ?src= is refused", async () => {
    const result = await loadInitialSource(depsFor(`${PAGE}?src=http://example.com/a.json`));

    expect(result).toEqual({
      source: { kind: "sample", text: SAMPLE },
      host: { theme: "spec" },
      problem: {
        severity: "error",
        code: "SOURCE_FETCH",
        message: refusedSource("http://example.com/a.json"),
      },
    });
  });

  it("returns a SOURCE_FETCH problem for a ?src= that is not a URL", async () => {
    const result = await loadInitialSource(depsFor(`${PAGE}?src=not%20a%20url`));

    expect(result).toEqual({
      source: { kind: "sample", text: SAMPLE },
      host: { theme: "spec" },
      problem: { severity: "error", code: "SOURCE_FETCH", message: refusedSource("not a url") },
    });
  });

  it("falls back to the draft with a SOURCE_FETCH problem and logs an unexpected failure", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const failure = new Error("body stream broke");

    const result = await loadInitialSource(
      depsFor(`${PAGE}?src=https://example.com/a.json`, {
        draft: DRAFT,
        fetch: async () => {
          throw failure;
        },
      }),
    );

    expect(result).toEqual({
      source: { kind: "draft", text: DRAFT },
      host: { theme: "spec" },
      problem: {
        severity: "error",
        code: "SOURCE_FETCH",
        message: "The ?src= spec could not be loaded.",
      },
    });
    expect(logged.mock.calls).toEqual([[failure]]);
  });
});

describe("loadInitialSource host options", () => {
  it.each([
    ["no params", "", { theme: "spec" }],
    ["theme=site", "?theme=site", { theme: "site" }],
    ["theme=spec", "?theme=spec", { theme: "spec" }],
    ["renderer=canvas", "?renderer=canvas", { theme: "spec", renderer: "canvas" }],
    ["renderer=svg", "?renderer=svg", { theme: "spec", renderer: "svg" }],
    ["both", "?theme=site&renderer=canvas", { theme: "site", renderer: "canvas" }],
    ["unknown values", "?theme=neon&renderer=webgl", { theme: "spec" }],
  ])("reads %s", async (_name, query, host) => {
    const result = await loadInitialSource(depsFor(`${PAGE}${query}`));

    expect(result.host).toEqual(host);
  });

  it("reads host options alongside a fragment link", async () => {
    const result = await loadInitialSource(
      depsFor(`${PAGE}?theme=site&renderer=canvas${specHash("{}")}`),
    );

    expect(result.host).toEqual({ theme: "site", renderer: "canvas" });
  });
});

describe("fetchSource schemes", () => {
  it.each([
    ["http:", "http://example.com/a.json", "example.com"],
    ["data:", "data:application/json,%7B%7D", ""],
    ["javascript:", "javascript:alert(1)", ""],
    ["a relative path without a leading slash", "a.json", ""],
    ["a protocol-relative URL", "//example.com/a.json", ""],
    ["text that is not a URL", "https://", ""],
    ["an empty value", "", ""],
    // These start with one slash yet resolve to another host.
    ["a backslash after the slash", "/\\evil.com/a.json", "evil.com"],
    ["a tab after the slash", "/\t/evil.com/x", "evil.com"],
  ])("refuses %s before any request", async (_name, raw, host) => {
    const requested: string[] = [];
    const recordingFetch: typeof fetch = async (input) => {
      requested.push(String(input));
      return new Response("{}");
    };

    const error = await fetchFailure(raw, recordingFetch);

    expect(error).toMatchObject({ reason: "scheme", host, message: refusedSource(raw) });
    expect(requested).toEqual([]);
  });

  it("accepts https: URLs", async () => {
    const result = await fetchSource(
      "https://raw.githubusercontent.com/o/r/main/a.json",
      ORIGIN,
      respondingWith('{"ok":1}'),
    );

    expect(result).toEqual({
      text: '{"ok":1}',
      url: "https://raw.githubusercontent.com/o/r/main/a.json",
    });
  });

  it("accepts same-origin paths starting with /", async () => {
    const result = await fetchSource("/a b.json", ORIGIN, respondingWith("{}"));

    expect(result).toEqual({ text: "{}", url: `${ORIGIN}/a%20b.json` });
  });

  it("still loads a same-origin path in a browser without URL.parse, as Safari before 18 must", async () => {
    vi.spyOn(URL, "parse").mockImplementation(() => {
      throw new TypeError("URL.parse is not a function");
    });

    const result = await fetchSource("/a.json", ORIGIN, async () => new Response("{}"));

    expect(result).toEqual({ text: "{}", url: `${ORIGIN}/a.json` });
  });
});

describe("fetchSource request", () => {
  it("fetches with credentials omitted and an abort signal", async () => {
    const seen: { url: string; init?: RequestInit }[] = [];
    const fetchFn: typeof fetch = async (input, init) => {
      seen.push({ url: String(input), init });
      return new Response("{}");
    };

    await fetchSource("https://example.com/a.json", ORIGIN, fetchFn);

    expect(seen).toHaveLength(1);
    expect(seen[0]?.url).toBe("https://example.com/a.json");
    expect(seen[0]?.init?.credentials).toBe("omit");
    expect(seen[0]?.init?.signal).toBeInstanceOf(AbortSignal);
  });

  it("ignores the content type", async () => {
    for (const type of ["text/html", "application/octet-stream", "application/json"]) {
      const result = await fetchSource(
        "https://example.com/a",
        ORIGIN,
        respondingWith('{"a":1}', 200, { "content-type": type }),
      );
      expect(result.text).toBe('{"a":1}');
    }
  });

  it("decodes UTF-8 split across chunks", async () => {
    const bytes = new TextEncoder().encode('{"t":"📈"}');
    const cut = bytes.indexOf(0xf0) + 2;
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(bytes.slice(0, cut));
        controller.enqueue(bytes.slice(cut));
        controller.close();
      },
    });

    const result = await fetchSource(
      "https://example.com/a",
      ORIGIN,
      async () => new Response(stream),
    );

    expect(result.text).toBe('{"t":"📈"}');
  });
});

describe("fetchSource failures", () => {
  it("reports a non-2xx answer with its code and the host", async () => {
    const error = await fetchFailure("https://example.com/a.json", respondingWith("gone", 410));

    expect(error.reason).toBe("status");
    expect(error.host).toBe("example.com");
    expect(error.message).toContain("410");
  });

  it("explains a network failure with the CORS advice and keeps the cause", async () => {
    const cause = new TypeError("Failed to fetch");
    const error = await fetchFailure("https://example.com/a.json", async () => {
      throw cause;
    });

    expect(error.reason).toBe("network");
    expect(error.host).toBe("example.com");
    expect(error.message).toContain("Access-Control-Allow-Origin");
    expect(error.message).toContain("raw.githubusercontent.com");
    expect(error.cause).toBe(cause);
  });

  it("accepts a body of exactly MAX_SOURCE_BYTES", async () => {
    const { stream } = countedStream(5, 1024 * 1024);

    const result = await fetchSource(
      "https://example.com/a",
      ORIGIN,
      async () => new Response(stream),
    );

    expect(result.text.length).toBe(MAX_SOURCE_BYTES);
  });

  it("stops reading past MAX_SOURCE_BYTES when Content-Length is absent", async () => {
    const { state, stream } = countedStream(50, 1024 * 1024);

    const error = await fetchFailure("https://example.com/a", async () => new Response(stream));

    expect(error.reason).toBe("too-large");
    expect(state.pulled).toBeLessThan(10);
  });

  it("stops reading past MAX_SOURCE_BYTES when Content-Length lies", async () => {
    const { state, stream } = countedStream(50, 1024 * 1024);

    const error = await fetchFailure(
      "https://example.com/a",
      async () => new Response(stream, { headers: { "content-length": "10" } }),
    );

    expect(error.reason).toBe("too-large");
    expect(state.pulled).toBeLessThan(10);
  });

  it("checks the length of a body that has no stream", async () => {
    const noStream = {
      ok: true,
      status: 200,
      body: null,
      text: async () => "a".repeat(MAX_SOURCE_BYTES + 1),
    } as unknown as Response;

    const error = await fetchFailure("https://example.com/a", async () => noStream);

    expect(error.reason).toBe("too-large");
  });

  it("times out after SOURCE_TIMEOUT_MS when the server never answers", async () => {
    vi.useFakeTimers();
    // Node's AbortSignal.timeout runs on a native timer the fake clock cannot
    // advance, so stand in for it with a signal the test fires at the deadline.
    const deadline = new AbortController();
    const timeoutSpy = vi.spyOn(AbortSignal, "timeout").mockImplementation(() => deadline.signal);
    const hangingFetch: typeof fetch = (_input, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
      });

    const pending = fetchFailure("https://example.com/slow.json", hangingFetch);
    await vi.advanceTimersByTimeAsync(SOURCE_TIMEOUT_MS);
    deadline.abort(new DOMException("The operation timed out.", "TimeoutError"));
    const error = await pending;

    expect(timeoutSpy).toHaveBeenCalledWith(SOURCE_TIMEOUT_MS);
    expect(error.reason).toBe("timeout");
    expect(error.host).toBe("example.com");
  });
});
