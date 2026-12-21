/**
 * Bar charts with `encoding.time`: the mirrored pyramid and plain grouped and stacked bars,
 * driven through `compileChartPlayback` and compared with static compiles of single periods.
 */
import {
  type ChartSpec,
  type CompileOptions,
  type DataRow,
  estimateTextWidth,
  type Mark,
  type RectMark,
  type TextMarkLayout,
} from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import {
  JAPAN_AGE_GROUPS,
  japanPopulation,
} from '../../../../../examples/src/data/japan-population';
import { compileChart } from '../../compile';
import { compileChartPlayback } from '../chart-playback';
import type { ChartPlayback, FrameMark } from '../chart-types';
import { PERIOD_LABEL_KEY } from '../overlays';
import { compileOptions } from './chart-fixtures';

const YEARS = [2000, 2001, 2002];
const AGES = ['0-9', '10-19', '20+'];

/** Population by `sex|age` per year; `20+` has no rows in 2000, like a late-starting group. */
const PYRAMID: Record<string, Array<number | null>> = {
  'Male|0-9': [50, 40, 30],
  'Female|0-9': [48, 38, 28],
  'Male|10-19': [30, 45, 35],
  'Female|10-19': [31, 44, 36],
  'Male|20+': [null, 10, 60],
  'Female|20+': [null, 12, 70],
};

function pyramidRows(): DataRow[] {
  return Object.entries(PYRAMID).flatMap(([key, byYear]) => {
    const [sex, age] = key.split('|');
    return YEARS.flatMap((year, period) => {
      const pop = byYear[period];
      return pop === null ? [] : [{ sex, age, year, pop }];
    });
  });
}

function pyramidSpec(data: DataRow[] = pyramidRows(), ages: string[] = AGES): ChartSpec {
  return {
    mark: { type: 'bar', mirror: true },
    data,
    encoding: {
      y: { field: 'age', type: 'ordinal', sort: ages },
      x: { field: 'pop', type: 'quantitative', format: '~s' },
      color: { field: 'sex', type: 'nominal', sort: ['Male', 'Female'] },
      time: { field: 'year', type: 'temporal' },
    },
  } as ChartSpec;
}

/**
 * The spec without `time`, over one period's rows, with both axes pinned to the frozen
 * frame's domains (a static compile of 2000 alone would drop the empty `20+` row).
 */
function staticPeriodSpec(spec: ChartSpec, year: number, frozen: ChartPlayback): ChartSpec {
  const { time: _time, x, y, ...encoding } = spec.encoding as Record<string, object>;
  const { playback: _playback, ...rest } = spec;
  const domainOf = (channel: 'x' | 'y') => frozen.frame.scales[channel]?.scale.domain();
  return {
    ...rest,
    data: (spec.data as DataRow[]).filter((row) => row.year === year),
    encoding: {
      ...encoding,
      x: { ...x, scale: { domain: domainOf('x') } },
      y: { ...y, scale: { domain: domainOf('y') } },
    },
  } as unknown as ChartSpec;
}

function rectsByKey(marks: Array<Mark | FrameMark>): Map<string, RectMark> {
  const rects = new Map<string, RectMark>();
  for (const entry of marks) {
    const mark = 'mark' in entry ? entry.mark : entry;
    if (mark.type === 'rect' && mark.key) rects.set(mark.key, mark);
  }
  return rects;
}

function rectAt(playback: ChartPlayback, key: string, t: number): RectMark {
  const rect = rectsByKey(playback.marksAt(t)).get(key);
  if (!rect) throw new Error(`no rect for ${key} at t=${t}`);
  return rect;
}

function textMarks(marks: Mark[], prefix: string): TextMarkLayout[] {
  return marks.filter(
    (mark): mark is TextMarkLayout =>
      mark.type === 'textMark' && String(mark.key ?? '').startsWith(prefix),
  );
}

function xDomain(playback: ChartPlayback): number[] {
  return playback.frame.scales.x?.scale.domain().map(Number) ?? [];
}

it('freezes the priority ranking across periods even when sales rank the other way', () => {
  const spec = {
    mark: 'bar',
    data: [
      { region: 'A', year: 2000, sales: 80, priority: 3 },
      { region: 'B', year: 2000, sales: 20, priority: 2 },
      { region: 'A', year: 2001, sales: 90, priority: 1 },
      { region: 'B', year: 2001, sales: 10, priority: 8 },
    ],
    encoding: {
      y: { field: 'region', type: 'nominal', sort: { field: 'priority', order: 'descending' } },
      x: { field: 'sales', type: 'quantitative' },
      time: { field: 'year', type: 'temporal' },
    },
  } satisfies ChartSpec;
  const playback = compileChartPlayback(spec, compileOptions);
  expect(playback.frame.scales.y?.scale.domain()).toEqual(['B', 'A']);
  for (const t of [0, 1]) {
    const layout = compileChart(spec, { ...compileOptions, playbackT: t });
    expect(
      layout.marks
        .filter((m) => m.type === 'rect')
        .sort((a, b) => a.y - b.y)
        .map((m) => m.data.region),
    ).toEqual(['B', 'A']);
  }
});

describe('mirrored bars over time', () => {
  const playback = compileChartPlayback(pyramidSpec(), compileOptions);

  it('freezes one value scale over every period, so the axis never rescales', () => {
    const [low, high] = xDomain(playback);
    expect(low).toBe(0);
    expect(high).toBeGreaterThanOrEqual(70);
    const pixelsPerPerson = (key: string, period: number) =>
      rectAt(playback, key, period).width / Number(PYRAMID[key][period]);
    const reference = pixelsPerPerson('Male|0-9', 0);
    for (const [key, period] of [
      ['Female|0-9', 0],
      ['Male|10-19', 1],
      ['Female|20+', 2],
    ] as const) {
      expect(pixelsPerPerson(key, period)).toBeCloseTo(reference, 6);
    }
  });

  it('splits the plot into two halves of equal width around the gutter', () => {
    const area = playback.frame.chartArea;
    const [leftEdge, rightEdge] = ['Male|0-9', 'Female|0-9']
      .map((key) => Number(rectAt(playback, key, 0).baseline))
      .sort((a, b) => a - b);
    expect(rightEdge).toBeGreaterThan(leftEdge);
    const leftHalf = Math.abs(leftEdge - area.x);
    const rightHalf = Math.abs(area.x + area.width - rightEdge);
    expect(leftHalf).toBeCloseTo(rightHalf, 6);
  });

  it('draws each period at the lengths and rows of a static compile of its rows', () => {
    YEARS.forEach((year, period) => {
      const expected = rectsByKey(
        compileChart(staticPeriodSpec(pyramidSpec(), year, playback), compileOptions).marks,
      );
      for (const [key, rect] of expected) {
        const drawn = rectAt(playback, key, period);
        expect(drawn.width).toBeCloseTo(rect.width, 6);
        expect(drawn.y).toBeCloseTo(rect.y, 6);
        expect(drawn.height).toBeCloseTo(rect.height, 6);
      }
    });
  });

  // Frame rows arrive in sorted key order (Female first), so this holds only because the
  // mirror takes its sides from the color domain rather than row order.
  it('keeps each color on its own half, Male left as sorted, like the static chart', () => {
    YEARS.forEach((year, period) => {
      const expected = rectsByKey(
        compileChart(staticPeriodSpec(pyramidSpec(), year, playback), compileOptions).marks,
      );
      for (const [key, rect] of expected) {
        const drawn = rectAt(playback, key, period);
        expect(drawn.x).toBeCloseTo(rect.x, 6);
        expect(drawn.fill).toBe(rect.fill);
      }
    });
  });

  it('moves interpolated bars between their lengths at the periods either side', () => {
    for (const key of ['Male|0-9', 'Female|10-19', 'Female|20+']) {
      const before = rectAt(playback, key, 1).width;
      const after = rectAt(playback, key, 2).width;
      const between = rectAt(playback, key, 1.5).width;
      expect(between).toBeGreaterThan(Math.min(before, after));
      expect(between).toBeLessThan(Math.max(before, after));
    }
  });

  it('carries value labels at the outer end of their bar in every frame', () => {
    for (const t of [0, 0.5, 2]) {
      for (const rect of rectsByKey(playback.marksAt(t)).values()) {
        if (!rect.label) continue;
        const outerEnd = rect.label.style.textAnchor === 'end' ? rect.x : rect.x + rect.width;
        expect(Math.abs(rect.label.x - outerEnd)).toBeLessThan(10);
        expect(rect.label.y).toBeCloseTo(rect.y + rect.height / 2, 6);
      }
    }
  });

  it('fades a group in when it first has rows', () => {
    const presence = (key: string, t: number) =>
      playback.marksAt(t).find((entry) => entry.key === key)?.presence;
    expect(presence('Male|20+', 0)).toBe(0);
    expect(presence('Male|20+', 0.75)).toBeGreaterThan(0);
    expect(presence('Male|20+', 0.75)).toBeLessThan(1);
    expect(presence('Male|20+', 1)).toBe(1);
    expect(presence('Male|0-9', 0)).toBe(1);
  });

  it('describes a frame in bars, counting the bars present at the period reached', () => {
    expect(playback.describe(0.6)).toBe('2000: 4 of 6 bars shown.');
  });

  it('keeps the gutter category labels and the half labels in the base layout', () => {
    const expected = compileChart(staticPeriodSpec(pyramidSpec(), 2002, playback), compileOptions);
    for (const prefix of ['oc-mirror-category|', 'oc-mirror-half|']) {
      const want = textMarks(expected.marks, prefix).map(({ key, text, x, y }) => ({
        key,
        text,
        x,
        y,
      }));
      const got = textMarks(playback.base.marks, prefix).map(({ key, text, x, y }) => ({
        key,
        text,
        x,
        y,
      }));
      expect(want.length).toBeGreaterThan(0);
      expect(got).toEqual(want);
    }
  });

  // The mirror sizes its gutter from measured text, as the frozen axis ticks were placed.
  it('puts the bars’ inner edges on the frozen axis zero ticks when text is measured', () => {
    const measured: CompileOptions = {
      ...compileOptions,
      measureText: (text, fontSize) => ({ width: text.length * fontSize * 0.9, height: fontSize }),
    };
    const measuredPlayback = compileChartPlayback(pyramidSpec(), measured);
    const zeroTicks = (measuredPlayback.frame.layout.axes.x?.ticks ?? [])
      .filter(({ value }) => Number(value) === 0)
      .map(({ position }) => position);
    const edges = [
      rectAt(measuredPlayback, 'Male|0-9', 1).baseline,
      rectAt(measuredPlayback, 'Female|0-9', 1).baseline,
    ].sort((a, b) => Number(a) - Number(b));
    expect(zeroTicks).toHaveLength(2);
    expect(edges[0]).toBeCloseTo(zeroTicks[0], 6);
    expect(edges[1]).toBeCloseTo(zeroTicks[1], 6);
  });

  it('puts the period label in the plot’s upper right, below the half labels', () => {
    const area = playback.frame.chartArea;
    const label = playback.overlaysAt(1).find(({ key }) => key === PERIOD_LABEL_KEY);
    if (!label || label.mark.type !== 'textMark') throw new Error('no period label');
    const { mark } = label;
    expect(mark.text).toBe('2001');
    expect(mark.textAnchor).toBe('end');
    expect(mark.dominantBaseline).toBe('hanging');
    expect(mark.x).toBeGreaterThan(area.x + area.width / 2);
    expect(mark.x).toBeLessThanOrEqual(area.x + area.width);
    // Half labels sit on a baseline above the plot's top edge; a hanging label starting
    // inside the plot can't reach them.
    expect(mark.y).toBeGreaterThan(area.y);
    expect(mark.y + mark.fontSize).toBeLessThan(area.y + area.height / 2);
  });
});

describe('the Japan pyramid, 1950 to 2100', () => {
  const playback = compileChartPlayback(
    pyramidSpec(japanPopulation.data, [...JAPAN_AGE_GROUPS].reverse()),
    compileOptions,
  );
  const rows = japanPopulation.data;

  it('plays every five-year period with all 42 bars drawn throughout', () => {
    expect(playback.periodLabels[0]).toBe('1950');
    expect(playback.periodLabels.at(-1)).toBe('2100');
    expect(playback.periods).toHaveLength(31);
    for (const t of [0, 15, 30]) expect(playback.marksAt(t)).toHaveLength(42);
  });

  it('sizes the axis for the largest group in any year', () => {
    const largest = Math.max(...rows.map((row) => row.pop));
    const [, high] = xDomain(playback);
    expect(high).toBeGreaterThanOrEqual(largest);
    const pixelsPer = (sex: string, age: string, period: number) => {
      const row = rows.find(
        (candidate) =>
          candidate.sex === sex &&
          candidate.age === age &&
          candidate.year === Number(playback.periods[period].value),
      );
      return rectAt(playback, `${sex}|${age}`, period).width / Number(row?.pop);
    };
    expect(pixelsPer('Male', '0-4', 30)).toBeCloseTo(pixelsPer('Male', '0-4', 0), 6);
    expect(pixelsPer('Female', '70-74', 15)).toBeCloseTo(pixelsPer('Male', '0-4', 0), 6);
  });

  it('shrinks the period label on a phone so no bar or value label in any year reaches it', () => {
    const narrow = compileChartPlayback(pyramidSpec(rows, [...JAPAN_AGE_GROUPS].reverse()), {
      ...compileOptions,
      width: 360,
      height: 600,
    });
    const labelAt = (run: ChartPlayback, t: number) => {
      const found = run.overlaysAt(t).find(({ key }) => key === PERIOD_LABEL_KEY)?.mark;
      if (found?.type !== 'textMark') throw new Error('no period label');
      return found;
    };
    const label = labelAt(narrow, 0);
    expect(label.fontSize).toBeLessThan(labelAt(playback, 0).fontSize);
    const weight = narrow.frame.theme.fonts.weights.bold;
    const labelLeft = label.x - estimateTextWidth('2100', label.fontSize, weight);
    const labelBottom = label.y + label.fontSize * 0.8;
    // Bars level with the label in some year, so the clearance check below has rows to check.
    let barsBesideLabel = 0;
    for (let period = 0; period < narrow.periods.length; period++) {
      for (const { mark } of narrow.marksAt(period)) {
        if (mark.type !== 'rect') continue;
        if (mark.y < labelBottom) {
          barsBesideLabel++;
          expect(mark.x + mark.width).toBeLessThanOrEqual(labelLeft);
        }
        const value = mark.label;
        if (!value?.visible || value.style.textAnchor === 'end') continue;
        const { fontSize, fontWeight, dominantBaseline } = value.style;
        const valueTop =
          dominantBaseline === 'central' ? value.y - fontSize / 2 : value.y - fontSize;
        if (valueTop >= labelBottom) continue;
        expect(value.x + estimateTextWidth(value.text, fontSize, fontWeight)).toBeLessThanOrEqual(
          labelLeft,
        );
      }
    }
    expect(barsBesideLabel).toBeGreaterThan(0);
  });

  it('stacks the oldest group on top and the youngest at the bottom', () => {
    expect(rectAt(playback, 'Male|100+', 15).y).toBeLessThan(rectAt(playback, 'Male|0-4', 15).y);
  });
});

describe('grouped and stacked bars over time', () => {
  /** Sales by `team|quarter` per year. */
  const SALES: Record<string, number[]> = {
    'A|Q1': [10, 20],
    'B|Q1': [30, 5],
    'A|Q2': [15, 15],
    'B|Q2': [5, 40],
  };
  const rows = Object.entries(SALES).flatMap(([key, byYear]) => {
    const [team, quarter] = key.split('|');
    return byYear.map((sales, period) => ({ team, quarter, year: 2000 + period, sales }));
  });

  function columnSpec(stack: boolean): ChartSpec {
    return {
      mark: 'bar',
      data: rows,
      encoding: {
        x: { field: 'quarter', type: 'nominal' },
        y: { field: 'sales', type: 'quantitative', stack },
        color: { field: 'team', type: 'nominal' },
        time: { field: 'year', type: 'temporal' },
      },
    } as ChartSpec;
  }

  it('draws grouped columns at their own period values on one frozen scale', () => {
    const playback = compileChartPlayback(columnSpec(false), compileOptions);
    const y = playback.frame.scales.y?.scale as (value: number) => number;
    for (const t of [0, 1]) {
      for (const [key, byYear] of Object.entries(SALES)) {
        expect(rectAt(playback, key, t).height).toBeCloseTo(y(0) - y(byYear[t]), 6);
      }
    }
  });

  it('restacks every frame, so each segment sits on the frame’s own stack', () => {
    const playback = compileChartPlayback(columnSpec(true), compileOptions);
    for (const t of [0, 0.25, 0.5, 1]) {
      for (const quarter of ['Q1', 'Q2']) {
        const bottom = rectAt(playback, `A|${quarter}`, t);
        const top = rectAt(playback, `B|${quarter}`, t);
        expect(top.y + top.height).toBeCloseTo(bottom.y, 6);
      }
    }
    const y = playback.frame.scales.y?.scale as (value: number) => number;
    const q2Top = rectAt(playback, 'B|Q2', 0.5);
    expect(q2Top.y).toBeCloseTo(y(15 + 22.5), 6);
  });

  // All periods stacked together would give Q1 10+20+30+5 = 65; the tallest single-period
  // stack is Q2 in 2001, 15+40 = 55.
  it('sizes a stacked axis for the tallest stack in any one period', () => {
    const playback = compileChartPlayback(columnSpec(true), compileOptions);
    const [, high] = playback.frame.scales.y?.scale.domain().map(Number) ?? [];
    expect(high).toBeGreaterThanOrEqual(55);
    expect(high).toBeLessThan(65);
  });

  it('puts the period label in the upper right corner, not behind the bars', () => {
    const playback = compileChartPlayback(columnSpec(false), compileOptions);
    const label = playback.overlaysAt(0).find(({ key }) => key === PERIOD_LABEL_KEY)?.mark;
    if (label?.type !== 'textMark') throw new Error('no period label');
    expect(label.textAnchor).toBe('end');
    expect(label.dominantBaseline).toBe('hanging');
  });
});

describe('bars that stack by default over time', () => {
  type Orient = 'horizontal' | 'vertical';
  const COUNTRIES = [
    ['US', 'Americas'],
    ['Brazil', 'Americas'],
    ['France', 'Europe'],
    ['Japan', 'Asia'],
  ];
  const PERIODS = [2000, 2001, 2002, 2003, 2004, 2005];
  /** Each country keeps one region, so no band holds two rows in any one period. */
  const countryRows = COUNTRIES.flatMap(([country, region], c) =>
    PERIODS.map((year, y) => ({ country, region, year, value: 50 + 10 * c + y })),
  );

  function countrySpec(orient: Orient, color: boolean, data: DataRow[] = countryRows): ChartSpec {
    const band = { field: 'country', type: 'nominal' };
    const value = { field: 'value', type: 'quantitative' };
    return {
      mark: 'bar',
      data,
      encoding: {
        ...(orient === 'horizontal' ? { x: value, y: band } : { x: band, y: value }),
        ...(color ? { color: { field: 'region', type: 'nominal' } } : {}),
        time: { field: 'year', type: 'ordinal' },
      },
    } as ChartSpec;
  }

  const valueChannel = (orient: Orient) => (orient === 'horizontal' ? 'x' : 'y');
  const domainOf = (playback: ChartPlayback, orient: Orient) =>
    playback.frame.scales[valueChannel(orient)]?.scale.domain().map(Number) ?? [];
  const lengthOf = (rect: RectMark, orient: Orient) =>
    orient === 'horizontal' ? rect.width : rect.height;
  const plotLength = ({ frame }: ChartPlayback, orient: Orient) =>
    orient === 'horizontal' ? frame.chartArea.width : frame.chartArea.height;

  it.each([
    'horizontal',
    'vertical',
  ] as const)('%s bars colored by region keep the axis and lengths of uncolored bars', (orient) => {
    const colored = compileChartPlayback(countrySpec(orient, true), compileOptions);
    const plain = compileChartPlayback(countrySpec(orient, false), compileOptions);
    // Japan's 85 in 2005 is the largest value; six periods summed would reach 525.
    expect(domainOf(colored, orient)).toEqual([0, 90]);
    expect(domainOf(plain, orient)).toEqual([0, 90]);
    expect(colored.periods.map(({ value }) => value)).toEqual(PERIODS);
    expect([...colored.keys].sort()).toEqual([
      'Americas|Brazil',
      'Americas|US',
      'Asia|Japan',
      'Europe|France',
    ]);
    expect(colored.frame.scales.color?.scale.domain()).toEqual(['Americas', 'Asia', 'Europe']);
    const fills = rectsByKey(compileChart(countrySpec(orient, true), compileOptions).marks);
    const scale = colored.frame.scales[valueChannel(orient)]?.scale as (value: number) => number;
    for (const t of PERIODS.keys()) {
      for (const [c, [country, region]] of COUNTRIES.entries()) {
        const rect = rectAt(colored, `${region}|${country}`, t);
        expect(rect.stackGroup).toBeUndefined();
        expect(rect.fill).toBe(fills.get(`${region}|${country}`)?.fill);
        expect(lengthOf(rect, orient)).toBeCloseTo(Math.abs(scale(50 + 10 * c + t) - scale(0)), 6);
        // The legend takes height from colored columns, so compare shares of the plot.
        expect(
          lengthOf(rectAt(plain, `|${country}`, t), orient) / plotLength(plain, orient),
        ).toBeCloseTo(lengthOf(rect, orient) / plotLength(colored, orient), 6);
      }
    }
  });

  it.each([
    'horizontal',
    'vertical',
  ] as const)('%s bars whose color changes between periods are never stacked with themselves', (orient) => {
    // The US moves from Americas to Europe in 2003; it still draws one bar per period.
    const moving = countryRows.map((row) =>
      row.country === 'US' && (row.year as number) >= 2003 ? { ...row, region: 'Europe' } : row,
    );
    const playback = compileChartPlayback(countrySpec(orient, true, moving), compileOptions);
    expect(domainOf(playback, orient)).toEqual([0, 90]);
    expect([...playback.keys].sort()).toEqual([
      'Americas|Brazil',
      'Americas|US',
      'Asia|Japan',
      'Europe|France',
      'Europe|US',
    ]);
  });

  /** Sales by `team|quarter` per year: Q1 stacks to 40 then 25, Q2 to 20 then 55. */
  const SALES: Record<string, number[]> = {
    'A|Q1': [10, 20],
    'B|Q1': [30, 5],
    'A|Q2': [15, 15],
    'B|Q2': [5, 40],
  };
  const salesRows = Object.entries(SALES).flatMap(([key, byYear]) => {
    const [team, quarter] = key.split('|');
    return byYear.map((sales, period) => ({ team, quarter, year: 2000 + period, sales }));
  });

  function salesSpec(orient: Orient, stack?: unknown): ChartSpec {
    const band = { field: 'quarter', type: 'nominal' };
    const value = {
      field: 'sales',
      type: 'quantitative',
      ...(stack === undefined ? {} : { stack }),
    };
    return {
      mark: 'bar',
      data: salesRows,
      encoding: {
        ...(orient === 'horizontal' ? { x: value, y: band } : { x: band, y: value }),
        color: { field: 'team', type: 'nominal' },
        time: { field: 'year', type: 'temporal' },
      },
    } as ChartSpec;
  }

  it.each([
    'horizontal',
    'vertical',
  ] as const)('%s default stacks size the axis for the tallest stack in one period', (orient) => {
    const playback = compileChartPlayback(salesSpec(orient), compileOptions);
    const explicit = compileChartPlayback(salesSpec(orient, true), compileOptions);
    // Q2 in 2001 stacks to 15+40 = 55; all periods stacked together would give Q1 65.
    expect(domainOf(playback, orient)).toEqual([0, 55]);
    expect(domainOf(explicit, orient)).toEqual([0, 55]);
    const scale = playback.frame.scales[valueChannel(orient)]?.scale as (value: number) => number;
    for (const t of [0, 1]) {
      for (const quarter of ['Q1', 'Q2']) {
        const a = rectAt(playback, `A|${quarter}`, t);
        const b = rectAt(playback, `B|${quarter}`, t);
        expect(a.stackGroup).toBe(quarter);
        expect(b.stackGroup).toBe(quarter);
        const total = SALES[`A|${quarter}`][t] + SALES[`B|${quarter}`][t];
        expect(lengthOf(a, orient) + lengthOf(b, orient)).toBeCloseTo(
          Math.abs(scale(total) - scale(0)),
          6,
        );
      }
    }
  });
});

describe('bars with encoding.key, which bars ignore', () => {
  const IGNORED_KEY =
    '[openchart] encoding.key is ignored on bars: bars are matched across data updates and periods by color and category.';
  /** Sales per region in 2000 and 2001. */
  const SALES: Record<string, number[]> = { East: [10, 30], North: [20, 25], South: [40, 15] };
  const REGIONS = Object.keys(SALES);
  const salesRows = REGIONS.flatMap((region) =>
    SALES[region].map((sales, period) => ({ region, year: 2000 + period, sales })),
  );
  /** Sales by `team|quarter` per year, drawn as grouped columns. */
  const TEAMS: Record<string, number[]> = {
    'A|Q1': [10, 20],
    'B|Q1': [30, 5],
    'A|Q2': [15, 15],
    'B|Q2': [5, 40],
  };
  const teamRows = Object.entries(TEAMS).flatMap(([key, byYear]) => {
    const [team, quarter] = key.split('|');
    return byYear.map((sales, period) => ({ team, quarter, year: 2000 + period, sales }));
  });

  function barSpec(key?: string): ChartSpec {
    const type = key === 'sales' ? 'quantitative' : 'nominal';
    return {
      mark: 'bar',
      data: salesRows,
      encoding: {
        y: { field: 'region', type: 'nominal' },
        x: { field: 'sales', type: 'quantitative' },
        ...(key ? { key: { field: key, type } } : {}),
        time: { field: 'year', type: 'temporal' },
      },
    } as ChartSpec;
  }

  function groupedSpec(key?: string): ChartSpec {
    return {
      mark: 'bar',
      data: teamRows,
      encoding: {
        x: { field: 'quarter', type: 'nominal' },
        y: { field: 'sales', type: 'quantitative' },
        color: { field: 'team', type: 'nominal' },
        ...(key ? { key: { field: key, type: 'nominal' } } : {}),
        time: { field: 'year', type: 'temporal' },
      },
    } as ChartSpec;
  }

  function compileBoth(spec: ChartSpec) {
    const playbackWarnings: string[] = [];
    const chartWarnings: string[] = [];
    const playback = compileChartPlayback(spec, {
      ...compileOptions,
      onWarn: (message) => playbackWarnings.push(message),
    });
    const chart = compileChart(spec, {
      ...compileOptions,
      onWarn: (message) => chartWarnings.push(message),
    });
    return { playback, chart, playbackWarnings, chartWarnings };
  }

  const labelText = (rect: RectMark) => (rect.label?.visible ? rect.label.text : undefined);

  it.each([
    'region',
    'sales',
  ])('draws every bar in its own row at its value when the key is %s', (key) => {
    const { playback, chart, playbackWarnings, chartWarnings } = compileBoth(barSpec(key));
    expect(playbackWarnings).toEqual([IGNORED_KEY]);
    expect(playback.warnings).toEqual([IGNORED_KEY]);
    expect(chartWarnings).toEqual([IGNORED_KEY]);
    expect([...playback.keys].sort()).toEqual(['|East', '|North', '|South']);

    const x = playback.frame.scales.x?.scale as (value: number) => number;
    const y = playback.frame.scales.y?.scale as ((value: string) => number) & {
      domain(): string[];
    };
    expect([...y.domain()].sort()).toEqual(REGIONS);
    for (const t of [0, 1]) {
      for (const region of REGIONS) {
        const rect = rectAt(playback, `|${region}`, t);
        expect(rect.data.region).toBe(region);
        expect(rect.y).toBeCloseTo(y(region), 6);
        expect(rect.width).toBeCloseTo(x(SALES[region][t]) - x(0), 6);
        expect(labelText(rect)).toBe(String(SALES[region][t]));
      }
    }

    const finalBars = rectsByKey(chart.marks);
    expect([...finalBars.keys()].sort()).toEqual(['|East', '|North', '|South']);
    for (const region of REGIONS) {
      const bar = finalBars.get(`|${region}`)!;
      expect(bar.data.region).toBe(region);
      expect(bar.y).toBeCloseTo(y(region), 6);
      expect(bar.width).toBeCloseTo(x(SALES[region][1]) - x(0), 6);
      expect(labelText(bar)).toBe(String(SALES[region][1]));
    }
    // Ignored means ignored: the same marks as without the key.
    const unkeyed = compileBoth(barSpec());
    expect(unkeyed.chartWarnings).toEqual([]);
    expect(chart.marks).toEqual(unkeyed.chart.marks);
    for (const t of [0, 0.5, 1]) expect(playback.marksAt(t)).toEqual(unkeyed.playback.marksAt(t));
  });

  it.each([
    'team',
    'quarter',
  ])('keeps grouped columns in their quarter and team color when the key is %s', (key) => {
    const { playback, chart, playbackWarnings, chartWarnings } = compileBoth(groupedSpec(key));
    expect(playbackWarnings).toEqual([IGNORED_KEY]);
    expect(chartWarnings).toEqual([IGNORED_KEY]);
    expect([...playback.keys].sort()).toEqual(Object.keys(TEAMS).sort());

    const legend = chart.legend;
    if (!('entries' in legend)) throw new Error('no categorical legend');
    expect(legend.entries.map(({ label }) => label)).toEqual(['A', 'B']);
    const teamColor = new Map(legend.entries.map(({ label, color }) => [label, color]));
    const y = playback.frame.scales.y?.scale as (value: number) => number;
    const x = playback.frame.scales.x?.scale as ((value: string) => number) & {
      domain(): string[];
      bandwidth(): number;
    };
    expect([...x.domain()].sort()).toEqual(['Q1', 'Q2']);
    const inQuarter = (rect: RectMark, quarter: string) => {
      expect(rect.x).toBeGreaterThanOrEqual(x(quarter));
      expect(rect.x + rect.width).toBeLessThanOrEqual(x(quarter) + x.bandwidth() + 1e-6);
    };
    const finalBars = rectsByKey(chart.marks);
    expect([...finalBars.keys()].sort()).toEqual(Object.keys(TEAMS).sort());
    for (const [key, byYear] of Object.entries(TEAMS)) {
      const [team, quarter] = key.split('|');
      for (const t of [0, 1]) {
        const rect = rectAt(playback, key, t);
        expect(rect.data).toMatchObject({ team, quarter });
        expect(rect.fill).toBe(teamColor.get(team));
        expect(rect.height).toBeCloseTo(y(0) - y(byYear[t]), 6);
        inQuarter(rect, quarter);
        expect(labelText(rect)).toBe(String(byYear[t]));
      }
      const bar = finalBars.get(key)!;
      expect(bar.fill).toBe(teamColor.get(team));
      inQuarter(bar, quarter);
      expect(bar.height).toBeCloseTo(y(0) - y(byYear[1]), 6);
      expect(labelText(bar)).toBe(String(byYear[1]));
    }
    const unkeyed = compileBoth(groupedSpec());
    expect(chart.marks).toEqual(unkeyed.chart.marks);
    expect(chart.legend).toEqual(unkeyed.chart.legend);
    for (const t of [0, 0.5, 1]) expect(playback.marksAt(t)).toEqual(unkeyed.playback.marksAt(t));
  });
});
