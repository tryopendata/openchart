/** Updates of faceted charts, whose panels repeat the same mark keys. */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import { afterEach, describe, expect, it } from 'vitest';
import { createContainer } from '../__test-fixtures__/dom';
import { rectMarkGeometry } from '../__test-fixtures__/rect-geometry';
import { type ChartInstance, createChart } from '../mount';

type Rows = Record<string, unknown>[];
type Pair = [a: number, b: number];

const charts: ChartInstance[] = [];
function mount(spec: ChartSpec) {
  const host = createContainer(800, 400);
  const chart = createChart(host, spec, { autoResize: false });
  charts.push(chart);
  return { host, chart };
}
afterEach(() => {
  for (const chart of charts.splice(0)) chart.destroy();
  document.body.innerHTML = '';
});

const panel = (host: ParentNode, key: string) => host.querySelector(`[data-facet="${key}"]`)!;

/** Every bar and value label of a panel, in paint order. */
function drawn(host: ParentNode, key: string) {
  const root = panel(host, key);
  return {
    bars: Array.from(root.querySelectorAll('.oc-mark-rect:not(.oc-ghost)'), (el) => {
      const { x, y, width, height } = rectMarkGeometry(el)!;
      return { key: el.getAttribute('data-key') ?? '', x, y, width, height };
    }),
    labels: Array.from(root.querySelectorAll<SVGElement>('[data-label-key]'), (el) => ({
      key: el.getAttribute('data-label-key'),
      text: el.textContent,
      x: Number(el.getAttribute('x')),
      y: Number(el.getAttribute('y')),
      opacity: el.style.opacity,
    })),
  };
}
type Box = Record<string, string | number | null>;
const near = (item: Box) =>
  Object.fromEntries(
    Object.entries(item).map(([name, value]) => [
      name,
      typeof value === 'number' ? expect.closeTo(value, 2) : value,
    ]),
  );
const like = ({ bars, labels }: ReturnType<typeof drawn>) => ({
  bars: bars.map(near),
  labels: labels.map(near),
});
/** Overlaid bars trade places in paint order, so starting positions compare by key. */
const byKey = (items: Box[]) =>
  [...items].sort((a, b) => String(a.key).localeCompare(String(b.key)));

function bars(stack: string | undefined, p: Partial<Record<'a' | 'b', Pair>>, q: typeof p) {
  const rows = (g: string, values: typeof p): Rows =>
    Object.entries(values).flatMap(([c, [A, B]]) => [
      { g, c, s: 'A', v: A },
      { g, c, s: 'B', v: B },
    ]);
  return {
    animation: { enter: false, update: true, exit: true },
    mark: 'bar',
    labels: { density: 'all' },
    data: [...rows('p', p), ...rows('q', q)],
    encoding: {
      x: { field: 'c', type: 'nominal' },
      y: {
        field: 'v',
        type: 'quantitative',
        scale: { domain: [0, 20], nice: false },
        ...(stack ? { stack } : {}),
      },
      color: { field: 's', type: 'nominal' },
      facet: { field: 'g', type: 'nominal' },
    },
  } as unknown as ChartSpec;
}

describe.each([undefined, 'group', 'overlay'])('faceted bars with stack %s', (stack) => {
  const before = bars(stack, { a: [4, 7] }, { a: [3, 6] });
  const after = bars(stack, { a: [4, 7] }, { a: [8, 2] });

  it('leaves an unchanged panel still and lands the other on its own values', () => {
    const { host, chart } = mount(before);
    const still = drawn(host, 'p');
    const start = drawn(host, 'q');
    expect([still.bars.length, still.labels.length]).toEqual([2, 2]);
    const update = chart.beginManualUpdate(after)!;
    expect(drawn(host, 'p')).toEqual(like(still));
    expect(byKey(drawn(host, 'q').bars)).toEqual(byKey(start.bars).map(near));
    update.step(update.totalMs / 2);
    expect(drawn(host, 'p')).toEqual(like(still));
    update.step(update.totalMs);
    const fresh = mount(after).host;
    for (const key of ['p', 'q']) expect(drawn(host, key)).toEqual(like(drawn(fresh, key)));
  });

  it('continues each panel from where an interrupted update left it', () => {
    const { host, chart } = mount(before);
    const first = chart.beginManualUpdate(after)!;
    first.step(first.totalMs / 2);
    const halfway = ['p', 'q'].map((key) => drawn(host, key));
    // Readers sample the same moment.
    const sampled = chart.sampleLayout();
    const heights = (marks: readonly object[]) =>
      marks.flatMap((mark) => ('height' in mark ? [mark.height] : [])).sort();
    for (const [index, { marks }] of sampled.facet!.panels.entries())
      expect(heights(marks)).toEqual(
        halfway[index].bars
          .map(({ height }) => height)
          .sort()
          .map((height) => expect.closeTo(height, 2)),
      );
    expect(sampled.marks).toEqual(sampled.facet!.panels.flatMap(({ marks }) => marks));

    const last = bars(stack, { a: [9, 4] }, { a: [5, 9] });
    const second = chart.beginManualUpdate(last)!;
    for (const [index, key] of ['p', 'q'].entries()) {
      const now = drawn(host, key);
      expect(byKey(now.bars)).toEqual(byKey(halfway[index].bars).map(near));
      const places = (labels: typeof now.labels) =>
        byKey(labels.map(({ key, x, y }) => ({ key, x, y })));
      expect(places(now.labels)).toEqual(places(halfway[index].labels).map(near));
    }
    second.step(second.totalMs);
    const fresh = mount(last).host;
    for (const key of ['p', 'q']) expect(drawn(host, key)).toEqual(like(drawn(fresh, key)));
  });

  it('enters and removes a bar in one panel while the other keeps the same key', () => {
    const { host, chart } = mount(bars(stack, { a: [4, 7], b: [2, 2] }, { a: [3, 6] }));
    const next = bars(stack, { a: [4, 7] }, { a: [3, 6], b: [5, 5] });
    const update = chart.beginManualUpdate(next)!;
    const ghosts = (key: string) =>
      panel(host, key).querySelectorAll('.oc-ghost.oc-mark-rect').length;
    expect([ghosts('p'), ghosts('q')]).toEqual([2, 0]);
    const entering = drawn(host, 'q').bars.filter(({ key }) => key.endsWith('|b'));
    expect(entering.map(({ height }) => height)).toEqual([0, 0]);
    // The label of an entering bar waits for it.
    const opacities = (key: string) =>
      drawn(host, key)
        .labels.map(({ opacity }) => opacity)
        .sort();
    expect([opacities('p'), opacities('q')]).toEqual([
      ['', ''],
      ['', '', '0', '0'],
    ]);
    update.step(update.totalMs);
    const fresh = mount(next).host;
    for (const key of ['p', 'q']) expect(drawn(host, key)).toEqual(like(drawn(fresh, key)));
  });
});
