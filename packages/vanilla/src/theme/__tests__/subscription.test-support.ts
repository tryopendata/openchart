/**
 * Shared pages and mount stand-ins for the subscribeHostTheme suites: real happy-dom windows and
 * documents, real MutationObserver and matchMedia, with only the animation frame clock held by
 * the test. Each suite calls `usePages()` at file scope.
 */
import type { DarkMode } from '@opendata-ai/openchart-core';
import { Window } from 'happy-dom';
import { afterEach } from 'vitest';
import type { HostClient, HostSample, HostSubscription } from '../contract';
import { subscribeHostTheme } from '../subscription';

export interface Page {
  readonly window: Window;
  readonly document: Document;
  /** Animation frames requested and not yet run or cancelled. */
  pendingFrames(): number;
  /** Run every pending frame, as the browser would on the next paint. */
  runFrame(): void;
  /** Elements some MutationObserver on this page currently watches. */
  watchedElements(): Set<Node>;
  /** Whether any observer on this page was asked to watch a subtree. */
  observedSubtree(): boolean;
  /** `change` listeners bound to color-scheme media query lists on this page. */
  colorSchemeListeners(): number;
  /**
   * Resolves once every MutationObserver in this window has received the records written so far.
   * A checkpoint observer in the same window writes after the test's writes, and the window
   * delivers observers' records in the order they were queued.
   */
  mutationsDelivered(): Promise<void>;
}

export const pages: Page[] = [];
export const subscriptions: HostSubscription[] = [];

/** Disposes every subscription, then closes every page, after each test. */
export function usePages() {
  afterEach(async () => {
    for (const subscription of subscriptions.splice(0)) subscription.dispose();
    for (const page of pages.splice(0)) await page.window.happyDOM.close();
  });
}

export function openPage(): Page {
  const window = new Window();
  // happy-dom's own typings differ from lib.dom's; the overrides below use the DOM shapes the
  // subscription calls.
  const view = window as unknown as {
    requestAnimationFrame: (callback: FrameRequestCallback) => number;
    cancelAnimationFrame: (id: number) => void;
    MutationObserver: typeof MutationObserver;
    matchMedia: (query: string) => MediaQueryList;
  };
  const frames = new Map<number, FrameRequestCallback>();
  let nextFrame = 1;
  view.requestAnimationFrame = (callback: FrameRequestCallback) => {
    frames.set(nextFrame, callback);
    return nextFrame++;
  };
  view.cancelAnimationFrame = (id: number) => {
    frames.delete(id);
  };
  // Watch the page's own observer and media query APIs, which the subscription must release.
  const watched = new Map<MutationObserver, Set<Node>>();
  let subtree = false;
  const BaseObserver = view.MutationObserver;
  view.MutationObserver = class extends BaseObserver {
    observe(target: Node, options?: MutationObserverInit) {
      if (options?.subtree) subtree = true;
      const set = watched.get(this) ?? new Set<Node>();
      set.add(target);
      watched.set(this, set);
      super.observe(target, options);
    }
    disconnect() {
      watched.delete(this);
      super.disconnect();
    }
  };
  let colorListeners = 0;
  const baseMatchMedia = view.matchMedia.bind(window);
  view.matchMedia = (query: string) => {
    const list = baseMatchMedia(query);
    if (!query.includes('prefers-color-scheme')) return list;
    const add = list.addEventListener.bind(list);
    const remove = list.removeEventListener.bind(list);
    list.addEventListener = ((type: string, listener: never) => {
      if (type === 'change') colorListeners++;
      add(type, listener);
    }) as typeof list.addEventListener;
    list.removeEventListener = ((type: string, listener: never) => {
      if (type === 'change') colorListeners--;
      remove(type, listener);
    }) as typeof list.removeEventListener;
    return list;
  };
  const page: Page = {
    window,
    document: window.document as unknown as Document,
    watchedElements: () => new Set([...watched.values()].flatMap((set) => [...set])),
    observedSubtree: () => subtree,
    colorSchemeListeners: () => colorListeners,
    mutationsDelivered() {
      const marker = page.document.createElement('span');
      return new Promise<void>((resolve) => {
        const checkpoint = new BaseObserver(() => {
          checkpoint.disconnect();
          resolve();
        });
        checkpoint.observe(marker, { attributes: true });
        marker.setAttribute('data-checkpoint', '');
      });
    },
    pendingFrames: () => frames.size,
    runFrame() {
      const batch = [...frames.values()];
      frames.clear();
      for (const callback of batch) callback(0);
    },
  };
  pages.push(page);
  return page;
}

export function setColorScheme(page: Page, scheme: 'light' | 'dark') {
  page.window.happyDOM.settings.device.prefersColorScheme = scheme;
  // happy-dom re-evaluates media query lists on resize.
  page.window.dispatchEvent(new page.window.Event('resize'));
}

export function element(page: Page, parent: Element, attributes: Record<string, string> = {}) {
  const el = page.document.createElement('div');
  for (const [name, value] of Object.entries(attributes)) el.setAttribute(name, value);
  parent.append(el);
  return el;
}

/**
 * A mount stand-in. Its sample reads the publisher's edition from the nearest ancestor and the
 * owning window's color scheme, and every sample and commit lands in the shared log.
 */
export function mount(
  name: string,
  host: HTMLElement,
  log: string[],
  options: { mode?: DarkMode; onSample?: () => void; onCommit?: (sample: HostSample) => void } = {},
) {
  let mode = options.mode;
  const commits: HostSample[] = [];
  const client: HostClient = {
    mode: () => mode,
    sample() {
      options.onSample?.();
      const edition = host.closest<HTMLElement>('[data-edition]')?.dataset.edition ?? 'none';
      const view = host.ownerDocument.defaultView;
      const darkMode =
        mode === 'force' ||
        (mode === 'auto' && !!view?.matchMedia('(prefers-color-scheme: dark)').matches);
      log.push(`sample ${name} ${edition}`);
      return {
        hostTheme: { '--oc-title-size': edition === 'evening' ? 26 : 20 },
        darkMode,
        issues: [],
      };
    },
    commit(sample) {
      log.push(
        `commit ${name} ${sample.hostTheme['--oc-title-size']}${sample.darkMode ? ' dark' : ''}`,
      );
      commits.push(sample);
      options.onCommit?.(sample);
    },
  };
  const subscription = subscribeHostTheme(host, client);
  subscriptions.push(subscription);
  return {
    subscription,
    commits,
    setMode(next: DarkMode | undefined) {
      mode = next;
    },
  };
}
