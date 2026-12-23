import type { ChartSpec, LayerSpec } from '@opendata-ai/openchart-core';
import { afterEach, describe, expect, it } from 'vitest';
import { createContainer } from '../__test-fixtures__/dom';
import { createChart } from '../mount';

type Row = { id: string; region: string; x: number; v: number };
const before: Row[] = [
  { id: 'a', region: 'North', x: 0, v: 10 },
  { id: 'b', region: 'North', x: 10, v: 20 },
  { id: 'a', region: 'South', x: 0, v: 60 },
  { id: 'b', region: 'South', x: 10, v: 80 },
];
const figure = (data: Row[], first: 'line' | 'bar' = 'line'): LayerSpec =>
  ({
    animation: { enter: false, update: { duration: 700 } },
    data,
    encoding: {
      x: { field: 'x', type: first === 'bar' ? 'ordinal' : 'quantitative' },
      y: { field: 'v', type: 'quantitative', scale: { domain: [0, 100], nice: false } },
      key: { field: 'id', type: 'nominal' },
      facet: { field: 'region', type: 'nominal' },
    },
    layer: [{ mark: first }, { mark: 'point' }],
  }) as unknown as LayerSpec;

const panelOf = (host: ParentNode, region: string) =>
  host.querySelector(`[data-facet="${region}"]`)!;
const heights = (host: ParentNode, region: string) =>
  [...panelOf(host, region).querySelectorAll('circle.oc-mark-point:not(.oc-ghost)')].map((el) =>
    Number(el.getAttribute('cy')),
  );

afterEach(() => {
  document.body.innerHTML = '';
});

describe('updates of a faceted layer', () => {
  it('moves the points of each panel from their own last position', () => {
    const host = createContainer();
    const chart = createChart(host, figure(before));
    const start = ['North', 'South'].map((region) => heights(host, region));
    const next = before.map((row) => ({ ...row, v: row.region === 'North' ? 90 : 5 }));
    const handle = chart.beginManualUpdate(figure(next))!;
    expect(['North', 'South'].map((region) => heights(host, region))).toEqual(
      start.map((panel) => panel.map((y) => expect.closeTo(y, 2))),
    );
    handle.step(handle.totalMs / 2);
    // North rises and South falls, so a swapped panel would move the wrong way.
    const middle = ['North', 'South'].map((region) => heights(host, region));
    for (const [index, y] of middle[0].entries()) expect(y).toBeLessThan(start[0][index]);
    for (const [index, y] of middle[1].entries()) expect(y).toBeGreaterThan(start[1][index]);
    handle.step(handle.totalMs);
    const settled = createContainer();
    const fresh = createChart(settled, figure(next));
    for (const region of ['North', 'South'])
      expect(heights(host, region)).toEqual(
        heights(settled, region).map((y) => expect.closeTo(y, 2)),
      );
    fresh.destroy();
    chart.destroy();
  });

  it.each([
    'line',
    'bar',
  ] as const)('fades a removed row out inside its own panel (%s)', (first) => {
    const host = createContainer();
    const chart = createChart(host, figure(before, first));
    const next = before.filter(({ region, id }) => region === 'North' || id === 'a');
    const handle = chart.beginManualUpdate(figure(next, first))!;
    const ghosts = (region: string) =>
      panelOf(host, region).querySelectorAll(
        '.oc-marks .oc-ghost.oc-mark-point, .oc-marks .oc-ghost.oc-mark-rect',
      ).length;
    expect([ghosts('North'), ghosts('South')]).toEqual([0, first === 'bar' ? 2 : 1]);
    handle.step(handle.totalMs);
    expect(host.querySelectorAll('.oc-ghost')).toHaveLength(0);
    chart.destroy();
  });

  const single = (mark: string, data: Row[]) => {
    const { layer: _layer, ...rest } = figure(data, mark === 'point' ? 'line' : 'bar');
    return { ...rest, mark } as unknown as ChartSpec;
  };
  it.each([
    ['a layer of lines and points', (data: Row[]) => figure(data)],
    ['a layer of bars and points', (data: Row[]) => figure(data, 'bar')],
    ['points', (data: Row[]) => single('point', data)],
    ['bars', (data: Row[]) => single('bar', data)],
  ])('drops a removed panel of %s without fading it over another', (_name, spec) => {
    const host = createContainer();
    const rows = before.map((row) => ({ ...row, id: row.region + row.id }));
    const chart = createChart(host, spec(rows));
    const next = rows
      .filter(({ region }) => region === 'North')
      .map((row) => ({ ...row, v: row.v + 5 }));
    const handle = chart.beginManualUpdate(spec(next))!;
    handle.step(handle.totalMs / 4);
    expect(host.querySelectorAll('.oc-marks .oc-ghost')).toHaveLength(0);
    expect(panelOf(host, 'North').querySelectorAll('.oc-marks [data-key]').length).toBeGreaterThan(
      0,
    );
    handle.step(handle.totalMs);
    chart.destroy();
  });

  it('moves a mark from its own last position when the removed panel used the same key', () => {
    const host = createContainer();
    const chart = createChart(host, single('point', before));
    const [start] = heights(host, 'North');
    const next = before
      .filter(({ region }) => region === 'North')
      .map((row) => ({ ...row, v: row.v + 5 }));
    chart.beginManualUpdate(single('point', next));
    expect(heights(host, 'North')[0]).toBeCloseTo(start, 2);
    chart.destroy();
  });
});
