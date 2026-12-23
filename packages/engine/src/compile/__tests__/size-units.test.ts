/** `sizeUnit` on point and beeswarm marks: the radii each authored number draws, on every path. */
import type { DataRow, Mark } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { compile, compileChart, compileLayer, expandSpecSugar } from '../../index';
import { bubbleRows, bubbleSpec, compileOptions } from '../../playback/__tests__/chart-fixtures';
import { compileChartPlayback } from '../../playback/chart-playback';

const FULL = { width: 900, height: 500 };
const COMPACT = { width: 340, height: 400 };
const DATA = [
  { id: 'a', x: 1, y: 1, pop: 0, group: 'P' },
  { id: 'b', x: 2, y: 2, pop: 40, group: 'P' },
  { id: 'c', x: 3, y: 3, pop: 100, group: 'Q' },
];
const XY = {
  x: { field: 'x', type: 'quantitative' },
  y: { field: 'y', type: 'quantitative' },
} as const;
const POP = { field: 'pop', type: 'quantitative' } as const;

/** Restated here so the expected radii don't come from the code under test. */
const circle = (area: number) => Math.sqrt(area / Math.PI);
const close = (radii: Record<string, number>) =>
  Object.fromEntries(Object.entries(radii).map(([id, r]) => [id, expect.closeTo(r, 6)]));
const radii = (marks: readonly Mark[]) =>
  Object.fromEntries(
    marks.flatMap((mark) => (mark.type === 'point' ? [[(mark.data as DataRow).id, mark.r]] : [])),
  );
const draw = (mark: unknown, size?: object, extra: object = {}, options = FULL) =>
  compileChart(
    { mark, data: DATA, encoding: { ...XY, ...(size ? { size } : {}) }, ...extra },
    options,
  );
const all = (r: number) => close({ a: r, b: r, c: r });

describe('constant sizes', () => {
  it.each([
    ['no unit', {}, 25],
    ['radius', { sizeUnit: 'radius' }, 25],
    ['area', { sizeUnit: 'area' }, 2.8209479],
  ])('with %s draw 25 at one radius from mark.size and the channel value', (_name, unit, r) => {
    expect(radii(draw({ type: 'point', size: 25, ...unit }).marks)).toEqual(all(r));
    expect(radii(draw('point', { value: 25, ...unit }).marks)).toEqual(all(r));
  });

  it('convert on beeswarm marks', () => {
    const encoding = { x: XY.x };
    const mark = { type: 'beeswarm', size: 113, sizeUnit: 'area' };
    expect(radii(compileChart({ mark, data: DATA, encoding }, FULL).marks)).toEqual(
      all(circle(113)),
    );
  });

  it('keep an authored mark.size in its own unit over a channel value in another', () => {
    const size = { value: 400, sizeUnit: 'area' };
    expect(radii(draw({ type: 'point', size: 7 }, size).marks)).toEqual(all(7));
    // The expanded document must not label the radius as an area either.
    const spec = { mark: { type: 'point', size: 7 }, data: DATA, encoding: { ...XY, size } };
    expect(expandSpecSugar(spec).mark).toEqual({ type: 'point', size: 7 });
  });
});

describe('conditional sizes', () => {
  it('convert every condition value and the default', () => {
    const size = {
      condition: [
        { test: { field: 'pop', gte: 100 }, value: 400 },
        { test: { field: 'pop', gte: 40 }, value: 100 },
      ],
      value: 25,
    };
    expect(radii(draw('point', { ...size, sizeUnit: 'area' }).marks)).toEqual(
      close({ a: circle(25), b: circle(100), c: circle(400) }),
    );
  });
});

describe('sizes from a field', () => {
  it('interpolate linearly in area between the ends of an area range', () => {
    const size = { ...POP, scale: { range: [100, 1100] }, sizeUnit: 'area' };
    expect(radii(draw('point', size).marks)).toEqual(
      close({ a: circle(100), b: circle(500), c: circle(1100) }),
    );
  });

  it('interpolate the default radii in area when the range is omitted', () => {
    // 3 to 30 px: 40% of the way from 9 to 900 is 365.4.
    expect(radii(draw('point', { ...POP, sizeUnit: 'area' }).marks)).toEqual(
      close({ a: 3, b: Math.sqrt(365.4), c: 30 }),
    );
  });

  it('keep the square-root curve between radii without a unit', () => {
    const expected = close({ a: 4, b: 4 + 16 * Math.sqrt(0.4), c: 20 });
    const size = { ...POP, scale: { range: [4, 20] } };
    expect(radii(draw('point', size).marks)).toEqual(expected);
    expect(radii(draw('point', { ...size, sizeUnit: 'radius' }).marks)).toEqual(expected);
  });

  it('clamp to an explicit domain, whose values are data and never convert', () => {
    const size = { ...POP, scale: { domain: [0, 80], range: [100, 900] }, sizeUnit: 'area' };
    expect(radii(draw('point', size).marks)).toEqual(
      close({ a: circle(100), b: circle(500), c: circle(900) }),
    );
  });

  it('draw repeated values at mark.size in its own unit', () => {
    const data = DATA.map((row) => ({ ...row, pop: 7 }));
    const size = { ...POP, scale: { range: [100, 900] }, sizeUnit: 'area' };
    expect(radii(draw({ type: 'point', size: 6 }, size, { data }).marks)).toEqual(all(6));
    expect(
      radii(draw({ type: 'point', size: 113, sizeUnit: 'area' }, size, { data }).marks),
    ).toEqual(all(circle(113)));
    expect(radii(draw('point', size, { data }).marks)).toEqual(all(5));
  });

  it('draw the size legend at the radii the marks have', () => {
    const size = { ...POP, scale: { range: [28, 1257] }, sizeUnit: 'area' };
    const { legends } = draw('point', size);
    const legend = legends.find((entry) => entry.type === 'size');
    if (legend?.type !== 'size') throw new Error('no size legend');
    // Evenly spaced radii would key 26.4, rounded to 20. The bottom of the domain is zero.
    expect(legend.circles.map(({ value, radius }) => [value, radius])).toEqual([
      [100, expect.closeTo(circle(1257), 6)],
      [20, expect.closeTo(circle(28 + 0.2 * 1229), 6)],
    ]);
  });
});

describe('the size legend of tiny marks', () => {
  it('enlarges its circles on the area curve of the marks', () => {
    const size = { ...POP, scale: { range: [13, 314] }, sizeUnit: 'area' };
    const legend = draw('point', size).legends.find((entry) => entry.type === 'size');
    if (legend?.type !== 'size') throw new Error('no size legend');
    // Redrawn from 4 to 18 px: a value's share of the domain is its share of 16 to 324.
    expect(legend.circles.length).toBeGreaterThan(1);
    expect(legend.circles.map(({ radius }) => radius)).toEqual(
      legend.circles.map(({ value }) => expect.closeTo(Math.sqrt(16 + (value / 100) * 308), 6)),
    );
  });
});

describe('breakpoint overrides', () => {
  const areaBase = { ...POP, scale: { range: [100, 1100] }, sizeUnit: 'area' };
  const radiusBase = { ...POP, scale: { range: [4, 20] } };
  const compact = (size: object, patch: object) =>
    draw('point', size, { overrides: { compact: { encoding: { size: patch } } } }, COMPACT).marks;

  it('patch an area range with radii', () => {
    const expected = close({ a: 2, b: 2 + 8 * Math.sqrt(0.4), c: 10 });
    expect(radii(compact(areaBase, { scale: { range: [2, 10] } }))).toEqual(expected);
    expect(radii(compact(areaBase, { scale: { range: [2, 10] }, sizeUnit: 'radius' }))).toEqual(
      expected,
    );
  });

  it('patch a radius range with areas', () => {
    const patch = { scale: { range: [25, 225] }, sizeUnit: 'area' };
    expect(radii(compact(radiusBase, patch))).toEqual(
      close({ a: circle(25), b: circle(105), c: circle(225) }),
    );
    // The base keeps its own unit at other widths.
    const full = draw('point', radiusBase, {
      overrides: { compact: { encoding: { size: patch } } },
    });
    expect(radii(full.marks)).toEqual(close({ a: 4, b: 4 + 16 * Math.sqrt(0.4), c: 20 }));
  });

  it('read a field that replaces a constant in the unit of the patch', () => {
    const middle = 3 + 27 * Math.sqrt(0.4);
    expect(radii(compact({ value: 25, sizeUnit: 'area' }, POP))).toEqual(
      close({ a: 3, b: middle, c: 30 }),
    );
    expect(radii(compact({ value: 25 }, { ...POP, sizeUnit: 'area' }))).toEqual(
      close({ a: 3, b: Math.sqrt(365.4), c: 30 }),
    );
    // A patch that renames a base field keeps the unit of the base.
    expect(radii(compact(areaBase, { field: 'pop' }))).toEqual(
      close({ a: circle(100), b: circle(500), c: circle(1100) }),
    );
  });

  it('keep the base range and its curve when only the domain changes', () => {
    expect(radii(compact(areaBase, { scale: { domain: [0, 200] } }))).toEqual(
      close({ a: circle(100), b: circle(300), c: circle(600) }),
    );
  });
});

describe('composed charts', () => {
  const size = { ...POP, scale: { range: [100, 1100] }, sizeUnit: 'area' } as const;

  it('share one area scale across facet panels', () => {
    const facet = { field: 'group', type: 'nominal' } as const;
    const layout = compileChart(
      { mark: 'point', data: DATA, encoding: { ...XY, size, facet } },
      FULL,
    );
    expect(layout.facet!.panels.map((panel) => radii(panel.marks))).toEqual([
      close({ a: circle(100), b: circle(500) }),
      close({ c: circle(1100) }),
    ]);
  });

  it('share one area scale across layers, from the first authored range', () => {
    const later = [{ id: 'd', x: 2, y: 1, pop: 200 }];
    const layout = compileLayer(
      {
        encoding: XY,
        layer: [
          { mark: 'point', data: DATA, encoding: { size } },
          { mark: 'point', data: later, encoding: { size: { ...POP, sizeUnit: 'area' } } },
        ],
      },
      FULL,
    );
    expect(radii(layout.marks)).toEqual(
      close({ a: circle(100), b: circle(300), c: circle(600), d: circle(1100) }),
    );
  });

  it('convert a constant per layer', () => {
    const layout = compileLayer(
      {
        encoding: XY,
        layer: [
          { mark: { type: 'point', size: 100, sizeUnit: 'area' }, data: [DATA[0]] },
          { mark: { type: 'point', size: 8 }, data: [DATA[2]] },
        ],
      },
      FULL,
    );
    expect(radii(layout.marks)).toEqual(close({ a: circle(100), c: 8 }));
  });

  it('reserve layered sparkline padding for the drawn radius', () => {
    const area = (mark: object) =>
      compileLayer(
        {
          data: DATA,
          encoding: XY,
          display: 'sparkline',
          layer: [{ mark: 'line' }, { mark: { type: 'point', ...mark } as never }],
        },
        { width: 200, height: 60 },
      ).area;
    expect(area({ size: 314.1592653589793, sizeUnit: 'area' })).toEqual(area({ size: 10 }));
  });

  it('play each period on one area scale', () => {
    const spec = bubbleSpec();
    const encoding = {
      ...spec.encoding,
      size: {
        field: 'pop',
        type: 'quantitative',
        scale: { domain: [0, 12e6], range: [0, 1200] },
        sizeUnit: 'area',
      },
    };
    const playback = compileChartPlayback({ ...spec, encoding } as never, compileOptions);
    const drawn = Object.fromEntries(
      playback.marksAt(1).map(({ key, mark }) => [key, mark.type === 'point' && mark.r]),
    );
    const rows = bubbleRows().filter((row) => row.year === 2001);
    expect(drawn).toEqual(
      close(Object.fromEntries(rows.map((r) => [r.country, circle(Number(r.pop) / 1e4)]))),
    );
  });
});

describe('inspected specs', () => {
  const spec = {
    mark: 'point',
    data: DATA,
    encoding: { ...XY, size: { value: 25, sizeUnit: 'area' } },
  };

  it('expand to an authored document that still names the unit', () => {
    const expanded = expandSpecSugar(spec);
    expect(expanded.mark).toEqual({ type: 'point', size: 25, sizeUnit: 'area' });
    const copied = JSON.parse(JSON.stringify(expanded));
    expect(radii(compileChart(copied, FULL).marks)).toEqual(all(circle(25)));
  });

  it('normalize to radii', () => {
    expect(compile(spec).spec).toMatchObject({
      markDef: { type: 'point', size: expect.closeTo(2.8209479, 6) },
    });
  });
});
