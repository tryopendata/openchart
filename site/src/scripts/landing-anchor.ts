/**
 * Keeps a landing section the reader followed a link to (`/#motion`) in place
 * while the page settles. Sections above it grow as their islands hydrate, and
 * hydration replaces the nodes the browser's scroll anchoring would hold steady,
 * so the browser's one scroll to the hash ends well short of the target or
 * drifts off it. Until the reader scrolls (reader-scroll.ts tells their scrolls
 * from the page's), each change in the page's height puts the target back at
 * the top. A link followed within the page (the hero's "See the chart types",
 * a second link from the address bar) gets the same hold once the browser's own
 * scroll to it ends, and ends the hold before it. A reload, and going back or
 * forward, are left to the browser's scroll restoration.
 */
import { LANDING_SECTION_IDS } from "../landing/copy";
import {
  navigationRestoresScroll,
  onReaderInput,
  scrollByPage,
  whenReaderScrolls,
} from "./reader-scroll";

/** After this long with no change in height the page has settled. */
const SETTLED_MS = 4000;
/** The hold ends after this long however often the height changes, so a page that keeps growing never traps the scroll. */
const LONGEST_HOLD_MS = 12_000;
/**
 * A followed link's own scroll has ended once this long passes with no scroll
 * event: the fallback for a browser without `scrollend`, and for a link that
 * needed no scroll at all.
 */
const SCROLL_QUIET_MS = 150;

/** Only the landing sections are held: other ids on the page (the skip link's `#main`, tab panels) are ordinary links. */
const landingSections: ReadonlySet<string> = new Set(LANDING_SECTION_IDS);

const noHold = () => {};

/** The landing section the URL's hash names, or null when it names none or is not valid percent-encoding. */
function hashTarget(root: Document): HTMLElement | null {
  let id: string;
  try {
    id = decodeURIComponent(root.location.hash.slice(1));
  } catch (error) {
    // A malformed hash (`#%E0%A4`) names no section: there is nothing to hold.
    if (error instanceof URIError) return null;
    throw error;
  }
  return landingSections.has(id) ? root.getElementById(id) : null;
}

/** Holds `target` at the top of the window until the reader takes over or the page settles; returns the function that stops. */
function holdSection(view: Window & typeof globalThis, target: HTMLElement): () => void {
  const putTargetAtTop = () =>
    scrollByPage(view, () => target.scrollIntoView({ block: "start", behavior: "instant" }));

  let settled: ReturnType<typeof setTimeout> | undefined;
  const longest = setTimeout(stop, LONGEST_HOLD_MS);
  const observer = new view.ResizeObserver(() => {
    putTargetAtTop();
    clearTimeout(settled);
    settled = setTimeout(stop, SETTLED_MS);
  });
  // The reader's input stops the hold at once, before a resize could fight a scroll they started.
  const stopInput = onReaderInput(view, stop);
  // Scrolls with no input event (a scrollbar drag, assistive technology) show up as a position the page did not set.
  const stopScrollWatch = whenReaderScrolls(view, stop, target);
  putTargetAtTop();
  observer.observe(view.document.body);

  function stop() {
    observer.disconnect();
    clearTimeout(settled);
    clearTimeout(longest);
    stopInput();
    stopScrollWatch();
  }
  return stop;
}

/**
 * Holds `target` once the browser's scroll to it has ended. Holding sooner
 * would cut a smooth scroll short, and its moving positions would read as the
 * reader's own scroll. The reader's input before then means no hold.
 */
function holdOnceScrollEnds(view: Window & typeof globalThis, target: HTMLElement): () => void {
  let stopHold = noHold;
  let quiet = setTimeout(begin, SCROLL_QUIET_MS);
  const onScroll = () => {
    clearTimeout(quiet);
    quiet = setTimeout(begin, SCROLL_QUIET_MS);
  };
  view.addEventListener("scroll", onScroll, { passive: true });
  view.addEventListener("scrollend", begin);
  const stopInput = onReaderInput(view, stopWaiting);

  function stopWaiting() {
    clearTimeout(quiet);
    view.removeEventListener("scroll", onScroll);
    view.removeEventListener("scrollend", begin);
    stopInput();
  }
  function begin() {
    stopWaiting();
    stopHold = holdSection(view, target);
  }
  return () => {
    stopWaiting();
    stopHold();
  };
}

/**
 * Calls `onHashChange` on each change of the URL's hash within the page, with
 * the landing section a newly followed link names, or null for a hash that
 * names none and for going back or forward. Every hash change follows its own
 * navigate event, and only the Navigation API tells a followed link from a
 * history traversal; without it every change passes null.
 */
function onSamePageLink(
  view: Window,
  onHashChange: (target: HTMLElement | null) => void,
): () => void {
  const navigation: Navigation | undefined = view.navigation;
  let followedLink = false;
  const onNavigate = (event: NavigateEvent) => {
    followedLink = event.navigationType !== "traverse";
  };
  const onHash = () => onHashChange(followedLink ? hashTarget(view.document) : null);
  navigation?.addEventListener("navigate", onNavigate);
  view.addEventListener("hashchange", onHash);
  return () => {
    navigation?.removeEventListener("navigate", onNavigate);
    view.removeEventListener("hashchange", onHash);
  };
}

/** Holds the hash's section, and each one a link within the page names after it; the returned function stops. */
export function holdHashTarget(root: Document): () => void {
  const view = root.defaultView;
  if (!view || typeof view.ResizeObserver !== "function") return noHold;

  const arrivedAt = hashTarget(root);
  let stopHold =
    arrivedAt && !navigationRestoresScroll(view) ? holdSection(view, arrivedAt) : noHold;
  const stopFollowing = onSamePageLink(view, (target) => {
    stopHold();
    stopHold = target ? holdOnceScrollEnds(view, target) : noHold;
  });
  return () => {
    stopFollowing();
    stopHold();
  };
}
