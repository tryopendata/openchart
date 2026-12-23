/** Two layers with their own x axes share y, the plot and nothing else. */
import { describe, expect, it } from 'vitest';
import {
  across,
  centers,
  compile,
  PRICE,
  points,
  q,
  ROWS,
  SPEED,
  twoMeasures,
} from './independent-x.test-support';

const ticks = (axis?: { ticks: { value: unknown }[] }) => axis?.ticks.map(({ value }) => value);

describe('independent x positions', () => {
  it('spans the plot with each pinned domain and keeps one y pixel per shared value', () => {
    const layout = compile(twoMeasures());
    const [first, second] = [points(layout, 0), points(layout, 1)];
    expect(first.map(({ cx }) => cx)).toEqual([0, 1 / 3, 1].map((t) => across(layout, t)));
    expect(second.map(({ cx }) => cx)).toEqual([0, 1, 0.5].map((t) => across(layout, t)));
    expect(second.map(({ cy }) => cy)).toEqual(first.map(({ cy }) => expect.closeTo(cy, 6)));
  });

  it('draws the control on one x axis when x is shared', () => {
    const shared = twoMeasures({
      resolve: undefined,
      layer: [
        { mark: 'point', encoding: { x: q('speed') } },
        { mark: 'point', encoding: { x: q('price') } },
      ],
    });
    const layout = compile(shared);
    expect(layout.axes.x2).toBeUndefined();
    const speeds = points(layout, 0).map(({ cx }) => cx);
    const prices = points(layout, 1).map(({ cx }) => cx);
    expect(Math.max(...speeds)).toBeLessThan(Math.min(...prices));
    expect(Math.max(...speeds) - Math.min(...speeds)).toBeLessThan(layout.area.width / 50);
  });
});

describe('independent x axes', () => {
  it('puts the first layer on the bottom and the second on the top', () => {
    const layout = compile(twoMeasures());
    const { area, axes } = layout;
    expect(axes.x).toMatchObject({
      label: 'Speed (m/s)',
      start: { x: area.x, y: area.y + area.height },
      end: { x: area.x + area.width, y: area.y + area.height },
    });
    expect(axes.x2).toMatchObject({
      orient: 'top',
      label: 'Price ($)',
      start: { x: area.x, y: area.y },
      end: { x: area.x + area.width, y: area.y },
      gridlines: [],
    });
    expect([ticks(axes.x), ticks(axes.x2)]).toEqual([
      [4, 5, 6, 7],
      [200, 250, 300, 350, 400],
    ]);
    expect(layout.xInvert).toMatchObject({ topData: 4, bottomData: 7 });
    expect(layout.x2Invert).toMatchObject({ topData: 200, bottomData: 400 });
    expect(layout.independentX).toBe(true);
    expect(
      compile(
        twoMeasures({ resolve: undefined, layer: [{ mark: 'point', encoding: { x: SPEED } }] }),
      ).independentX,
    ).toBeUndefined();
    expect(new Set(points(layout, 1).map((mark) => mark.xScale))).toEqual(new Set(['x2']));
    expect(new Set(points(layout, 0).map((mark) => mark.xScale))).toEqual(new Set([undefined]));
  });

  it('swaps the axes with the authored order, whatever the paint order', () => {
    const layer = [
      { mark: 'point', encoding: { x: PRICE }, zIndex: 5 },
      { mark: 'point', encoding: { x: SPEED }, zIndex: 1 },
    ];
    const swapped = compile(twoMeasures({ layer }));
    const original = compile(twoMeasures());
    expect([swapped.axes.x?.label, swapped.axes.x2?.label]).toEqual(['Price ($)', 'Speed (m/s)']);
    expect(centers(swapped, 0)).toEqual(
      centers(original, 1).map((pair) => pair.map((n) => expect.closeTo(n, 6))),
    );
    expect(swapped.marks[0].key).toMatch(/^layer:1:/);
  });

  it('keeps each position when a nested layer supplies the second leaf and its data', () => {
    const nested = twoMeasures({
      layer: [
        { mark: 'point', encoding: { x: SPEED } },
        {
          data: [ROWS[2]],
          encoding: { x: PRICE },
          layer: [{ mark: 'point' }],
        },
      ],
    });
    const layout = compile(nested);
    expect(centers(layout, 1)).toEqual([[across(layout, 0.5), points(layout, 0)[2].cy]]);
    expect(layout.axes.x2?.label).toBe('Price ($)');
  });
});
