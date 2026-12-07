/**
 * When an island may play: once enough of it is in view and its section's
 * entrance has finished, and only while it stays sufficiently in view in a visible tab.
 *
 * The entrance is `@steamfield/ui/reveal`'s: the nearest `[data-reveal]`
 * ancestor gets `data-revealed`, and its children transition in. The player
 * waits for that attribute and then for every CSS transition inside the
 * section to finish, so the pointer never moves while the frame is still
 * arriving. Without a reveal ancestor, or when the reveal gate is off
 * (`data-motion-ready` missing on `<html>`, so nothing starts hidden), being in
 * view is enough, including when the gate comes off while the island waits.
 */

/** What the island's surroundings allow right now. */
export type Stage = {
  /** The island has had its required visible share and its entrance is over; stays true once set. */
  ready: boolean;
  /**
   * Less than the required share of the island (or the required share of the viewport, for an island taller than
   * it) is in view, so a reader scrolling to it doesn't miss the start.
   */
  offscreen: boolean;
  /** The tab is in the background. */
  hidden: boolean;
};

/** Share of the island, or of the viewport for an island taller than it, that counts as in view. */
const IN_VIEW_SHARE = 0.5;

/** True when the intersection covers the required share of the island or viewport. */
function enoughInView(
  intersecting: boolean,
  ratio: number,
  height: number,
  viewport: number,
  share: number,
): boolean {
  return intersecting && (ratio >= share || height >= viewport * share);
}

/**
 * Rechecks the viewport before competing players act: another stage's observer
 * callback can arrive before this one's offscreen report during a fast scroll.
 * The observer still accounts for clipping ancestors and keeps the running clock held.
 */
export function stageInView(island: HTMLElement, visibleShare = IN_VIEW_SHARE): boolean {
  const bounds = island.getBoundingClientRect();
  const width = Math.max(0, Math.min(bounds.right, innerWidth) - Math.max(bounds.left, 0));
  const height = Math.max(0, Math.min(bounds.bottom, innerHeight) - Math.max(bounds.top, 0));
  return enoughInView(
    width > 0 && height > 0,
    (width * height) / (bounds.width * bounds.height),
    height,
    innerHeight,
    visibleShare,
  );
}

/** Resolves on the next frame after the browser has applied pending style changes. */
function nextFrame(): Promise<void> {
  return new Promise((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
  );
}

/** True while the reveal gate is on, so a section starts hidden until it is revealed. */
function gateOn(): boolean {
  return document.documentElement.hasAttribute("data-motion-ready");
}

/**
 * Resolves with `'revealed'` once `section` has `data-revealed`, or with
 * `'ungated'` once the reveal gate comes off `<html>`: the gate script drops it
 * when the reveal module never loads, and the reveal module drops it when
 * reduced motion turns on, so no reveal will come. Never resolves if `signal`
 * aborts first.
 */
function whenRevealedOrUngated(
  section: Element,
  signal: AbortSignal,
): Promise<"revealed" | "ungated"> {
  return new Promise((resolve) => {
    const outcome = (): "revealed" | "ungated" | null => {
      if (section.hasAttribute("data-revealed")) return "revealed";
      return gateOn() ? null : "ungated";
    };
    const already = outcome();
    if (already) return resolve(already);
    const observer = new MutationObserver(() => {
      const settled = outcome();
      if (!settled) return;
      observer.disconnect();
      resolve(settled);
    });
    observer.observe(section, { attributes: true, attributeFilter: ["data-revealed"] });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-motion-ready"],
    });
    signal.addEventListener("abort", () => observer.disconnect(), { once: true });
  });
}

/** Resolves once the entrance around `island` has finished, or at once when there is none to wait for. */
export async function whenEntranceEnded(island: Element, signal: AbortSignal): Promise<void> {
  const section = island.closest("[data-reveal]");
  if (!section || !gateOn()) return;
  // Without the gate nothing is hidden, so there is no entrance left to wait for.
  if ((await whenRevealedOrUngated(section, signal)) === "ungated") return;
  // The transitions start on the style pass after the attribute lands.
  await nextFrame();
  const entrances = section
    .getAnimations({ subtree: true })
    .filter((animation) => animation instanceof CSSTransition);
  // A transition the browser cancels (its element removed or restyled) has ended too.
  await Promise.all(entrances.map((animation) => animation.finished.catch(() => undefined)));
}

/** Watches the required visible share as both the island and viewport change size. */
function watchVisibility(
  island: HTMLElement,
  share: number,
  report: (entry: IntersectionObserverEntry) => void,
): () => void {
  let observer: IntersectionObserver;
  const observe = () => {
    observer?.disconnect();
    const height = island.getBoundingClientRect().height;
    const viewportShare =
      height > 0 ? Math.min(share, (window.innerHeight * share) / height) : share;
    observer = new IntersectionObserver(
      (entries) => {
        const entry = entries.at(-1);
        if (entry) report(entry);
      },
      {
        threshold:
          share === IN_VIEW_SHARE
            ? Array.from({ length: 21 }, (_, step) => step / 20)
            : [...Array.from({ length: 21 }, (_, step) => step / 20), viewportShare],
      },
    );
    observer.observe(island);
  };
  observe();
  if (share === IN_VIEW_SHARE) return () => observer.disconnect();
  const resize = new ResizeObserver(observe);
  resize.observe(island);
  window.addEventListener("resize", observe);
  return () => {
    observer.disconnect();
    resize.disconnect();
    window.removeEventListener("resize", observe);
  };
}

/**
 * Reports `island`'s stage to `onChange` now and whenever it changes. Returns
 * the function that stops watching.
 */
export function watchStage(
  island: HTMLElement,
  onChange: (stage: Stage) => void,
  visibleShare = IN_VIEW_SHARE,
): () => void {
  const watching = new AbortController();
  const stage: Stage = {
    ready: false,
    offscreen: true,
    hidden: document.visibilityState === "hidden",
  };
  let seenEnough = false;
  let entered = false;
  const report = () => {
    const ready = seenEnough && entered;
    if (watching.signal.aborted) return;
    stage.ready = ready;
    onChange({ ...stage });
  };

  whenEntranceEnded(island, watching.signal).then(() => {
    entered = true;
    report();
  });
  const stopVisibility = watchVisibility(island, visibleShare, (entry) => {
    const enough = enoughInView(
      entry.isIntersecting,
      entry.intersectionRatio,
      entry.intersectionRect.height,
      entry.rootBounds?.height ?? innerHeight,
      visibleShare,
    );
    stage.offscreen = !enough;
    if (enough) seenEnough = true;
    report();
  });
  const onVisibility = () => {
    stage.hidden = document.visibilityState === "hidden";
    report();
  };
  document.addEventListener("visibilitychange", onVisibility);
  return () => {
    watching.abort();
    stopVisibility();
    document.removeEventListener("visibilitychange", onVisibility);
  };
}
