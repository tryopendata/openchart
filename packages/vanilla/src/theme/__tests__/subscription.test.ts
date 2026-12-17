/**
 * subscribeHostTheme through its public contract: real happy-dom windows and documents, real
 * MutationObserver and matchMedia, with only the animation frame clock held by the test.
 */
import type { DarkMode } from '@opendata-ai/openchart-core';
import { Window } from 'happy-dom';
import { afterEach, describe, expect, it } from 'vitest';
import { readAppearance, watchAppearance } from '../appearance';
import type { HostClient, HostSample, HostSubscription } from '../contract';
import { subscribeHostTheme } from '../subscription';

interface Page {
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
}

const pages: Page[] = [];
const subscriptions: HostSubscription[] = [];

afterEach(async () => {
  for (const subscription of subscriptions.splice(0)) subscription.dispose();
  for (const page of pages.splice(0)) await page.window.happyDOM.close();
});

function openPage(): Page {
  const window = new Window();
  const frames = new Map<number, FrameRequestCallback>();
  let nextFrame = 1;
  window.requestAnimationFrame = (callback: FrameRequestCallback) => {
    frames.set(nextFrame, callback);
    return nextFrame++;
  };
  window.cancelAnimationFrame = (id: number) => {
    frames.delete(id);
  };
  // Watch the page's own observer and media query APIs, which the subscription must release.
  const watched = new Map<MutationObserver, Set<Node>>();
  let subtree = false;
  const BaseObserver = window.MutationObserver;
  window.MutationObserver = class extends BaseObserver {
    observe(target: Node, options?: MutationObserverInit) {
      if (options?.subtree) subtree = true;
      const set = watched.get(this as unknown as MutationObserver) ?? new Set<Node>();
      set.add(target);
      watched.set(this as unknown as MutationObserver, set);
      super.observe(target as never, options);
    }
    disconnect() {
      watched.delete(this as unknown as MutationObserver);
      super.disconnect();
    }
  } as typeof BaseObserver;
  let colorListeners = 0;
  const baseMatchMedia = window.matchMedia.bind(window);
  window.matchMedia = (query: string) => {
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

function setColorScheme(page: Page, scheme: 'light' | 'dark') {
  page.window.happyDOM.settings.device.prefersColorScheme = scheme;
  // happy-dom re-evaluates media query lists on resize.
  page.window.dispatchEvent(new page.window.Event('resize'));
}

/** Records delivered by a MutationObserver arrive in a microtask after the write. */
async function deliverMutations() {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

function element(page: Page, parent: Element, attributes: Record<string, string> = {}) {
  const el = page.document.createElement('div');
  for (const [name, value] of Object.entries(attributes)) el.setAttribute(name, value);
  parent.append(el);
  return el;
}

/**
 * A mount stand-in. Its sample reads the publisher's edition from the nearest ancestor and the
 * owning window's color scheme, and every sample and commit lands in the shared log.
 */
function mount(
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

describe('publisher attribute changes', () => {
  it('delivers an ancestor change to each mount below it on the next frame, sampling all before committing any', async () => {
    const page = openPage();
    const section = element(page, page.document.body, { class: 'publisher' });
    const elsewhere = element(page, page.document.body);
    const log: string[] = [];
    mount('chart', element(page, section), log);
    mount('table', element(page, element(page, section)), log);
    mount('other', element(page, elsewhere), log);
    expect(page.pendingFrames()).toBe(0);

    section.dataset.edition = 'evening';
    section.classList.add('late');
    section.style.setProperty('--oc-text', '#581525');
    await deliverMutations();
    expect(log).toEqual([]);
    expect(page.pendingFrames()).toBe(1);

    page.runFrame();
    expect(log).toEqual([
      'sample chart evening',
      'sample table evening',
      'commit chart 26',
      'commit table 26',
    ]);
    expect(page.pendingFrames()).toBe(0);
  });

  it('keeps the measurement family of a layer on an observed publisher refresh', async () => {
    const page = openPage();
    const host = element(page, page.document.body);
    const source = {
      theme: undefined,
      layer: [{ theme: { fonts: { family: 'Georgia, serif' } } }],
    };
    let current = readAppearance(host, source, {}, undefined, (value) => value.layer[0].theme);
    subscriptions.push(
      watchAppearance(
        host,
        () => current,
        (next) => {
          current = next;
        },
      ),
    );

    host.style.setProperty('--oc-title-size', '32px');
    await deliverMutations();
    page.runFrame();

    expect([current.hostTheme['--oc-title-size'], current.family]).toEqual([32, 'Georgia, serif']);
  });

  it('signals a change made on the host element itself', async () => {
    const page = openPage();
    const host = element(page, page.document.body);
    const log: string[] = [];
    mount('chart', host, log);

    host.dataset.edition = 'evening';
    await deliverMutations();
    page.runFrame();

    expect(log).toEqual(['sample chart evening', 'commit chart 26']);
  });

  it('ignores library bookkeeping, unrelated attributes and rendered descendants', async () => {
    const page = openPage();
    const section = element(page, page.document.body, {
      class: 'publisher oc-root',
      style: '--oc-text: #163848',
    });
    const host = element(page, section);
    const rendered = element(page, host, { class: 'oc-chart' });
    mount('chart', host, []);

    section.classList.add('oc-root');
    section.className = 'oc-root   publisher';
    section.setAttribute('style', '--oc-text:#163848; --_oc-text: #fff');
    section.style.setProperty('--_oc-title-size', '30px');
    host.dataset.ocRenderGen = '4';
    host.setAttribute('aria-label', 'Rail passengers');
    rendered.dataset.edition = 'evening';
    rendered.style.setProperty('--oc-text', '#000');
    await deliverMutations();

    expect(page.pendingFrames()).toBe(0);

    // The same element, with a public declaration this time.
    section.style.setProperty('--oc-text', '#581525');
    await deliverMutations();
    expect(page.pendingFrames()).toBe(1);
  });

  it('treats a removed or malformed style attribute as a change only when public declarations differ', async () => {
    const page = openPage();
    const section = element(page, page.document.body, { style: '--_oc-text: #fff' });
    const log: string[] = [];
    mount('chart', element(page, section), log);

    section.removeAttribute('style');
    section.setAttribute('style', ';;: ;--_oc-bg');
    await deliverMutations();
    expect(page.pendingFrames()).toBe(0);

    section.setAttribute('style', ';;--oc-title-size: 26px;;');
    await deliverMutations();
    page.runFrame();
    expect(log).toEqual(['sample chart none', 'commit chart 20']);
  });

  it('samples each mount once for a burst of changes in one frame', async () => {
    const page = openPage();
    const section = element(page, page.document.body);
    const log: string[] = [];
    mount('chart', element(page, section), log);

    section.dataset.edition = 'morning';
    await deliverMutations();
    section.dataset.edition = 'noon';
    page.document.body.classList.add('wide');
    section.dataset.edition = 'evening';
    await deliverMutations();
    expect(page.pendingFrames()).toBe(1);

    page.runFrame();
    expect(log).toEqual(['sample chart evening', 'commit chart 26']);
  });
});

describe('stale deliveries', () => {
  it('drops a queued delivery when the mount commits synchronously and rebinds', async () => {
    const page = openPage();
    const section = element(page, page.document.body);
    const log: string[] = [];
    const chart = mount('chart', element(page, section), log);

    section.dataset.edition = 'evening';
    await deliverMutations();
    expect(page.pendingFrames()).toBe(1);
    chart.subscription.rebind();

    expect(page.pendingFrames()).toBe(0);
    page.runFrame();
    expect(log).toEqual([]);
  });

  it("skips a sample read before another view's commit rebinds it", async () => {
    const page = openPage();
    const section = element(page, page.document.body);
    const log: string[] = [];
    let table: ReturnType<typeof mount> | undefined;
    // The chart's commit synchronously updates the table, as a framework re-render would.
    mount('chart', element(page, section), log, {
      onCommit: () => table?.subscription.rebind(),
    });
    table = mount('table', element(page, section), log);

    section.dataset.edition = 'evening';
    await deliverMutations();
    page.runFrame();

    expect(log).toEqual(['sample chart evening', 'sample table evening', 'commit chart 26']);
  });

  it("skips a mount disposed by an earlier view's commit", async () => {
    const page = openPage();
    const section = element(page, page.document.body);
    const log: string[] = [];
    let table: ReturnType<typeof mount> | undefined;
    mount('chart', element(page, section), log, {
      onCommit: () => table?.subscription.dispose(),
    });
    table = mount('table', element(page, section), log);

    section.dataset.edition = 'evening';
    await deliverMutations();
    page.runFrame();

    expect(log).toEqual(['sample chart evening', 'sample table evening', 'commit chart 26']);
  });

  it('never samples a mount disposed while an earlier view was being read', async () => {
    const page = openPage();
    const section = element(page, page.document.body);
    const log: string[] = [];
    let table: ReturnType<typeof mount> | undefined;
    mount('chart', element(page, section), log, {
      onSample: () => table?.subscription.dispose(),
    });
    table = mount('table', element(page, section), log);

    section.dataset.edition = 'evening';
    await deliverMutations();
    page.runFrame();

    expect(log).toEqual(['sample chart evening', 'commit chart 26']);
  });

  it("does not signal a mount with its own commit's writes, but does signal a mount nested inside it", async () => {
    const page = openPage();
    const section = element(page, page.document.body);
    const chartHost = element(page, section);
    const log: string[] = [];
    mount('chart', chartHost, log, {
      onCommit: (sample) =>
        chartHost.style.setProperty('--oc-title-size', `${sample.hostTheme['--oc-title-size']}px`),
    });
    mount('nested', element(page, chartHost), log);

    section.dataset.edition = 'evening';
    await deliverMutations();
    page.runFrame();
    await deliverMutations();
    page.runFrame();
    await deliverMutations();

    expect(log).toEqual([
      'sample chart evening',
      'sample nested evening',
      'commit chart 26',
      'commit nested 26',
      'sample nested evening',
      'commit nested 26',
    ]);
    expect(page.pendingFrames()).toBe(0);
  });

  it('does not signal a mount with the writes of its own synchronous update before rebind', async () => {
    const page = openPage();
    const host = element(page, page.document.body);
    const log: string[] = [];
    const chart = mount('chart', host, log);

    host.style.setProperty('--oc-title-size', '32px');
    host.classList.toggle('oc-dark', true);
    chart.subscription.rebind();
    await deliverMutations();

    expect(page.pendingFrames()).toBe(0);
  });
});

describe('failures', () => {
  it('serves every other mount and rethrows the original error when one sample fails', async () => {
    const page = openPage();
    const section = element(page, page.document.body);
    const log: string[] = [];
    const fault = new Error('publisher read failed');
    let failing = true;
    mount('chart', element(page, section), log, {
      onSample: () => {
        if (failing) throw fault;
      },
    });
    mount('table', element(page, section), log);

    section.dataset.edition = 'evening';
    await deliverMutations();
    expect(() => page.runFrame()).toThrow(fault);
    expect(log).toEqual(['sample table evening', 'commit table 26']);

    failing = false;
    section.dataset.edition = 'morning';
    await deliverMutations();
    page.runFrame();
    expect(log.slice(2)).toEqual([
      'sample chart morning',
      'sample table morning',
      'commit chart 20',
      'commit table 20',
    ]);
  });

  it('commits to later mounts after a commit fails and keeps the failing mount subscribed', async () => {
    const page = openPage();
    const section = element(page, page.document.body);
    const log: string[] = [];
    const fault = new TypeError('layout rejected');
    let failing = true;
    mount('chart', element(page, section), log, {
      onCommit: () => {
        if (failing) throw fault;
      },
    });
    mount('table', element(page, section), log);

    section.dataset.edition = 'evening';
    await deliverMutations();
    let thrown: unknown;
    try {
      page.runFrame();
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBe(fault);
    expect(log).toEqual([
      'sample chart evening',
      'sample table evening',
      'commit chart 26',
      'commit table 26',
    ]);

    failing = false;
    section.dataset.edition = 'morning';
    await deliverMutations();
    page.runFrame();
    expect(log.slice(4, 6)).toEqual(['sample chart morning', 'sample table morning']);
  });

  it('reports several failures in one frame together with each original error', async () => {
    const page = openPage();
    const section = element(page, page.document.body);
    const readFault = new Error('read failed');
    const commitFault = new Error('commit failed');
    mount('chart', element(page, section), [], {
      onSample: () => {
        throw readFault;
      },
    });
    mount('table', element(page, section), [], {
      onCommit: () => {
        throw commitFault;
      },
    });

    section.dataset.edition = 'evening';
    await deliverMutations();
    let thrown: unknown;
    try {
      page.runFrame();
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(AggregateError);
    expect((thrown as AggregateError).errors).toEqual([readFault, commitFault]);
    expect((thrown as AggregateError).message).toBe(
      '2 OpenChart host theme refreshes failed in one frame; each original error is in .errors.',
    );
  });

  it('propagates a failing mode read from subscribe without registering the mount', async () => {
    const page = openPage();
    const section = element(page, page.document.body);
    const fault = new Error('mode unavailable');
    let commits = 0;
    const client: HostClient = {
      mode: () => {
        throw fault;
      },
      sample: () => ({ hostTheme: {}, darkMode: false, issues: [] }),
      commit: () => {
        commits++;
      },
    };

    expect(() => subscribeHostTheme(element(page, section), client)).toThrow(fault);
    section.dataset.edition = 'evening';
    await deliverMutations();

    expect(page.pendingFrames()).toBe(0);
    expect(commits).toBe(0);
  });

  it('keeps the previous binding when mode fails during rebind', () => {
    const page = openPage();
    const fault = new Error('mode unavailable');
    const log: string[] = [];
    let failing = false;
    const chart = subscribeHostTheme(element(page, page.document.body), {
      mode: () => {
        if (failing) throw fault;
        return 'auto';
      },
      sample: () => ({ hostTheme: {}, darkMode: true, issues: [] }),
      commit: () => log.push('commit chart'),
    });
    subscriptions.push(chart);

    failing = true;
    expect(() => chart.rebind()).toThrow(fault);
    failing = false;
    setColorScheme(page, 'dark');
    page.runFrame();

    expect(log).toEqual(['commit chart']);
  });
});

describe('OS color scheme', () => {
  it('resamples only automatic mounts, in one frame, when the OS scheme flips', () => {
    const page = openPage();
    const log: string[] = [];
    mount('auto-a', element(page, page.document.body), log, { mode: 'auto' });
    mount('auto-b', element(page, page.document.body), log, { mode: 'auto' });
    mount('forced', element(page, page.document.body), log, { mode: 'force' });
    mount('light', element(page, page.document.body), log, { mode: 'off' });

    expect(page.colorSchemeListeners()).toBe(1);
    setColorScheme(page, 'dark');
    expect(page.pendingFrames()).toBe(1);
    page.runFrame();

    expect(log).toEqual([
      'sample auto-a none',
      'sample auto-b none',
      'commit auto-a 20 dark',
      'commit auto-b 20 dark',
    ]);
  });

  it('keeps listening while any automatic mount remains', () => {
    const page = openPage();
    const log: string[] = [];
    const first = mount('first', element(page, page.document.body), log, { mode: 'auto' });
    mount('second', element(page, page.document.body), log, { mode: 'auto' });

    first.subscription.dispose();
    setColorScheme(page, 'dark');
    page.runFrame();

    expect(log).toEqual(['sample second none', 'commit second 20 dark']);
  });

  it('starts and stops following the OS as the accepted mode changes through rebind', () => {
    const page = openPage();
    const log: string[] = [];
    const chart = mount('chart', element(page, page.document.body), log, { mode: 'off' });

    setColorScheme(page, 'dark');
    setColorScheme(page, 'light');
    expect(page.pendingFrames()).toBe(0);
    expect(page.colorSchemeListeners()).toBe(0);

    chart.setMode('auto');
    chart.subscription.rebind();
    expect(page.colorSchemeListeners()).toBe(1);
    setColorScheme(page, 'dark');
    page.runFrame();
    expect(log).toEqual(['sample chart none', 'commit chart 20 dark']);

    chart.setMode('force');
    chart.subscription.rebind();
    expect(page.colorSchemeListeners()).toBe(0);
    setColorScheme(page, 'light');
    expect(page.pendingFrames()).toBe(0);
  });

  it('treats an unknown mode value as not automatic', () => {
    const page = openPage();
    const log: string[] = [];
    mount('chart', element(page, page.document.body), log, {
      mode: 'sometimes' as unknown as DarkMode,
    });

    setColorScheme(page, 'dark');

    expect(page.pendingFrames()).toBe(0);
  });
});

describe('reparenting and documents', () => {
  it('follows the new ancestors after a reparent and rebind', async () => {
    const page = openPage();
    const before = element(page, page.document.body);
    const after = element(page, page.document.body);
    const host = element(page, before);
    const log: string[] = [];
    const chart = mount('chart', host, log);

    after.append(host);
    chart.subscription.rebind();
    before.dataset.edition = 'morning';
    await deliverMutations();
    expect(page.pendingFrames()).toBe(0);
    expect(page.watchedElements().has(before)).toBe(false);

    after.dataset.edition = 'evening';
    await deliverMutations();
    page.runFrame();
    expect(log).toEqual(['sample chart evening', 'commit chart 26']);
  });

  it('retargets on the next queued sample when the mount has not rebound since moving', async () => {
    const page = openPage();
    const before = element(page, page.document.body);
    const after = element(page, page.document.body);
    const host = element(page, before);
    const log: string[] = [];
    mount('chart', host, log);

    after.append(host);
    page.document.body.dataset.edition = 'morning';
    await deliverMutations();
    page.runFrame();
    before.dataset.edition = 'noon';
    await deliverMutations();
    expect(page.pendingFrames()).toBe(0);
    expect(page.watchedElements().has(before)).toBe(false);

    after.dataset.edition = 'evening';
    await deliverMutations();
    page.runFrame();
    expect(log).toEqual([
      'sample chart morning',
      'commit chart 20',
      'sample chart evening',
      'commit chart 26',
    ]);
  });

  it('moves to the new document on rebind after the host is adopted into another window', async () => {
    const first = openPage();
    const second = openPage();
    const host = element(first, first.document.body);
    const log: string[] = [];
    const chart = mount('chart', host, log, { mode: 'auto' });

    const section = element(second, second.document.body);
    section.append(second.document.adoptNode(host));
    chart.subscription.rebind();

    first.document.body.dataset.edition = 'morning';
    setColorScheme(first, 'dark');
    await deliverMutations();
    expect(first.pendingFrames()).toBe(0);

    section.dataset.edition = 'evening';
    await deliverMutations();
    expect(second.pendingFrames()).toBe(1);
    setColorScheme(second, 'dark');
    second.runFrame();
    expect(log).toEqual(['sample chart evening', 'commit chart 26 dark']);
  });

  it('keeps each document to its own frames and mounts', async () => {
    const first = openPage();
    const second = openPage();
    const log: string[] = [];
    mount('first', element(first, first.document.body), log);
    mount('second', element(second, second.document.body), log);

    second.document.body.dataset.edition = 'evening';
    await deliverMutations();

    expect(first.pendingFrames()).toBe(0);
    second.runFrame();
    expect(log).toEqual(['sample second evening', 'commit second 26']);
  });

  it('returns an inert subscription for a document without a window', () => {
    const page = openPage();
    const detached = page.document.implementation.createHTMLDocument('');
    const host = detached.createElement('div');
    detached.body.append(host);
    const log: string[] = [];
    const chart = mount('chart', host, log, { mode: 'auto' });

    host.dataset.edition = 'evening';
    chart.subscription.rebind();
    chart.subscription.dispose();

    expect(log).toEqual([]);
  });
});

describe('teardown', () => {
  it('stops observing document font loads after the final subscriber leaves', async () => {
    const page = openPage();
    const active = new Set<EventListener>();
    Object.defineProperty(page.document, 'fonts', {
      value: {
        ready: Promise.resolve(),
        addEventListener(type: string, listener: EventListener) {
          if (type === 'loading') active.add(listener);
        },
        removeEventListener(type: string, listener: EventListener) {
          if (type === 'loading') active.delete(listener);
        },
      },
    });
    const log: string[] = [];
    const a = mount('chart', element(page, page.document.body), log);
    const b = mount('map', element(page, page.document.body), log);
    a.subscription.dispose();
    for (const listener of active) listener(new Event('loading'));
    await Promise.resolve();
    page.runFrame();
    expect(log).toEqual(['sample map none', 'commit map 20']);
    b.subscription.dispose();
    expect(active).toEqual(new Set());
  });

  it('cancels queued work when the last mount leaves and stops observing', async () => {
    const page = openPage();
    const section = element(page, page.document.body);
    const log: string[] = [];
    const chart = mount('chart', element(page, section), log, { mode: 'auto' });

    section.dataset.edition = 'evening';
    await deliverMutations();
    expect(page.pendingFrames()).toBe(1);
    chart.subscription.dispose();
    chart.subscription.dispose();

    expect(page.pendingFrames()).toBe(0);
    expect(page.watchedElements()).toEqual(new Set());
    expect(page.colorSchemeListeners()).toBe(0);
    section.dataset.edition = 'morning';
    setColorScheme(page, 'dark');
    await deliverMutations();
    expect(page.pendingFrames()).toBe(0);
    chart.subscription.rebind();
    expect(page.pendingFrames()).toBe(0);
    expect(log).toEqual([]);
  });

  it('keeps queued work for the mounts that remain', async () => {
    const page = openPage();
    const section = element(page, page.document.body);
    const log: string[] = [];
    const chart = mount('chart', element(page, section), log);
    mount('table', element(page, section), log);

    section.dataset.edition = 'evening';
    await deliverMutations();
    chart.subscription.dispose();
    page.runFrame();

    expect(log).toEqual(['sample table evening', 'commit table 26']);
  });

  it('keeps a change queued for one mount when another leaves in the same task', async () => {
    const page = openPage();
    const left = element(page, page.document.body);
    const right = element(page, page.document.body);
    const log: string[] = [];
    const chart = mount('chart', element(page, left), log);
    mount('table', element(page, right), log);

    right.dataset.edition = 'evening';
    chart.subscription.dispose();
    await deliverMutations();
    page.runFrame();

    expect(log).toEqual(['sample table evening', 'commit table 26']);
  });

  it('serves a new mount after the document registry was torn down', async () => {
    const page = openPage();
    const section = element(page, page.document.body);
    const log: string[] = [];
    mount('old', element(page, section), log).subscription.dispose();
    mount('new', element(page, section), log);

    section.dataset.edition = 'evening';
    await deliverMutations();
    page.runFrame();

    expect(log).toEqual(['sample new evening', 'commit new 26']);
  });

  it('watches only each host and its ancestors, and releases them as mounts leave', () => {
    const page = openPage();
    const { body, documentElement } = page.document;
    const section = element(page, body);
    const elsewhere = element(page, body);
    const chartHost = element(page, section);
    const tableHost = element(page, elsewhere);
    const chart = mount('chart', chartHost, []);
    const table = mount('table', tableHost, []);

    expect(page.watchedElements()).toEqual(
      new Set([chartHost, section, body, documentElement, tableHost, elsewhere]),
    );
    expect(page.observedSubtree()).toBe(false);

    chart.subscription.dispose();
    expect(page.watchedElements()).toEqual(new Set([tableHost, elsewhere, body, documentElement]));
    table.subscription.dispose();
    expect(page.watchedElements()).toEqual(new Set());
  });
});
