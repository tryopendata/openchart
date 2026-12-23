/** Which panels share a position scale in a faceted layer, and what each scale covers. */
import type { LayerSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import {
  at,
  centers,
  compile,
  lineAndPoints,
  n,
  panel,
  panels,
  q,
  ROWS,
  rects,
  vertices,
} from './faceted-layer.test-support';

const pinned = (domain: [number, number]) => ({ scale: { domain } });
/** The y domain each panel shows when its ticks run from end to end. */
const yLabels = (layout: ReturnType<typeof compile>) =>
  panels(layout).map(({ axes }) => axes.y?.ticks.map(({ label }) => label) ?? []);

const SHARED_Y = ['10', '20', '30', '40'];
const NORTH_Y = ['2', '4', '6', '8'];

describe('panel scales in a faceted layer', () => {
  it.each([
    // The right-hand panel of a shared row repeats the left axis, so it carries no labels.
    ['facet', undefined, SHARED_Y, []],
    ['column', undefined, SHARED_Y, []],
    ['row', undefined, NORTH_Y, ['20', '30', '40']],
    ['row', { y: 'shared' }, SHARED_Y, SHARED_Y],
    ['facet', { y: 'independent' }, NORTH_Y, ['20', '25', '30', '35', '40']],
    ['column', { y: 'independent' }, NORTH_Y, ['20', '25', '30', '35', '40']],
  ])('labels y for %s with resolve %j', (channel, scale, north, south) => {
    const layout = compile(
      lineAndPoints({
        encoding: { x: q('x'), y: q('v'), [channel]: n('region') },
        ...(scale && { resolve: { scale } }),
      }),
    );
    expect(yLabels(layout)).toEqual([north, south]);
    for (const { marks } of panels(layout)) expect(centers(marks)).toEqual(vertices(marks));
  });

  const cities = [
    { region: 'North', city: 'Oslo', v: 3 },
    { region: 'North', city: 'Bergen', v: 5 },
    { region: 'South', city: 'Rome', v: 7 },
  ];
  it.each([
    ['column', undefined, ['Bergen', 'Oslo'], ['Rome']],
    ['column', { x: 'shared' }, ['Bergen', 'Oslo', 'Rome'], ['Bergen', 'Oslo', 'Rome']],
    ['facet', undefined, ['Bergen', 'Oslo', 'Rome'], ['Bergen', 'Oslo', 'Rome']],
    ['facet', { x: 'independent' }, ['Bergen', 'Oslo'], ['Rome']],
  ])('labels the categories of %s panels with resolve %j', (channel, scale, north, south) => {
    const layout = compile({
      data: cities,
      encoding: { x: n('city'), y: q('v'), [channel]: n('region') },
      layer: [{ mark: 'bar' }, { mark: 'point' }],
      ...(scale && { resolve: { scale } }),
    } as unknown as LayerSpec);
    expect(panels(layout).map(({ axes }) => axes.x!.ticks.map((t) => t.label).sort())).toEqual([
      north,
      south,
    ]);
    for (const { axes, marks } of panels(layout)) {
      const bars = rects(marks);
      expect(centers(marks).map(({ x }) => x)).toEqual(
        bars.map((bar) => expect.closeTo(bar.x + bar.width / 2, 4)),
      );
      for (const bar of bars) {
        const tick = axes.x!.ticks.find(({ label }) => label === bar.data.city)!;
        expect(tick.position).toBeCloseTo(bar.x + bar.width / 2, 4);
      }
    }
  });

  it('covers the rows of every layer on a shared scale, not only the first', () => {
    const data = [{ region: 'North', x: 5, v: 100 }];
    const layout = compile(lineAndPoints({ layer: [{ mark: 'line' }, { mark: 'point', data }] }));
    const { area, marks } = panel(layout, 'North');
    expect(centers(marks)).toEqual([at(area, [5, 100], [0, 10], [2, 100])]);
    expect(vertices(marks)).toEqual([
      at(area, [0, 2], [0, 10], [2, 100]),
      at(area, [10, 8], [0, 10], [2, 100]),
    ]);
  });

  it('shares an axis that only one layer uses', () => {
    const layout = compile(
      lineAndPoints({
        encoding: { x: q('x'), facet: n('region') },
        layer: [{ mark: 'line', encoding: { y: q('v') } }, { mark: 'rule' }],
      }),
    );
    for (const { key, area, marks } of panels(layout))
      expect(vertices(marks)).toEqual(
        ROWS.filter(({ region }) => region === key).map(({ x, v }) =>
          at(area, [x, v], [0, 10], [2, 40]),
        ),
      );
  });

  it('covers the rows of every layer in one panel on an independent scale', () => {
    const data = [{ region: 'North', x: 5, v: 10 }];
    const layout = compile(
      lineAndPoints({
        encoding: { x: q('x'), y: q('v'), row: n('region') },
        layer: [{ mark: 'line' }, { mark: 'point', data }],
      }),
    );
    const { area, marks } = panel(layout, 'North');
    expect(centers(marks)).toEqual([at(area, [5, 10], [0, 10], [2, 10])]);
    expect(vertices(marks)[0]).toEqual(at(area, [0, 2], [0, 10], [2, 10]));
  });

  describe.each([
    ['row', 'x', 'y'],
    ['column', 'y', 'x'],
  ] as const)('a %s panel (shared %s) without rows for its own %s', (channel, shared, own) => {
    const figure = (scale?: object) =>
      compile({
        encoding: { [channel]: n('region') },
        layer: [
          {
            mark: 'point',
            data: ROWS.filter(({ region }) => region === 'North'),
            encoding: { [shared]: q('x'), [own]: { ...q('v'), ...scale } },
          },
          { mark: 'rule', data: ROWS, encoding: { [shared]: q('x') } },
        ],
        annotations: [{ type: 'refline', [own]: 5 }],
      } as unknown as LayerSpec);

    it('draws its marks without an axis or annotations for values it does not have', () => {
      const [north, south] = panels(figure());
      expect(north.axes[own]!.ticks.map(({ label }) => label)).toEqual(NORTH_Y);
      expect(north.annotations).toHaveLength(1);
      expect(south.axes[own]).toBeUndefined();
      expect(south.annotations).toEqual([]);
      expect(south.marks.map(({ type }) => type)).toEqual(['rule', 'rule']);
    });

    it('keeps the axis of an authored domain', () => {
      const [, south] = panels(figure(pinned([0, 10])));
      expect(south.axes[own]!.ticks.map(({ value }) => value)).toEqual(
        expect.arrayContaining([0, 10]),
      );
      expect(south.annotations).toHaveLength(1);
    });
  });

  it('keeps an authored domain in every panel of an independent axis', () => {
    const y = { ...q('v'), ...pinned([0, 50]) };
    const layout = compile(lineAndPoints({ encoding: { x: q('x'), y, row: n('region') } }));
    for (const { key, area, marks } of panels(layout))
      expect(centers(marks)).toEqual(
        ROWS.filter(({ region }) => region === key).map(({ x, v }) =>
          at(area, [x, v], [0, 10], [0, 50]),
        ),
      );
  });

  it('stacks areas within a panel and fits the tallest panel, whichever comes last', () => {
    const data = [
      ['North', 60],
      ['South', 1],
    ].flatMap(([region, v]) =>
      ['A', 'B'].flatMap((team) => [0, 10].map((x) => ({ region, team, x, v }))),
    );
    const layout = compile({
      data,
      encoding: { x: q('x'), y: q('v'), facet: n('region') },
      layer: [{ mark: 'area', encoding: { color: n('team') } }, { mark: 'point' }],
    } as unknown as LayerSpec);
    for (const { key, area, marks } of panels(layout)) {
      const tops = marks.flatMap((mark) => (mark.type === 'area' ? mark.topPoints : []));
      const [value, count] = [key === 'North' ? 60 : 1, 4];
      expect(tops).toHaveLength(count);
      const perUnit = (area.y + area.height - centers(marks)[0].y) / value;
      const heights = tops.map(({ y }) => (area.y + area.height - y) / perUnit);
      expect(heights.sort((a, b) => a - b)).toEqual(
        [1, 1, 2, 2].map((layers) => expect.closeTo(layers * value, 3)),
      );
      expect(Math.min(...tops.map(({ y }) => y))).toBeGreaterThanOrEqual(area.y - 0.01);
    }
  });

  it('gives equal sizes equal radii in every panel', () => {
    const data = ROWS.map((row, index) => ({ ...row, size: index === 3 ? 100 : 10 }));
    const layout = compile(
      lineAndPoints({
        data,
        layer: [{ mark: 'line' }, { mark: 'point', encoding: { size: q('size') } }],
      }),
    );
    const radii = layout.marks.flatMap((mark) => (mark.type === 'point' ? [mark.r] : []));
    expect(radii[0]).toBeCloseTo(radii[1], 6);
    expect(radii[0]).toBeCloseTo(radii[2], 6);
    expect(radii[3]).toBeGreaterThan(radii[0]);
  });

  it.each(
    [12, 14].flatMap((axisTick) => [330, 360, 680].map((width) => [axisTick, width])),
  )('keeps x labels apart (axisTick %i, width %i)', (axisTick, width) => {
    const layout = compile(lineAndPoints({ theme: { fonts: { sizes: { axisTick } } } }), {
      width,
      height: 420,
    });
    // Stacked phone panels label x under the bottom panel only.
    const labelled = panels(layout).filter(({ axes }) => axes.x?.ticks.length);
    expect(labelled).toHaveLength(width < 400 ? 1 : 2);
    for (const { axes } of labelled) {
      const ticks = axes.x!.ticks.map(({ label, position }) => ({ label, position }));
      expect(ticks.length).toBeGreaterThanOrEqual(2);
      for (const [index, tick] of ticks.slice(1).entries()) {
        const before = ticks[index];
        const needed = ((tick.label.length + before.label.length) / 2) * axisTick * 0.55;
        expect(tick.position - before.position).toBeGreaterThan(needed);
      }
    }
  });
});
