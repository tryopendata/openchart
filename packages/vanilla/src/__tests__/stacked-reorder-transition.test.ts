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
  const queued = new Map<number, FrameRequestCallback>();
  let id = 0;
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    queued.set(++id, callback);
    return id;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => queued.delete(id));
  const frame = (time: number) => {
    const pending = [...queued.values()];
    queued.clear();
    for (const callback of pending) callback(time);
  };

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
