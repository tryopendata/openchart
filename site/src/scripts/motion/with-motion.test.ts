/**
 * `withMotion` under each motion preference, and when GSAP fails to load. The
 * preference is a browser global, so `matchMedia` is faked with a query list
 * whose `matches` can flip. GSAP is the lazy chunk a page downloads: each case
 * gets fresh modules, so it counts its own imports of `gsap`, and a case can make
 * that import fail the way a dropped chunk does. Otherwise GSAP runs for real.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type * as Motion from "./index";

const chunkFailure = new Error("chunk failed to load");

/** The `gsap` chunk as the page fetches it: imports counted, and failing while `fail` is set. */
const gsapChunk = { imports: 0, fail: false };

type Listener = (event: { matches: boolean; media: string }) => void;

/** A fake media preference: every query list it hands out follows `reduce`, and `flip` notifies them. */
function fakeMotionPreference(reduce: boolean) {
  const lists: { media: string; listeners: Set<Listener> }[] = [];
  let reduced = reduce;
  const matchesFor = (query: string) =>
    query.includes("no-preference") ? !reduced : query.includes("reduce") ? reduced : false;
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => {
      const entry = { media: query, listeners: new Set<Listener>() };
      lists.push(entry);
      return {
        get matches() {
          return matchesFor(query);
        },
        media: query,
        addEventListener: (_: string, listener: Listener) => entry.listeners.add(listener),
        removeEventListener: (_: string, listener: Listener) => entry.listeners.delete(listener),
        addListener: (listener: Listener) => entry.listeners.add(listener),
        removeListener: (listener: Listener) => entry.listeners.delete(listener),
      };
    }),
  );
  return {
    flip(toReduce: boolean) {
      reduced = toReduce;
      for (const { media, listeners } of lists) {
        for (const listener of [...listeners]) listener({ matches: matchesFor(media), media });
      }
    },
  };
}

let withMotion: typeof Motion.withMotion;
/** The ScrollTrigger each case's own GSAP registered, if it loaded one. */
let loadedTriggers: { disable(): void } | undefined;

// The module installs a page-lifetime height observer on its first successful load.
const observers: ResizeObserver[] = [];

beforeEach(async () => {
  vi.resetModules();
  vi.stubGlobal(
    "ResizeObserver",
    class extends ResizeObserver {
      constructor(callback: ResizeObserverCallback) {
        super(callback);
        observers.push(this);
      }
    },
  );
  gsapChunk.imports = 0;
  gsapChunk.fail = false;
  loadedTriggers = undefined;
  // Registered per case: a mocked module's result outlives vi.resetModules, a new factory doesn't.
  vi.doMock("gsap", async (importOriginal) => {
    gsapChunk.imports += 1;
    if (gsapChunk.fail) throw chunkFailure;
    return importOriginal();
  });
  const motion = await import("./index");
  withMotion = (setup) => {
    const recorded: typeof setup = (tools) => {
      loadedTriggers = tools.ScrollTrigger;
      return setup(tools);
    };
    // withMotion names the section in its load error by the setup's name.
    Object.defineProperty(recorded, "name", { value: setup.name });
    return motion.withMotion(recorded);
  };
});

afterEach(() => {
  // ScrollTrigger keeps a 250ms interval that calls requestAnimationFrame; left running it
  // can fire after the test environment is torn down and fail the whole run.
  for (const observer of observers.splice(0)) observer.disconnect();
  loadedTriggers?.disable();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("withMotion", () => {
  it("never loads GSAP or runs setup when the reader prefers reduced motion", async () => {
    const preference = fakeMotionPreference(true);
    const setup = vi.fn();
    const teardown = withMotion(setup);
    expect(teardown).not.toThrow();
    await vi.dynamicImportSettled();
    expect(gsapChunk.imports).toBe(0);

    // A section set up once motion is allowed loads GSAP; the reduced one still never ran.
    preference.flip(false);
    const later = vi.fn();
    withMotion(later);
    await vi.waitFor(() => expect(later).toHaveBeenCalledTimes(1));
    expect(gsapChunk.imports).toBe(1);
    expect(setup).not.toHaveBeenCalled();
  });

  it("hands setup registered GSAP tools, and the teardown reverts what setup made", async () => {
    fakeMotionPreference(false);
    const target = document.createElement("div");
    let cleaned = false;
    const teardown = withMotion(({ gsap, ScrollTrigger, Flip, Draggable }) => {
      expect([ScrollTrigger, Flip, Draggable].every(Boolean)).toBe(true);
      gsap.set(target, { x: 40 });
      return () => {
        cleaned = true;
      };
    });
    await vi.waitFor(() => expect(target.style.transform).toContain("40px"));
    teardown();
    expect(cleaned).toBe(true);
    expect(target.style.transform).not.toContain("40px");
  });

  it("never runs setup when torn down before GSAP has loaded", async () => {
    fakeMotionPreference(false);
    const setup = vi.fn();
    withMotion(setup)();
    // A section set up after it waits on the same load, so once it has run, so has any setup.
    const later = vi.fn();
    withMotion(later);
    await vi.waitFor(() => expect(later).toHaveBeenCalledTimes(1));
    expect(setup).not.toHaveBeenCalled();
  });

  it("reverts setup's work when the reader turns on reduced motion later", async () => {
    const preference = fakeMotionPreference(false);
    const target = document.createElement("div");
    let cleaned = false;
    withMotion(({ gsap }) => {
      gsap.set(target, { x: 40 });
      return () => {
        cleaned = true;
      };
    });
    await vi.waitFor(() => expect(target.style.transform).toContain("40px"));
    preference.flip(true);
    await vi.waitFor(() => expect(cleaned).toBe(true));
    expect(target.style.transform).not.toContain("40px");
  });

  it("logs one error naming the section when GSAP fails to load, and a later call tries again", async () => {
    fakeMotionPreference(false);
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    gsapChunk.fail = true;
    const setup = vi.fn();
    Object.defineProperty(setup, "name", { value: "the hero desk" });
    withMotion(setup);
    await vi.waitFor(() => expect(error).toHaveBeenCalledTimes(1));
    const [message, failure] = error.mock.calls[0] ?? [];
    expect(message).toBe(
      "withMotion: GSAP failed to load, so the hero desk shows its final state without motion.",
    );
    // Vitest can wrap the error thrown by the chunk's import factory.
    expect(failure instanceof Error ? (failure.cause ?? failure) : failure).toBe(chunkFailure);
    expect(setup).not.toHaveBeenCalled();

    gsapChunk.fail = false;
    const retried = vi.fn();
    withMotion(retried);
    await vi.waitFor(() => expect(retried).toHaveBeenCalledTimes(1));
    expect(gsapChunk.imports).toBe(2);
    expect(error).toHaveBeenCalledTimes(1);
  });
});
