/**
 * The hash holder on the edges a browser test cannot reach cheaply: hashes that
 * name no landing section, a reload, going back or forward, a browser without
 * the Navigation API, the reader taking over mid-scroll, and teardown. happy-dom
 * has no layout and no Navigation API, so the browser's side comes from stubs:
 * a ResizeObserver that reports the page's height changes to the observers
 * still observing, and a `navigation` that fires the navigate event a followed
 * link or a history traversal would. Landing and letting go in a real browser
 * are in e2e/landing-anchor.spec.ts.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { holdHashTarget } from "./landing-anchor";

/** The callbacks of the ResizeObservers currently observing, as the browser would deliver them. */
const observing = new Set<() => void>();
const stops: Array<() => void> = [];
let navigation: EventTarget;

beforeEach(() => {
  observing.clear();
  document.body.innerHTML = `
    <main id="main">
      <section id="motion"></section>
      <section id="vocabulary"><div id="hero-install-npm" role="tabpanel"></div></section>
    </main>`;
  window.scrollTo(0, 0);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      readonly #deliver: () => void;
      constructor(callback: () => void) {
        this.#deliver = () => callback();
      }
      observe() {
        observing.add(this.#deliver);
      }
      disconnect() {
        observing.delete(this.#deliver);
      }
    },
  );
  navigation = new EventTarget();
  vi.stubGlobal("navigation", navigation);
});

afterEach(() => {
  for (const stop of stops.splice(0)) stop();
  history.replaceState(null, "", "/");
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** The page's height changes: every observer still observing hears of it. */
function resizePage() {
  for (const deliver of [...observing]) deliver();
}

/** Spies on `scrollIntoView`; each call's `this` is the section put back at the top. */
function watchPutBacks() {
  const putBack = vi.spyOn(HTMLElement.prototype, "scrollIntoView").mockImplementation(() => {});
  // happy-dom lays nothing out: give every section the viewport position a real page would, 2,000px down the page.
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
    () => ({ top: 2000 - window.scrollY }) as DOMRect,
  );
  return putBack;
}

/** The ids of the sections put back at the top, in order. */
const putBackIds = (putBack: ReturnType<typeof watchPutBacks>) =>
  putBack.mock.contexts.map((section) => (section as HTMLElement).id);

/** Opens the page at `/${hash}` and starts the holder, as the landing script does. */
function openAt(hash: string) {
  history.replaceState(null, "", `/${hash}`);
  const putBack = watchPutBacks();
  stops.push(holdHashTarget(document));
  return putBack;
}

/** A same-page navigation to `hash`, as the browser runs it: navigate, the new URL, then hashchange. */
function navigateTo(hash: string, navigationType: NavigationType = "push") {
  const destination = { url: new URL(hash, window.location.href).href };
  navigation.dispatchEvent(
    Object.assign(new Event("navigate"), { hashChange: true, navigationType, destination }),
  );
  history.replaceState(null, "", hash);
  window.dispatchEvent(new HashChangeEvent("hashchange"));
}

/** The browser's own scroll to a followed link ends. */
const scrollEnds = () => window.dispatchEvent(new Event("scrollend"));

/** The reader moves the scroll with no input event, as a scrollbar drag or a screen reader does. */
function readerScrollsTo(top: number) {
  window.scrollTo(0, top);
  window.dispatchEvent(new Event("scroll"));
}

describe("holdHashTarget on arrival", () => {
  it("puts the linked section back at the top each time the page's height changes", () => {
    const putBack = openAt("#motion");
    resizePage();
    resizePage();
    expect(putBackIds(putBack)).toEqual(["motion", "motion", "motion"]);
  });

  it.each([
    ["is not valid percent-encoding", "#%E0%A4"],
    ["names no element", "#nowhere"],
    ["names an element that is not a landing section", "#hero-install-npm"],
    ["names the skip link's target", "#main"],
    ["is empty", "#"],
  ])("holds nothing, and throws nothing, for a hash that %s", (_, hash) => {
    const putBack = openAt(hash);
    resizePage();
    expect(putBack).not.toHaveBeenCalled();
    expect(observing.size).toBe(0);
  });

  it("decodes a percent-encoded section id", () => {
    const putBack = openAt("#%6Dotion");
    expect(putBackIds(putBack)).toEqual(["motion"]);
  });

  it("leaves a reload to the browser's scroll restoration, but holds a link followed after it", () => {
    vi.spyOn(performance, "getEntriesByType").mockReturnValue([
      { type: "reload" } as unknown as PerformanceEntry,
    ]);
    const putBack = openAt("#motion");
    resizePage();
    expect(putBack).not.toHaveBeenCalled();

    navigateTo("#vocabulary");
    scrollEnds();
    resizePage();
    expect(putBackIds(putBack)).toEqual(["vocabulary", "vocabulary"]);
  });

  it("lets go after a scroll the reader made with no input event", () => {
    const putBack = openAt("#motion");
    readerScrollsTo(800);
    putBack.mockClear();
    resizePage();
    expect(putBack).not.toHaveBeenCalled();
    expect(observing.size).toBe(0);
  });

  it("lets go at the reader's first input", () => {
    const putBack = openAt("#motion");
    window.dispatchEvent(new Event("wheel"));
    putBack.mockClear();
    resizePage();
    expect(putBack).not.toHaveBeenCalled();
  });

  it("lets go once the page's height has not changed for four seconds", () => {
    vi.useFakeTimers();
    const putBack = openAt("#motion");
    resizePage();
    vi.advanceTimersByTime(3999);
    resizePage();
    expect(putBackIds(putBack)).toEqual(["motion", "motion", "motion"]);
    vi.advanceTimersByTime(4000);
    resizePage();
    expect(putBack).toHaveBeenCalledTimes(3);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("lets go after twelve seconds however often the height keeps changing", () => {
    vi.useFakeTimers();
    const putBack = openAt("#motion");
    for (let second = 1; second < 12; second += 1) {
      vi.advanceTimersByTime(1000);
      resizePage();
    }
    putBack.mockClear();
    vi.advanceTimersByTime(999);
    resizePage();
    expect(putBackIds(putBack)).toEqual(["motion"]);

    putBack.mockClear();
    vi.advanceTimersByTime(1);
    resizePage();
    expect(putBackIds(putBack)).toEqual([]);
    expect(observing.size).toBe(0);
  });
});

describe("holdHashTarget for a link followed within the page", () => {
  it("holds the new section once its scroll ends, and no longer the first", () => {
    const putBack = openAt("#motion");
    navigateTo("#vocabulary");
    scrollEnds();
    putBack.mockClear();
    resizePage();
    expect(putBackIds(putBack)).toEqual(["vocabulary"]);
    expect(observing.size).toBe(1);
  });

  it("holds a section linked from a page opened with no hash", () => {
    const putBack = openAt("");
    expect(observing.size).toBe(0);
    navigateTo("#vocabulary");
    scrollEnds();
    resizePage();
    expect(putBackIds(putBack)).toEqual(["vocabulary", "vocabulary"]);
  });

  it("leaves the browser's scroll alone until it ends, then puts the section back", () => {
    vi.useFakeTimers();
    const putBack = openAt("");
    navigateTo("#vocabulary");
    // A smooth scroll: a scroll event each frame, with the page growing on the way.
    for (let frame = 1; frame <= 30; frame += 1) {
      window.scrollTo(0, frame * 50);
      window.dispatchEvent(new Event("scroll"));
      resizePage();
      vi.advanceTimersByTime(16);
    }
    expect(putBack).not.toHaveBeenCalled();
    scrollEnds();
    expect(putBackIds(putBack)).toEqual(["vocabulary"]);
  });

  it("holds the section once the scroll has been quiet, in a browser that sends no scrollend", () => {
    vi.useFakeTimers();
    const putBack = openAt("");
    navigateTo("#vocabulary");
    window.dispatchEvent(new Event("scroll"));
    vi.advanceTimersByTime(149);
    expect(putBack).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(putBackIds(putBack)).toEqual(["vocabulary"]);
  });

  it("holds a section the link needed no scroll to reach", () => {
    vi.useFakeTimers();
    const putBack = openAt("");
    navigateTo("#vocabulary");
    vi.advanceTimersByTime(149);
    expect(putBack).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(putBackIds(putBack)).toEqual(["vocabulary"]);
  });

  it("holds nothing when the reader takes over before the browser's scroll ends", () => {
    const putBack = openAt("");
    navigateTo("#vocabulary");
    window.dispatchEvent(new Event("touchstart"));
    scrollEnds();
    resizePage();
    expect(putBack).not.toHaveBeenCalled();
    expect(observing.size).toBe(0);
  });

  it("lets go of the new section after the reader's scroll with no input event", () => {
    const putBack = openAt("#motion");
    navigateTo("#vocabulary");
    scrollEnds();
    readerScrollsTo(600);
    putBack.mockClear();
    resizePage();
    expect(putBack).not.toHaveBeenCalled();
  });

  it("leaves going back or forward to the browser and ends the earlier hold", () => {
    const putBack = openAt("#motion");
    navigateTo("#vocabulary", "traverse");
    scrollEnds();
    putBack.mockClear();
    resizePage();
    expect(putBack).not.toHaveBeenCalled();
    expect(observing.size).toBe(0);
  });

  it.each([
    ["the vocabulary wall's filter", "#vocabulary=maps"],
    ["a tab panel", "#hero-install-npm"],
    ["no element", "#nowhere"],
    ["malformed percent-encoding", "#%E0%A4"],
  ])("holds nothing for a hash naming %s, and ends the earlier hold", (_, hash) => {
    const putBack = openAt("#motion");
    navigateTo(hash);
    scrollEnds();
    putBack.mockClear();
    resizePage();
    expect(putBack).not.toHaveBeenCalled();
    expect(observing.size).toBe(0);
  });

  it("ends the hold but starts none on a hash change when the browser has no Navigation API", () => {
    vi.stubGlobal("navigation", undefined);
    const putBack = openAt("#motion");
    history.replaceState(null, "", "#vocabulary");
    window.dispatchEvent(new HashChangeEvent("hashchange"));
    scrollEnds();
    putBack.mockClear();
    resizePage();
    expect(putBack).not.toHaveBeenCalled();
    expect(observing.size).toBe(0);
  });

  it("holds only the latest of two links followed in a row", () => {
    const putBack = openAt("");
    navigateTo("#motion");
    navigateTo("#vocabulary");
    scrollEnds();
    resizePage();
    expect(putBackIds(putBack)).toEqual(["vocabulary", "vocabulary"]);
    expect(observing.size).toBe(1);
  });
});

describe("holdHashTarget's stop", () => {
  it("ends a hold in progress and leaves no observer or timer behind", () => {
    vi.useFakeTimers();
    const putBack = openAt("#motion");
    stops.pop()?.();
    putBack.mockClear();
    resizePage();
    expect(putBack).not.toHaveBeenCalled();
    expect(observing.size).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("cancels a link's hold still waiting for its scroll to end", () => {
    vi.useFakeTimers();
    const putBack = openAt("");
    navigateTo("#vocabulary");
    stops.pop()?.();
    scrollEnds();
    vi.runAllTimers();
    resizePage();
    expect(putBack).not.toHaveBeenCalled();
    expect(observing.size).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("stops following links", () => {
    const putBack = openAt("");
    stops.pop()?.();
    navigateTo("#vocabulary");
    scrollEnds();
    resizePage();
    expect(putBack).not.toHaveBeenCalled();
    expect(observing.size).toBe(0);
  });
});
