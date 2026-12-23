/** Conditional sizes and constants on point and beeswarm marks, through every compile that draws them. */
import type { ChartLayout, DataRow, Mark, PointMark } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { compileChart, compileLayer } from '../../../index';
import { getSparklinePad } from '../../../layout/budget';
import { bubbleRows, bubbleSpec, compileOptions } from '../../../playback/__tests__/chart-fixtures';
import { compileChartPlayback } from '../../../playback/chart-playback';

const SIZE = { width: 640, height: 400 };
const DATA = [
  { id: 'a', x: 1, y: 1, pop: 10, group: 'P' },
  { id: 'b', x: 2, y: 2, pop: 20, group: 'P' },
  { id: 'c', x: 3, y: 3, pop: 30, group: 'Q' },
];
const XY = {
  x: { field: 'x', type: 'quantitative' },
  y: { field: 'y', type: 'quantitative' },
} as const;
const BIG = { condition: { test: { field: 'pop', gte: 20 }, value: 20 }, value: 4 } as const;

const radii = (marks: readonly Mark[]) =>
  Object.fromEntries(
    marks.flatMap((mark) => (mark.type === 'point' ? [[(mark.data as DataRow).id, mark.r]] : [])),
  );
const chart = (mark: unknown, encoding: object, extra: object = {}): ChartLayout =>
  compileChart({ mark, data: DATA, encoding, ...extra }, SIZE);

describe('conditional point sizes', () => {
  it('draw the matching condition and otherwise the channel value', () => {
    expect(radii(chart('point', { ...XY, size: BIG }).marks)).toEqual({ a: 4, b: 20, c: 20 });
  });

  it('take the first match in a list of conditions', () => {
    const size = {
      condition: [
        { test: { field: 'pop', gte: 30 }, value: 16 },
        { test: { field: 'pop', gte: 20 }, value: 9 },
      ],
      value: 3,
    };
    expect(radii(chart('point', { ...XY, size }).marks)).toEqual({ a: 3, b: 9, c: 16 });
  });

  it('fall back to mark.size, then the default radius, without a channel value', () => {
    const size = { condition: BIG.condition };
    expect(radii(chart({ type: 'point', size: 7 }, { ...XY, size }).marks)).toEqual({
      a: 7,
      b: 20,
      c: 20,
    });
    expect(radii(chart('point', { ...XY, size }).marks)).toEqual({ a: 5, b: 20, c: 20 });
  });

  it('draw no size legend, because a condition has no scale to key', () => {
    const shown = { legend: { show: true } };
    const conditional = chart('point', { ...XY, size: BIG }, shown);
    expect(conditional.legends.filter(({ channel }) => channel === 'size')).toEqual([]);
    const scaled = chart('point', { ...XY, size: { field: 'pop', type: 'quantitative' } }, shown);
    expect(scaled.legends.filter(({ channel }) => channel === 'size')).toHaveLength(1);
  });

  it('keep a tooltip on every point', () => {
    const layout = chart('point', { ...XY, size: BIG });
    expect([...layout.tooltipDescriptors.keys()]).toEqual(['point-0', 'point-1', 'point-2']);
  });

  it('apply in every facet panel', () => {
    const layout = chart('point', {
      ...XY,
      size: BIG,
      facet: { field: 'group', type: 'nominal' },
    });
    expect(layout.facet!.panels.map((panel) => radii(panel.marks))).toEqual([
      { a: 4, b: 20 },
      { c: 20 },
    ]);
  });

  it('apply to each layer that inherits the channel', () => {
    const layout = compileLayer(
      { data: DATA, encoding: { ...XY, size: BIG }, layer: [{ mark: 'point' }, { mark: 'line' }] },
      SIZE,
    );
    expect(radii(layout.marks)).toEqual({ a: 4, b: 20, c: 20 });
  });

  it('separate beeswarm dots by their conditional radii', () => {
    const marks = chart(
      'beeswarm',
      {
        x: { field: 'same', type: 'quantitative' },
        size: BIG,
      },
      { data: DATA.map((row) => ({ ...row, same: row.id === 'a' ? 5 : 5.001 })) },
    ).marks;
    expect(radii(marks)).toEqual({ a: 4, b: 20, c: 20 });
    const points = marks as PointMark[];
    for (const [i, a] of points.entries())
      for (const b of points.slice(i + 1))
        expect(Math.hypot(a.cx - b.cx, a.cy - b.cy)).toBeGreaterThanOrEqual(a.r + b.r - 1e-6);
  });

  it('reserve sparkline padding for the largest radius', () => {
    const pad = (size: object | undefined) =>
      getSparklinePad({
        markType: 'point',
        markDef: { type: 'point' },
        encoding: { size } as never,
      }).left;
    expect([pad(undefined), pad(BIG)]).toEqual([4.5, 20.5]);
  });

  describe('replaced by a field at a breakpoint', () => {
    const size = { condition: { test: { field: 'x', gte: 2 }, value: 12 }, value: 4 };
    const patch = { field: 'pop', type: 'quantitative' };
    const overrides = { full: { encoding: { size: patch } } };
    const wide = { width: 900, height: 500 };

    it('draw and key the field', () => {
      const data = [0, 40, 100].map((pop, i) => ({ ...DATA[i], pop }));
      const layout = compileChart(
        { mark: 'point', data, encoding: { ...XY, size }, overrides },
        wide,
      );
      expect(radii(layout.marks)).toEqual({
        a: expect.closeTo(3, 6),
        b: expect.closeTo(3 + 27 * Math.sqrt(0.4), 6),
        c: expect.closeTo(30, 6),
      });
      const [legend] = layout.legends.filter(({ channel }) => channel === 'size');
      expect(legend.type === 'size' && legend.circles[0]).toMatchObject({
        value: 100,
        radius: expect.closeTo(30, 6),
      });
    });

    it('stop reserving sparkline padding for the condition', () => {
      const big = { ...size, condition: { ...size.condition, value: 40 } };
      const leaf = { mark: 'point' as const, encoding: { size: big }, overrides };
      const area = (point: object) =>
        compileLayer(
          {
            data: DATA,
            encoding: XY,
            display: 'sparkline',
            layer: [{ mark: 'line' }, point as never],
          },
          wide,
        ).area;
      expect(area(leaf)).toEqual(area({ mark: 'point', encoding: { size: patch } }));
    });

    it('play the field', () => {
      const spec = bubbleSpec();
      const drawn = (encoding: object, extra: object = {}) =>
        compileChartPlayback({ ...spec, encoding, ...extra } as never, {
          ...compileOptions,
          ...wide,
        })
          .marksAt(1)
          .map(({ key, mark }) => [key, (mark as PointMark).r]);
      const conditional = { ...size, condition: { test: { field: 'life', gte: 60 }, value: 12 } };
      expect(drawn({ ...spec.encoding, size: conditional }, { overrides })).toEqual(
        drawn(spec.encoding),
      );
    });
  });

  it('are evaluated against each playback period', () => {
    // life crosses 60 in different years; no other channel carries it once y reads gdp.
    const spec = bubbleSpec();
    const playback = compileChartPlayback(
      {
        ...spec,
        encoding: {
          ...spec.encoding,
          y: { field: 'gdp', type: 'quantitative' },
          size: { condition: { test: { field: 'life', gte: 60 }, value: 18 }, value: 6 },
        },
      } as never,
      compileOptions,
    );
    const drawn = [0, 1, 2].map((t) =>
      Object.fromEntries(playback.marksAt(t).map(({ key, mark }) => [key, (mark as PointMark).r])),
    );
    const expected = [2000, 2001, 2002].map((year) =>
      Object.fromEntries(
        bubbleRows()
          .filter((row) => row.year === year)
          .map((row) => [row.country, Number(row.life) >= 60 ? 18 : 6]),
      ),
    );
    expect(drawn).toEqual(expected);
  });

  describe('testing a category that changes by period', () => {
    // Avalon is hot only in 2001, and Borea has no row then.
    const rows = bubbleRows()
      .filter(({ country, year }) => !(country === 'Borea' && year === 2001))
      .map((row) => ({
        ...row,
        kind:
          (row.country === 'Avalon' && row.year === 2001) ||
          (row.country === 'Borea' && row.year === 2000)
            ? 'hot'
            : 'cold',
      }));
    const size = { condition: { test: { field: 'kind', equal: 'hot' }, value: 12 }, value: 4 };
    const play = (extra: object = {}) => {
      const spec = bubbleSpec(rows);
      return compileChartPlayback(
        { ...spec, encoding: { ...spec.encoding, size, ...extra } } as never,
        compileOptions,
      );
    };
    const drawnAt = (playback: ReturnType<typeof play>, t: number) =>
      Object.fromEntries(playback.marksAt(t).map(({ key, mark }) => [key, (mark as PointMark).r]));

    it('read the value of the period', () => {
      const playback = play();
      const cold = { Avalon: 4, Borea: 4, Cydonia: 4, Dorne: 4 };
      expect(drawnAt(playback, 0)).toEqual({ ...cold, Borea: 12 });
      // The filled period keeps the last value reported before it.
      expect(drawnAt(playback, 1)).toEqual({ ...cold, Avalon: 12, Borea: 12 });
      expect(drawnAt(playback, 2)).toEqual(cold);
    });

    it('change when the next period is reached', () => {
      const playback = play();
      expect([0.9, 1, 1.9, 2].map((t) => drawnAt(playback, t).Avalon)).toEqual([4, 12, 12, 4]);
    });

    it('leave a color condition on the same field at the last value', () => {
      const color = {
        ...size,
        condition: { ...size.condition, value: '#ff0000' },
        value: '#0000ff',
      };
      const fills = (extra: object) =>
        [0, 1, 2].map((t) =>
          play(extra)
            .marksAt(t)
            .map(({ mark }) => (mark as PointMark).fill),
        );
      expect(fills({ color })).toEqual(fills({ color, size: { value: 4 } }));
    });
  });

  it('read a tested category from the key during playback', () => {
    const spec = bubbleSpec();
    const { color: _color, ...encoding } = spec.encoding as Record<string, unknown>;
    const size = { condition: { test: { field: 'region', equal: 'North' }, value: 18 }, value: 6 };
    const playback = compileChartPlayback(
      { ...spec, encoding: { ...encoding, size } } as never,
      compileOptions,
    );
    expect(
      Object.fromEntries(playback.marksAt(1).map(({ key, mark }) => [key, (mark as PointMark).r])),
    ).toEqual({ Avalon: 18, Borea: 18, Cydonia: 6, Dorne: 6 });
  });
});

describe('zero sizes', () => {
  it('draw a point with no radius, over a line too', () => {
    const zero = { a: 0, b: 0, c: 0 };
    expect(radii(chart({ type: 'point', size: 0 }, XY).marks)).toEqual(zero);
    expect(radii(chart('point', { ...XY, size: { value: 0 } }).marks)).toEqual(zero);
    expect(radii(chart('beeswarm', { x: XY.x, size: { value: 0 } }).marks)).toEqual(zero);
    const hidden = { condition: BIG.condition, value: 0 };
    expect(radii(chart('point', { ...XY, size: hidden }).marks)).toEqual({ a: 0, b: 20, c: 20 });
    const layer = [{ mark: 'line' as const }, { mark: { type: 'point' as const, size: 0 } }];
    const layered = compileLayer({ data: DATA, encoding: XY, layer }, SIZE);
    expect(radii(layered.marks)).toEqual(zero);
  });
});

describe('constant beeswarm sizes', () => {
  it.each([
    ['mark.size', { type: 'beeswarm', size: 8 }, undefined],
    ['encoding.size.value', 'beeswarm', { value: 8 }],
  ])('draw %s as the dot radius', (_name, mark, size) => {
    const layout = chart(mark, { x: XY.x, ...(size ? { size } : {}) });
    expect(radii(layout.marks)).toEqual({ a: 8, b: 8, c: 8 });
  });
});
