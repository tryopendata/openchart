/** Bars with `stack: 'overlay'` on the page: paint order, updates, legend, keyboard and static SVG. */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createContainer } from '../__test-fixtures__/dom';
import { rectMarkGeometry } from '../__test-fixtures__/rect-geometry';
import { type ChartInstance, createChart } from '../mount';
import { renderStaticSVG } from '../static';
import { pumpRaf, setupRafMock } from './transition.test-support';

type Values = Record<string, Record<string, number>>;

const MAY: Values = { May: { A: 4, B: 7 }, Jun: { A: 5, B: 3 } };
const charts: ChartInstance[] = [];

function overlay(values: Values, horizontal = false): ChartSpec {
  const value = {
    field: 'value',
    type: 'quantitative',
    stack: 'overlay',
    scale: { domain: [0, 10] },
  };
  const month = { field: 'month', type: 'nominal' };
  return {
    animation: { enter: false, update: true, exit: true },
    mark: 'bar',
    data: Object.entries(values).flatMap(([name, series]) =>
      Object.entries(series).map(([key, amount]) => ({ month: name, series: key, value: amount })),
    ),
    encoding: {
      x: horizontal ? value : month,
      y: horizontal ? month : value,
      color: { field: 'series', type: 'nominal' },
    },
  } as ChartSpec;
}

function mount(spec: ChartSpec) {
  const container = createContainer(640, 400);
  const chart = createChart(container, spec, { autoResize: false });
  charts.push(chart);
  return { container, chart };
}

afterEach(() => {
  for (const chart of charts.splice(0)) chart.destroy();
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

/** Bars in paint order with the category they sit on; a ghost has no key. */
function painted(root: ParentNode, side: 'width' | 'height') {
  return Array.from(root.querySelectorAll('.oc-mark-rect'), (el) => {
    const box = rectMarkGeometry(el);
    return {
      name: el.getAttribute('data-key') ?? 'ghost',
      band: Math.round((side === 'height' ? box?.x : box?.y) ?? Number.NaN),
      length: box?.[side] ?? Number.NaN,
    };
  });
}

/** Whether a longer bar ever paints over a shorter one in its band. */
function covers(bars: ReturnType<typeof painted>): boolean {
  return bars.some((bar, i) =>
    bars.slice(i + 1).some((later) => later.band === bar.band && later.length > bar.length + 0.01),
  );
}

describe('overlaid bars', () => {
  it.each([
    ['column', false, 'height'],
    ['row', true, 'width'],
  ] as const)('keep a shorter %s on top while values trade places', (_, horizontal, side) => {
    const next = { May: { A: 9, B: 2 }, Jun: { A: 1, B: 8 } };
    const { container, chart } = mount(overlay(MAY, horizontal));
    const names = () => painted(container, side).map(({ name }) => name);
    const before = names();
    expect(before).toEqual(['B|May', 'A|May', 'A|Jun', 'B|Jun']);

    const update = chart.beginManualUpdate(overlay(next, horizontal));
    if (!update) throw new Error('the update did not animate');
    expect(names()).toEqual(before);
    const orders = new Set<string>();
    for (let step = 0; step < 20; step++) {
      update.step((update.totalMs * step) / 20);
      expect(covers(painted(container, side))).toBe(false);
      orders.add(names().join());
    }
    expect([...orders]).toContain(before.join());
    update.step(update.totalMs);
    expect(names()).toEqual(['A|May', 'B|May', 'B|Jun', 'A|Jun']);
  });

  it('keeps the order through an ordinary update', () => {
    setupRafMock();
    const { container, chart } = mount(overlay(MAY));
    chart.update(overlay({ May: { A: 9, B: 2 }, Jun: MAY.Jun }));
    const orders: string[] = [];
    for (let now = 0; now <= 2000; now += 50) {
      pumpRaf(now);
      const bars = painted(container, 'height');
      expect(covers(bars)).toBe(false);
      orders.push(bars[0].name);
    }
    expect([orders[0], orders.at(-1)]).toEqual(['B|May', 'A|May']);
  });

  it('keeps a removed bar behind the shorter bars that stay', () => {
    const { container, chart } = mount(overlay(MAY));
    const update = chart.beginManualUpdate(overlay({ May: { A: 4 }, Jun: MAY.Jun }));
    if (!update) throw new Error('the update did not animate');
    const names = () => painted(container, 'height').map(({ name }) => name);
    expect(names()).toEqual(['ghost', 'A|May', 'A|Jun', 'B|Jun']);
    for (let step = 1; step < 10; step++) {
      update.step((update.totalMs * step) / 10);
      expect(covers(painted(container, 'height'))).toBe(false);
    }
    update.step(update.totalMs);
    expect(names()).toEqual(['A|May', 'A|Jun', 'B|Jun']);
  });

  it('orders each layer on its own, under the layer painted after it', () => {
    const layers = (back: Values, front: Values) => {
      const leaf = (values: Values) => {
        const { mark, data, encoding } = overlay(values);
        return { mark, data, encoding };
      };
      const { animation } = overlay(back);
      return { animation, layer: [leaf(back), leaf(front)] } as unknown as ChartSpec;
    };
    const front: Values = { May: { A: 9, B: 8 } };
    const { container, chart } = mount(layers({ May: { A: 2, B: 3 } }, front));
    const update = chart.beginManualUpdate(layers({ May: { A: 4, B: 3 } }, front));
    if (!update) throw new Error('the update did not animate');
    const orders = new Set<string>();
    for (let step = 0; step <= 20; step++) {
      update.step((update.totalMs * step) / 20);
      orders.add(
        painted(container, 'height')
          .map(({ name }) => name)
          .join(' '),
      );
    }
    const over = 'layer:1:rect:key:A|May layer:1:rect:key:B|May';
    expect([...orders]).toEqual([
      `layer:0:rect:key:B|May layer:0:rect:key:A|May ${over}`,
      `layer:0:rect:key:A|May layer:0:rect:key:B|May ${over}`,
    ]);
  });

  it('restores the rendered order when an update is cancelled partway', () => {
    const { container, chart } = mount(overlay(MAY));
    const update = chart.beginManualUpdate(overlay({ May: { A: 9, B: 2 }, Jun: MAY.Jun }));
    update?.step(1);
    update?.cancel();
    expect(painted(container, 'height').map(({ name }) => name)).toEqual([
      'A|May',
      'B|May',
      'A|Jun',
      'B|Jun',
    ]);
  });

  it('reaches every bar with the keyboard and names every series of its band', () => {
    const { container } = mount(overlay(MAY));
    const seen: string[][] = [];
    for (let i = 0; i < 4; i++) {
      container.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
      const focused = container.querySelector('.oc-mark-focused')?.getAttribute('data-key') ?? '';
      seen.push([focused, document.querySelector('.oc-tooltip')?.textContent ?? '']);
    }
    expect(seen).toEqual([
      ['B|May', 'MayA4B7'],
      ['A|May', 'MayA4B7'],
      ['A|Jun', 'JunA5B3'],
      ['B|Jun', 'JunA5B3'],
    ]);
  });

  it('removes only the series its legend entry hides', () => {
    const { container } = mount({ ...overlay(MAY), animation: false } as ChartSpec);
    const before = painted(container, 'height');
    container
      .querySelector('[data-legend-index="1"]')
      ?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    const after = painted(container, 'height');
    expect(after).toEqual(before.filter(({ name }) => name.startsWith('A|')));
  });

  it('draws the same bars in the same order in static SVG', () => {
    const { container } = mount({ ...overlay(MAY), animation: false } as ChartSpec);
    const host = document.createElement('div');
    host.innerHTML = renderStaticSVG({ ...overlay(MAY), animation: false } as ChartSpec, {
      width: 640,
      height: 400,
    });
    const order = (root: ParentNode) =>
      painted(root, 'height').map(({ name, length }) => [name, expect.closeTo(length, 0)]);
    expect(painted(host, 'height').map(({ name, length }) => [name, length])).toEqual(
      order(container),
    );
    expect(host.querySelectorAll('[fill-opacity="0.75"]')).toHaveLength(4);
  });
});
