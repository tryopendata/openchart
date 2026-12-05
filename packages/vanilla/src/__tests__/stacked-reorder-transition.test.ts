import type { ChartSpec } from '@opendata-ai/openchart-core';
import { afterEach, expect, it, vi } from 'vitest';
import { createContainer } from '../__test-fixtures__/dom';
import { type ChartInstance, createChart } from '../mount';

const data = [
  { x: 1, y: 5, series: 'A' },
  { x: 2, y: 7, series: 'A' },
  { x: 1, y: 3, series: 'B' },
  { x: 2, y: 2, series: 'B' },
];
const spec: ChartSpec = {
  mark: { type: 'area', point: true },
  data,
  encoding: {
    x: { field: 'x', type: 'quantitative' },
    y: { field: 'y', type: 'quantitative', stack: 'zero' },
    color: { field: 'series', type: 'nominal' },
  },
  animation: { enter: false, update: { duration: 400, ease: 'smooth' } },
};

const mounts: { container: HTMLDivElement; chart: ChartInstance }[] = [];

function mount(spec: ChartSpec) {
  const container = createContainer(640, 400);
  const chart = createChart(container, spec, { autoResize: false });
  mounts.push({ container, chart });
  return { container, chart };
}

afterEach(() => {
  for (const { chart, container } of mounts.splice(0)) {
    chart.destroy();
    container.remove();
  }
  vi.unstubAllGlobals();
});

function bands(container: Element, ghost = false) {
  return Array.from(
    container.querySelectorAll<SVGElement>(`.oc-mark-area${ghost ? '.oc-ghost' : '[data-key]'}`),
    (mark) => ({
      series: mark.getAttribute('data-series'),
      path: mark.querySelector('path')?.getAttribute('d'),
      fill: mark.querySelector('path')?.getAttribute('fill'),
      opacity: Number(mark.style.opacity || 1),
    }),
  );
}

function overlays(container: Element, ghost = false) {
  const visibility = ghost ? '.oc-ghost' : ':not(.oc-ghost)';
  return Array.from(
    container.querySelectorAll<SVGElement>(
      `.oc-mark-line${visibility}, .oc-mark-point${visibility}`,
    ),
    (mark) => {
      const shape = mark.querySelector('path') ?? mark;
      return {
        geometry: ['d', 'cx', 'cy'].map((attr) => shape.getAttribute(attr)),
        paint: ['fill', 'stroke'].map((attr) => shape.getAttribute(attr)),
        opacity: Number(mark.style.opacity || 1),
      };
    },
  );
}

function controlFrames() {
  const queued = new Map<number, FrameRequestCallback>();
  let id = 0;
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    queued.set(++id, callback);
    return id;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => queued.delete(id));
  return (time: number) => {
    const pending = [...queued.values()];
    queued.clear();
    for (const callback of pending) callback(time);
  };
}

it.each([
  {
    name: 'story step toggling highlight',
    color: { field: 'series', type: 'nominal', highlight: 'B' },
  },
  {
    name: 'faceted story step toggling highlight',
    color: { field: 'series', type: 'nominal', highlight: 'B' },
    facet: { field: 'region', type: 'nominal', columns: 2 },
  },
  {
    name: 'change to the order channel',
    order: { field: 'series', sort: 'descending' },
  },
  {
    name: 'change to the order channel in a sparse stack',
    order: { field: 'series', sort: 'descending' },
    sparse: true,
  },
] as const)('crossfades two complete stacks during a $name', (scenario) => {
  const facet = 'facet' in scenario ? scenario.facet : undefined;
  const frame = controlFrames();

  const initial: ChartSpec = facet
    ? {
        ...spec,
        data: ['East', 'West'].flatMap((region) => data.map((row) => ({ ...row, region }))),
        encoding: { ...spec.encoding, facet },
      }
    : 'sparse' in scenario
      ? { ...spec, data: data.filter((row) => (row.series === 'A' ? row.x === 1 : row.x === 2)) }
      : spec;
  const patch = 'color' in scenario ? { color: scenario.color } : { order: scenario.order };
  const target = { ...initial, encoding: { ...initial.encoding, ...patch } } satisfies ChartSpec;
  const { container, chart } = mount(initial);
  const before = bands(container);
  const targetContainer = mount(target).container;
  const after = bands(targetContainer);
  const beforeOverlays = overlays(container);
  const afterOverlays = overlays(targetContainer);
  expect(afterOverlays).not.toEqual(beforeOverlays);
  expect(after.map(({ path }) => path)).not.toEqual(before.map(({ path }) => path));

  chart.update(target);
  expect(bands(container, true)).toEqual(before);
  expect(bands(container)).toEqual(after.map((band) => ({ ...band, opacity: 0 })));
  expect(overlays(container, true)).toEqual(beforeOverlays);
  expect(overlays(container)).toEqual(afterOverlays.map((mark) => ({ ...mark, opacity: 0 })));
  frame(0);
  frame(200);
  const midOpacity = bands(container)[0]?.opacity;
  expect(midOpacity).toBeGreaterThan(0);
  expect(midOpacity).toBeLessThan(1);
  expect(bands(container, true)).toEqual(
    before.map((band) => ({ ...band, opacity: 1 - midOpacity })),
  );
  expect(bands(container)).toEqual(after.map((band) => ({ ...band, opacity: midOpacity })));
  expect(overlays(container, true)).toEqual(
    beforeOverlays.map((mark) => ({ ...mark, opacity: 1 - midOpacity })),
  );
  expect(overlays(container)).toEqual(
    afterOverlays.map((mark) => ({ ...mark, opacity: midOpacity })),
  );
  frame(400);
  expect(bands(container, true)).toEqual([]);
  expect(bands(container)).toEqual(after);
  expect(overlays(container, true)).toEqual([]);
  expect(overlays(container)).toEqual(afterOverlays);
});

it.each([
  'completion',
  'interruption',
] as const)('fades departing stacked-area labels and removes their ghosts on %s', (end) => {
  const frame = controlFrames();
  const initial: ChartSpec = {
    ...spec,
    data: [...data, { x: 1, y: 2, series: 'C' }, { x: 2, y: 3, series: 'C' }],
  };
  const highlight: ChartSpec = {
    ...initial,
    encoding: {
      ...initial.encoding,
      color: { field: 'series', type: 'nominal', highlight: 'B' },
    },
  };
  const { chart, container } = mount(initial);
  const liveLabels = () =>
    Array.from(container.querySelectorAll('[data-endpoint-key]'), (label) =>
      label.getAttribute('data-endpoint-key'),
    ).sort();
  expect(liveLabels()).toEqual(['A', 'B', 'C']);

  chart.update(highlight);
  frame(0);
  frame(120);
  for (const ghost of container.querySelectorAll<SVGElement>('.oc-endpoint-label-entry.oc-ghost'))
    expect(Number(ghost.style.opacity)).toBe(1);
  frame(200);
  const ghosts = Array.from(
    container.querySelectorAll<SVGElement>('.oc-endpoint-label-entry.oc-ghost'),
  );
  expect(
    ghosts.map((ghost) => ghost.querySelector('.oc-endpoint-label')?.textContent).sort(),
  ).toEqual(['A', 'C']);
  expect(liveLabels()).toEqual(['B']);
  for (const ghost of ghosts) {
    const name = ghost.querySelector('.oc-endpoint-label')?.textContent;
    expect(Number(ghost.style.opacity)).toBe(
      bands(container, true).find((band) => band.series === name)?.opacity,
    );
    expect(Number(ghost.style.opacity)).toBeGreaterThan(0);
    expect(Number(ghost.style.opacity)).toBeLessThan(1);
    expect(ghost.getAttribute('aria-hidden')).toBe('true');
    expect(ghost.getAttribute('pointer-events')).toBe('none');
  }

  if (end === 'interruption') {
    chart.update(initial);
    expect(
      Array.from(
        container.querySelectorAll<SVGElement>('.oc-endpoint-label-entry.oc-ghost'),
        (ghost) => ghost.style.opacity,
      ),
    ).toEqual(ghosts.map((ghost) => ghost.style.opacity));
    frame(200);
    frame(600);
  } else {
    frame(400);
  }
  expect(container.querySelector('.oc-ghost')).toBeNull();
  expect(liveLabels()).toEqual(end === 'interruption' ? ['A', 'B', 'C'] : ['B']);
});

const threeLines: ChartSpec = {
  ...spec,
  mark: 'line',
  data: [...data, { x: 1, y: 2, series: 'C' }, { x: 2, y: 3, series: 'C' }],
  encoding: {
    ...spec.encoding,
    x: { field: 'x', type: 'ordinal' },
    y: { field: 'y', type: 'quantitative' },
  },
};

function withoutSeries(input: ChartSpec, ...series: string[]): ChartSpec {
  return { ...input, data: input.data.filter((row) => !series.includes(String(row.series))) };
}

function labelGhostOpacity(container: Element, series: string) {
  const ghost = Array.from(
    container.querySelectorAll<SVGElement>('.oc-endpoint-label-entry.oc-ghost'),
  ).find((node) => node.querySelector('.oc-endpoint-label')?.textContent === series);
  return ghost ? Number(ghost.style.opacity) : undefined;
}

it('fades a departing line label on the same exit clock as its line', () => {
  const frame = controlFrames();
  const { chart, container } = mount(threeLines);
  chart.update(withoutSeries(threeLines, 'C'));
  const line = container.querySelector<SVGElement>('.oc-mark-line.oc-ghost')!;

  for (const time of [0, 60, 120, 300]) {
    frame(time);
    expect(labelGhostOpacity(container, 'C')).toBe(Number(line.style.opacity));
  }
  expect(Number(line.style.opacity)).toBe(0);
  frame(520);
  expect(container.querySelector('.oc-ghost')).toBeNull();
});

it('continues fading a removed label from its drawn opacity through a second removal', () => {
  const initial: ChartSpec = {
    ...threeLines,
    animation: { enter: false, update: { duration: 400 }, exit: { duration: 600 } },
  };
  const { chart, container } = mount(initial);
  const first = chart.beginManualUpdate(withoutSeries(initial, 'C'))!;
  first.step(300);
  const opacity = labelGhostOpacity(container, 'C')!;
  expect(opacity).toBeGreaterThan(0);

  const second = chart.beginManualUpdate(withoutSeries(initial, 'B', 'C'))!;
  expect(labelGhostOpacity(container, 'C')).toBe(opacity);
  second.step(300);
  expect(labelGhostOpacity(container, 'C')).toBeGreaterThan(0);
  expect(labelGhostOpacity(container, 'C')).toBeLessThan(opacity);
  second.step(second.totalMs);
  expect(container.querySelector('.oc-ghost')).toBeNull();
});

it('uses first-seen stack order when search chips are added in reverse order', () => {
  const searchSpec = {
    ...spec,
    seriesSearch: true,
    data: [...data, { x: 1, y: 1, series: 'C' }, { x: 2, y: 1, series: 'C' }],
  };
  const { container } = mount(searchSpec);
  const search = container.querySelector<HTMLInputElement>('[role="combobox"]')!;
  for (const series of ['C', 'B']) {
    search.value = series;
    search.dispatchEvent(new Event('input', { bubbles: true }));
    search.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Enter' }));
  }
  expect(
    Array.from(container.querySelectorAll('.oc-series-search-chip'), (chip) =>
      chip.textContent?.trim(),
    ),
  ).toEqual(['C', 'B']);
  // The path's closing point is its baseline at the first x.
  const baseline = (path: string | null | undefined) => Number(path?.match(/,([-\d.]+)Z$/)?.[1]);
  expect(
    bands(container)
      .sort((a, b) => baseline(b.path) - baseline(a.path))
      .map(({ series }) => series),
  ).toEqual(['B', 'C', 'A']);
});

it('carries both visible stacks and their overlays through an interrupted reorder transition', () => {
  const highlight = {
    ...spec,
    encoding: {
      ...spec.encoding,
      color: { field: 'series', type: 'nominal', highlight: 'B' },
    },
  } satisfies ChartSpec;
  const { chart, container } = mount(spec);
  const first = chart.beginManualUpdate(highlight);
  expect(first?.step(200)).toBe(true);
  const visibleBands = [...bands(container), ...bands(container, true)];
  const visibleOverlays = [...overlays(container), ...overlays(container, true)];
  expect(visibleBands.every(({ opacity }) => opacity > 0 && opacity < 1)).toBe(true);

  const reverse = chart.beginManualUpdate(spec);
  expect(reverse?.running).toBe(true);
  expect(bands(container, true)).toEqual(visibleBands);
  expect(overlays(container, true)).toEqual(visibleOverlays);
  const destination = mount(spec).container;
  expect(bands(container)).toEqual(bands(destination).map((band) => ({ ...band, opacity: 0 })));
  expect(reverse?.step(200)).toBe(true);
  const midGhosts = bands(container, true);
  const fractionLeft = 1 - bands(container)[0].opacity;
  expect(midGhosts.map(({ path }) => path)).toEqual(visibleBands.map(({ path }) => path));
  for (const [i, { opacity }] of midGhosts.entries()) {
    expect(opacity).toBeCloseTo(visibleBands[i].opacity * fractionLeft);
  }
  reverse?.step(400);
  expect(bands(container, true)).toEqual([]);
  expect(overlays(container, true)).toEqual([]);
  expect(bands(container)).toEqual(bands(destination));
  expect(overlays(container)).toEqual(overlays(destination));
});

it('morphs a signed area update when the stack order stays the same', () => {
  const signed = {
    ...spec,
    data: data.map((row) => ({ ...row, y: row.series === 'A' ? -row.y : row.y })),
  };
  const { chart, container } = mount(spec);
  const before = bands(container);
  const after = bands(mount(signed).container);
  const transition = chart.beginManualUpdate(signed);
  expect(transition?.step(200)).toBe(true);
  expect(bands(container, true)).toEqual([]);
  const mid = bands(container);
  expect(mid.map(({ series }) => series)).toEqual(['A', 'B']);
  expect(mid.map(({ path }) => path)).not.toEqual(before.map(({ path }) => path));
  expect(mid.map(({ path }) => path)).not.toEqual(after.map(({ path }) => path));
  transition?.step(400);
  expect(bands(container)).toEqual(after);
});

it('crossfades only the area facet that reorders while the other facet morphs', () => {
  const initial = {
    ...spec,
    data: ['East', 'West'].flatMap((region) =>
      data.map((row) => ({
        ...row,
        region,
        rank: (row.series === 'A') === (region === 'West') ? 1 : 2,
      })),
    ),
    encoding: {
      ...spec.encoding,
      facet: { field: 'region', type: 'nominal', columns: 2 },
    },
  } satisfies ChartSpec;
  const target = {
    ...initial,
    data: initial.data.map((row) =>
      row.region === 'West' && row.series === 'A' ? { ...row, y: -row.y } : row,
    ),
    encoding: {
      ...initial.encoding,
      color: { field: 'series', type: 'nominal', highlight: 'A' },
      order: { field: 'rank', sort: 'ascending' },
    },
  } satisfies ChartSpec;
  const { chart, container } = mount(initial);
  const east = container.querySelector('[data-facet="East"]')!;
  const west = container.querySelector('[data-facet="West"]')!;
  const eastBefore = bands(east);
  const westBefore = bands(west).map(({ path }) => path);
  const westDestination = mount(target).container.querySelector('[data-facet="West"]')!;
  const transition = chart.beginManualUpdate(target);
  expect(transition?.step(200)).toBe(true);
  expect(
    bands(container.querySelector('[data-facet="East"]')!, true).map(({ path }) => path),
  ).toEqual(eastBefore.map(({ path }) => path));
  const westAtMidpoint = container.querySelector('[data-facet="West"]')!;
  expect(bands(westAtMidpoint, true)).toEqual([]);
  expect(bands(westAtMidpoint).map(({ path }) => path)).not.toEqual(westBefore);
  expect(bands(westAtMidpoint).map(({ path }) => path)).not.toEqual(
    bands(westDestination).map(({ path }) => path),
  );
});
