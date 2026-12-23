/**
 * Work that arrives while a reader drags a note (a resize, a restyle, a publisher change, a
 * highlight) waits, and every way a drag can end leaves the chart as if there had been no drag.
 */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMouseEvent } from '../__test-fixtures__/dom';
import { createFakeObserver, stubPageLayout } from '../__test-fixtures__/visibility';
import { setObserverFactory } from '../visibility';
import {
  createHost,
  destroyCharts,
  find,
  invalidSpec,
  type Mounted,
  mountNote,
  noteSpec,
  view,
} from './deferred-chart-renders.test-support';

afterEach(() => {
  destroyCharts();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const brown = { theme: { chrome: { title: { color: '#724216' } } }, darkMode: 'force' as const };
const secondSpec: ChartSpec = { ...noteSpec, chrome: { title: 'Second edition' } };
const pressEscape = () =>
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
const publish = (m: Mounted, size: string) => {
  m.host.style.setProperty('--oc-title-size', size);
  m.chart.refreshTheme();
};

interface Work {
  work: string;
  queue(m: Mounted): void;
  /** Work that restyles redraws into the same SVG, so keyboard focus stays on it. */
  restyles: boolean;
}
const resize: Work = { work: 'a resize', queue: (m) => m.resize(640, 480), restyles: false };
const restyle: Work = {
  work: 'a theme change',
  queue: (m) => m.chart.setTheme(brown),
  restyles: true,
};
const refresh: Work = { work: 'a refresh', queue: (m) => publish(m, '26px'), restyles: true };
const highlight: Work = {
  work: 'a highlight',
  queue: (m) => m.chart.setHighlight(['US']),
  restyles: false,
};
const inOrder = (work: string, ...items: Work[]): Work => ({
  work,
  queue: (m) => {
    for (const item of items) item.queue(m);
  },
  restyles: items.some((item) => item.restyles),
});
const works = [
  resize,
  restyle,
  refresh,
  highlight,
  inOrder('a resize and a highlight', resize, highlight),
  inOrder('everything at once', resize, restyle, refresh, highlight),
];

interface Ending {
  ending: string;
  end(m: Mounted): void;
  /** `restyle` means the SVG survives only when the queued work restyles. */
  keepsSvg: boolean | 'restyle';
  edits: number;
}
const endings: Ending[] = [
  { ending: 'a release', end: (m) => m.release(), keepsSvg: 'restyle', edits: 1 },
  { ending: 'Escape', end: pressEscape, keepsSvg: 'restyle', edits: 0 },
  {
    ending: 'a pointer cancel',
    end: () => document.dispatchEvent(new Event('pointercancel')),
    keepsSvg: 'restyle',
    edits: 0,
  },
  {
    ending: 'an interaction switch',
    end: (m) => m.chart.setInteraction('select'),
    keepsSvg: true,
    edits: 0,
  },
  {
    ending: 'an entrance replay',
    end: (m) => m.chart.replayEntrance(),
    keepsSvg: false,
    edits: 0,
  },
  { ending: 'an update', end: (m) => m.chart.update(secondSpec), keepsSvg: true, edits: 0 },
  { ending: 'a width change', end: (m) => m.resize(500, 460), keepsSvg: true, edits: 0 },
  {
    ending: 'a refused update and a release',
    end: (m) => {
      expect(() => m.chart.update(invalidSpec, { appearance: { darkMode: 'off' } })).toThrow(
        '/mark: Spec error: "pont" is not a valid mark type',
      );
      m.release();
    },
    keepsSvg: 'restyle',
    edits: 1,
  },
];
const cases = works.flatMap((work) => endings.map((ending) => ({ ...work, ...ending })));
/** Replay needs an entrance. Edit mode plays none on mount, and updates snap. */
const entering: ChartSpec = { ...noteSpec, animation: { enter: true, update: false } };

describe('work queued during a note drag', () => {
  it.each(cases)('applies $work when $ending ends the drag', (row) => {
    const { queue, end, edits } = row;
    const keepsSvg = row.keepsSvg === 'restyle' ? row.restyles : row.keepsSvg;
    const control = mountNote({ spec: entering });
    queue(control);
    end(control);

    const m = mountNote({ spec: entering });
    m.chart.select({ type: 'annotation', index: 0 });
    find(m.host, '[data-mark-id]').dispatchEvent(new MouseEvent('mouseenter'));
    const tooltip = () => m.host.querySelector<HTMLElement>('.oc-tooltip')?.style.display;
    expect(tooltip()).toBe('block');
    const svg = find(m.host, 'svg');
    const before = svg.outerHTML;
    m.drag();
    const dragging = svg.outerHTML;
    const layout = m.chart.layout;
    queue(m);
    // Nothing moves under the pointer.
    expect(svg.outerHTML).toBe(dragging);
    expect(m.chart.layout).toBe(layout);
    expect(m.renders()).toBe(1);

    end(m);
    expect(view(m)).toEqual(view(control));
    expect(find(m.host, 'svg').outerHTML).not.toBe(before);
    expect(m.renders()).toBe(2);
    expect(m.edits).toHaveLength(edits);
    expect(find(m.host, 'svg') === svg).toBe(keepsSvg);
    expect(document.activeElement === svg).toBe(keepsSvg);
    expect(m.chart.getSelectedElement()).toMatchObject({ type: 'annotation', index: 0 });
    expect(find(m.host, '.oc-annotation-text').getAttribute('data-selected')).toBe('true');
    expect(tooltip()).not.toBe('block');

    // The old gesture is over, and the chart resizes and updates like any other.
    m.release();
    expect(m.renders()).toBe(2);
    expect(m.edits).toHaveLength(edits);
    for (const chart of [control, m]) {
      chart.resize(560, 440);
      chart.chart.update(secondSpec);
    }
    expect(m.chart.layout.dimensions).toMatchObject({ width: 560, height: 440 });
    expect(view(m)).toEqual(view(control));
  });

  it.each([
    { ...resize, shows: { viewBox: '0 0 640 480' } },
    { ...restyle, shows: { title: ['GDP Growth', '30px', '#724216'], dark: true } },
    { ...refresh, shows: { title: ['GDP Growth', '26px', '#09090b'] } },
    { ...highlight, shows: { fills: ['#0066a7', '#0066a7', '#d4d4d8', '#d4d4d8'] } },
  ])('draws and exports $work on release', ({ queue, shows }) => {
    const m = mountNote();
    const read = () => {
      const { live, exported, dark } = view(m);
      expect(exported).toEqual(live);
      const { viewBox, title, marks } = live;
      return { viewBox, title, fills: marks.map((mark) => mark[3]), dark };
    };
    const start = {
      viewBox: '0 0 640 420',
      title: ['GDP Growth', '30px', '#09090b'],
      fills: ['#0066a7', '#0066a7', '#9b6d1d', '#9b6d1d'],
      dark: false,
    };
    expect(read()).toEqual(start);
    m.drag();
    queue(m);
    m.release();
    expect(read()).toMatchObject(shows);
    if (queue !== restyle.queue) expect(read()).toEqual({ ...start, ...shows });
  });

  // The release never arrives when it lands on a context menu, for example.
  it.each([
    restyle,
    highlight,
  ])('ends a drag that lost its release at the next press, with $work queued', ({ queue }) => {
    const control = mountNote();
    queue(control);
    const m = mountNote();
    m.drag();
    queue(m);
    m.drag();
    expect(view(m)).toEqual(view(control));
    m.chart.update(secondSpec);
    expect(view(m).live.title[0]).toBe('Second edition');
    m.release();
    expect(m.edits).toEqual([]);
    m.drag();
    m.release();
    expect(m.edits).toHaveLength(1);
  });

  it('fits the host when its height changes and returns before the release', () => {
    const m = mountNote();
    m.drag();
    m.resize(640, 480);
    m.resize(640, 420);
    m.release();
    expect(m.chart.layout.dimensions).toMatchObject({ width: 640, height: 420 });
    expect(find(m.host, 'svg').getAttribute('viewBox')).toBe('0 0 640 420');
  });

  it('cancels a drag that lost its release when another note is pressed', () => {
    const second = { ...noteSpec.annotations![0], id: 'low', x: '2021-01-01', text: 'Low' };
    const m = mountNote({
      spec: { ...noteSpec, annotations: [...noteSpec.annotations!, second] } as ChartSpec,
    });
    m.drag();
    const other = m.host.querySelectorAll('.oc-annotation-text')[1];
    other.dispatchEvent(createMouseEvent('mousedown', 200, 200));
    document.dispatchEvent(createMouseEvent('mousemove', 220, 210));
    document.dispatchEvent(createMouseEvent('mouseup', 220, 210));
    expect(m.edits).toHaveLength(1);
    expect(JSON.stringify(m.edits[0])).toContain('"low"');
    expect(JSON.stringify(m.edits[0])).not.toContain('"peak"');
  });

  it('replaces the SVG for a resize that follows a restyled drag', () => {
    const m = mountNote();
    m.drag();
    m.chart.setTheme(brown);
    m.release();
    const svg = find(m.host, 'svg');
    m.drag();
    m.resize(640, 480);
    m.release();
    expect(m.chart.layout.dimensions.height).toBe(480);
    expect(find(m.host, 'svg')).not.toBe(svg);
  });

  it.each([
    ['fits a host that stops sizing itself to the chart during the drag', false],
    ['keeps its own height when the host takes a height and drops it during the drag', true],
  ])('%s', (_name, returns) => {
    vi.useFakeTimers();
    let observed = () => {};
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          observed = callback;
        }
        observe() {}
        disconnect() {}
      },
    );
    const container = createHost();
    // No height of its own until the chart gives it one.
    container.setSize(640, 0);
    const m = mountNote({ container, options: { autoResize: true } });
    const autoHeight = m.chart.layout.dimensions.height;
    container.setSize(640, autoHeight);
    m.drag();
    container.setSize(640, 700);
    observed();
    vi.advanceTimersByTime(16);
    expect(m.chart.layout.dimensions.height).toBe(autoHeight);
    if (returns) {
      container.setSize(640, autoHeight);
      observed();
      vi.advanceTimersByTime(16);
    }
    m.release();
    expect(m.chart.layout.dimensions.height).toBe(returns ? autoHeight : 700);
  });

  it.each(works)('draws nothing when the chart is destroyed with $work queued', ({ queue }) => {
    const onLayoutChange = vi.fn();
    const m = mountNote({ options: { onLayoutChange } });
    m.drag();
    queue(m);
    m.chart.destroy();
    const markup = m.host.outerHTML;
    expect(m.host.innerHTML).toBe('');
    m.release();
    pressEscape();
    document.dispatchEvent(new Event('pointercancel'));
    m.resize(500, 460);
    m.chart.setTheme({ darkMode: 'force' });
    m.chart.setHighlight(['UK']);
    m.chart.replayEntrance();
    expect(m.host.outerHTML).toBe(markup);
    expect(m.edits).toEqual([]);
    expect(onLayoutChange).not.toHaveBeenCalled();
  });

  it('leaves a chart recreated in the same host alone when the old drag ends', () => {
    const container = createHost();
    const first = mountNote({ container });
    first.drag();
    first.chart.setTheme(brown);
    first.chart.setHighlight(['US']);
    first.chart.destroy();
    const next = mountNote({ container, spec: secondSpec });
    const markup = next.host.innerHTML;
    next.release();
    expect(next.host.innerHTML).toBe(markup);
    expect(next.host.classList.contains('oc-dark')).toBe(false);
    expect([first.edits, next.edits]).toEqual([[], []]);
  });
});

describe('newer work replaces older work in the queue', () => {
  const dragWith = (queue: (m: Mounted) => void) => {
    const m = mountNote();
    m.drag();
    queue(m);
    m.release();
    expect(m.renders()).toBe(2);
    return m;
  };

  it('keeps the last of two themes and the options a refresh found', () => {
    const m = dragWith(({ chart, host }) => {
      chart.setTheme({ theme: { chrome: { title: { color: '#163848' } } }, darkMode: 'force' });
      chart.setTheme({ theme: { chrome: { title: { color: '#724216' } } } });
      host.style.setProperty('--oc-title-size', '26px');
      chart.refreshTheme();
    });
    expect(view(m).live.title).toEqual(['GDP Growth', '26px', '#724216']);
    expect(view(m).dark).toBe(false);
  });

  it('ends at the same chart whatever order the work arrived in', () => {
    const [forward, backward] = [
      [resize, restyle, refresh, highlight],
      [highlight, refresh, restyle, resize],
    ].map((order) => view(dragWith(inOrder('', ...order).queue)));
    expect(backward).toEqual(forward);
  });

  it('returns to the starting look when a theme and a highlight are both cleared', () => {
    const start = view(mountNote());
    const m = dragWith(({ chart }) => {
      chart.setTheme(brown);
      chart.setHighlight(['US']);
      chart.setHighlight(null);
      chart.setTheme({});
    });
    expect(view(m)).toEqual(start);
  });

  it('draws the publisher values it sampled, and a later change on the next refresh', () => {
    const m = mountNote();
    m.drag();
    publish(m, '26px');
    m.host.style.setProperty('--oc-title-size', '22px');
    m.release();
    expect(view(m).live.title[1]).toBe('26px');
    m.chart.refreshTheme();
    expect(view(m).live.title[1]).toBe('22px');
  });

  it('lets the appearance of an update replace the queued theme', () => {
    const m = mountNote();
    m.drag();
    m.chart.setTheme(brown);
    m.chart.update(noteSpec, {
      appearance: { theme: { chrome: { title: { color: '#163848' } } } },
    });
    m.release();
    expect(view(m).live.title).toEqual(['GDP Growth', '30px', '#163848']);
    expect(view(m).dark).toBe(false);
  });
});

describe('a host that acts inside onEdit', () => {
  it.each([
    ['updates', (m: Mounted) => m.chart.update(secondSpec)],
    [
      'updates, then restyles and highlights',
      (m: Mounted) => {
        m.chart.update(secondSpec);
        m.chart.setTheme(brown);
        m.chart.setHighlight(['UK']);
      },
    ],
    ['switches to select', (m: Mounted) => m.chart.setInteraction('select')],
  ])('%s once, together with the queued theme', (_name, act) => {
    const control = mountNote();
    publish(control, '26px');
    act(control);
    const m: Mounted = mountNote({ onEdit: () => act(m) });
    m.drag();
    publish(m, '26px');
    m.release();
    expect(view(m)).toEqual(view(control));
    expect(m.renders()).toBe(2);
    expect(m.edits).toHaveLength(1);
  });

  it('draws nothing after it destroys the chart', () => {
    const m = mountNote({ onEdit: (chart) => chart.destroy() });
    m.drag();
    m.chart.setTheme(brown);
    m.resize(640, 480);
    m.release();
    expect(m.edits).toHaveLength(1);
    expect(m.host.innerHTML).toBe('');
    expect(m.host.classList.contains('oc-dark')).toBe(false);
  });
});

describe('a drag beside the entrance and late fonts', () => {
  let observer: ReturnType<typeof createFakeObserver>;
  beforeEach(() => {
    vi.useFakeTimers();
    observer = createFakeObserver();
    setObserverFactory(observer.factory);
    stubPageLayout();
  });
  afterEach(() => {
    // Destroy under the fake clock and observer the charts were created with.
    destroyCharts();
    setObserverFactory(null);
  });
  const playState = (m: Mounted) => find(m.host, 'svg').style.getPropertyValue('--oc-play-state');

  it('shows the chart at rest when queued work lands on an entrance still waiting to be seen', () => {
    const control = mountNote({ spec: entering });
    publish(control, '26px');
    const m = mountNote({ spec: entering });
    m.chart.replayEntrance();
    expect(playState(m)).toBe('paused');
    m.drag();
    publish(m, '26px');
    m.release();
    expect(playState(m)).toBe('');
    expect(find(m.host, 'svg').classList.contains('oc-animate')).toBe(false);
    expect(view(m)).toEqual(view(control));
  });

  it('applies a resize held first by a playing entrance and then by the drag', () => {
    const m = mountNote({ spec: entering });
    m.chart.replayEntrance();
    observer.fire(m.host, 1, 400);
    m.resize(640, 480);
    m.drag();
    vi.advanceTimersByTime(10_000);
    expect(m.chart.layout.dimensions.height).toBe(420);
    m.release();
    expect(m.chart.layout.dimensions.height).toBe(480);
    expect(m.edits).toHaveLength(1);
  });

  it('opens no entrance window under reduced motion, so a replay ends the drag at rest', () => {
    vi.stubGlobal('matchMedia', () => Object.assign(new EventTarget(), { matches: true }));
    const m = mountNote({ spec: entering });
    m.drag();
    m.chart.setTheme(brown);
    m.chart.replayEntrance();
    expect(m.chart.hasEntered()).toBe(true);
    m.resize(640, 480);
    expect(view(m).live).toMatchObject({
      viewBox: '0 0 640 480',
      title: ['GDP Growth', '30px', '#724216'],
    });
  });
});

it('reports fonts ready only once the drag lets the chart lay out with them', async () => {
  const descriptor = Object.getOwnPropertyDescriptor(document, 'fonts');
  let loaded = () => {};
  const ready = new Promise<void>((done) => {
    loaded = done;
  });
  const fonts = { ready, check: () => false };
  Object.defineProperty(document, 'fonts', { configurable: true, value: fonts });
  try {
    const m = mountNote();
    expect(m.host.dataset.ocFontsState).toBe('pending');
    m.drag();
    loaded();
    await ready;
    await Promise.resolve();
    expect([m.host.dataset.ocFontsState, m.renders()]).toEqual(['pending', 1]);
    m.release();
    expect([m.host.dataset.ocFontsState, m.renders()]).toEqual(['ready', 2]);
  } finally {
    if (descriptor) Object.defineProperty(document, 'fonts', descriptor);
    else Reflect.deleteProperty(document, 'fonts');
  }
});
