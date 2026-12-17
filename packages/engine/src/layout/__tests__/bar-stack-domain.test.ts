import type { ChartLayout, ChartSpec, DataRow, EncodingChannel } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { compileChart } from '../../compile';
import { normalizeChartFamilySpec } from '../../compiler/normalize';
import { computeScales } from '../scales';

type Orient = 'horizontal' | 'vertical';

// Each item splits into parts a = 30 + i and b = 50 - i: every stack totals 80, no part exceeds 50.
const rows: DataRow[] = Array.from({ length: 14 }, (_, i) => [
  { category: `Item ${i}`, part: 'a', value: 30 + i },
  { category: `Item ${i}`, part: 'b', value: 50 - i },
]).flat();

// Odd items turn part b negative: their stacks skip it, while even items still stack to 80.
const signed = rows.map((row, i) =>
  row.part === 'b' && i % 4 === 3 ? { ...row, value: -(row.value as number) } : row,
);

interface Options {
  band?: Partial<EncodingChannel>;
  value?: Partial<EncodingChannel>;
  color?: ChartSpec['encoding']['color'] | null;
  data?: DataRow[];
  mark?: ChartSpec['mark'];
  display?: ChartSpec['display'];
}

function spec(orient: Orient, options: Options = {}): ChartSpec {
  const band = { field: 'category', type: 'nominal', ...options.band } as EncodingChannel;
  const value = { field: 'value', type: 'quantitative', ...options.value } as EncodingChannel;
  const color =
    options.color === null ? undefined : (options.color ?? { field: 'part', type: 'nominal' });
  return {
    mark: options.mark ?? 'bar',
    data: options.data ?? rows,
    encoding: {
      ...(orient === 'horizontal' ? { x: value, y: band } : { x: band, y: value }),
      ...(color ? { color } : {}),
    },
    ...(options.display ? { display: options.display } : {}),
  } as ChartSpec;
}

const area = { x: 20, y: 30, width: 500, height: 300 };
function valueDomain(orient: Orient, source: ChartSpec): number[] {
  const normalized = normalizeChartFamilySpec(source, []);
  const scales = computeScales(normalized, area, normalized.data);
  return (orient === 'horizontal' ? scales.x : scales.y)!.scale.domain().map(Number);
}

const sweep = (['horizontal', 'vertical'] as const).flatMap((orient) =>
  (['nominal', 'ordinal'] as const).flatMap((type) =>
    [330, 360, 680].flatMap((width) =>
      [12, 14].map((axisTick) => ({ orient, type, width, axisTick })),
    ),
  ),
);

describe('bars that stack a categorical color by default size their value scale to the stacks', () => {
  it.each(
    sweep,
  )('$orient $type bars at $width px, axisTick $axisTick fill the plot without leaving it', ({
    orient,
    type,
    width,
    axisTick,
  }) => {
    const layout = compileChart(spec(orient, { band: { type } }), {
      width,
      height: orient === 'horizontal' ? 160 : 300,
      theme: { fonts: { sizes: { axisTick } } },
    });
    const plot = layout.area;
    const rects = layout.marks.filter((mark) => mark.type === 'rect');
    expect(rects).toHaveLength(28);
    expect(new Set(rects.map((mark) => mark.stackGroup)).size).toBe(14);

    const stacks = new Map<string, { start: number; end: number }>();
    for (const mark of rects) {
      const [start, end] =
        orient === 'horizontal' ? [mark.x, mark.x + mark.width] : [mark.y + mark.height, mark.y];
      const stack = stacks.get(mark.stackGroup!);
      stacks.set(
        mark.stackGroup!,
        orient === 'horizontal'
          ? { start: Math.min(stack?.start ?? start, start), end: Math.max(stack?.end ?? end, end) }
          : {
              start: Math.max(stack?.start ?? start, start),
              end: Math.min(stack?.end ?? end, end),
            },
      );
    }
    // Every stack totals 80, the top of the scale: it runs from the baseline edge to the far edge.
    const [baseline, far] =
      orient === 'horizontal' ? [plot.x, plot.x + plot.width] : [plot.y + plot.height, plot.y];
    for (const { start, end } of stacks.values()) {
      expect(start).toBeCloseTo(baseline, 6);
      expect(end).toBeCloseTo(far, 6);
    }
  });

  it.each<[string, Orient, Options, number[]]>([
    ['horizontal default stack', 'horizontal', {}, [0, 80]],
    ['vertical default stack', 'vertical', {}, [0, 80]],
    ['horizontal ordinal default stack', 'horizontal', { band: { type: 'ordinal' } }, [0, 80]],
    ['vertical ordinal default stack', 'vertical', { band: { type: 'ordinal' } }, [0, 80]],
    [
      'signed parts stack only their positive values and keep the negatives in range',
      'horizontal',
      { data: signed },
      [-50, 80],
    ],
    [
      'signed vertical parts stack only their positive values',
      'vertical',
      { data: signed },
      [-50, 80],
    ],
    [
      'an explicit domain wins over the stack',
      'horizontal',
      { value: { scale: { domain: [0, 60] } } },
      [0, 60],
    ],
    [
      'an explicit vertical domain wins over the stack',
      'vertical',
      { value: { scale: { domain: [0, 60] } } },
      [0, 60],
    ],
    ['explicit zero stack', 'horizontal', { value: { stack: 'zero' } }, [0, 80]],
    ['explicit vertical zero stack', 'vertical', { value: { stack: 'zero' } }, [0, 80]],
    ['normalized stack', 'horizontal', { value: { stack: 'normalize' } }, [0, 1]],
    ['centered stack', 'vertical', { value: { stack: 'center' } }, [-40, 40]],
    ['grouped with stack null', 'horizontal', { value: { stack: null } }, [0, 50]],
    ['grouped with stack false', 'vertical', { value: { stack: false } }, [0, 50]],
    ['one row per band', 'horizontal', { data: rows.filter((row) => row.part === 'b') }, [0, 50]],
    [
      'one row per vertical band',
      'vertical',
      { data: rows.filter((row) => row.part === 'b') },
      [0, 50],
    ],
    ['no color', 'horizontal', { color: null }, [0, 50]],
    [
      'a quantitative color shades bars without stacking them',
      'vertical',
      { color: { field: 'value', type: 'quantitative' } },
      [0, 50],
    ],
  ])('%s', (_name, orient, options, expected) => {
    expect(valueDomain(orient, spec(orient, options))).toEqual(expected);
  });

  it('mirrored bars keep both sides on the largest single value', () => {
    const mirrored = spec('horizontal', { mark: { type: 'bar', mirror: true } });
    expect(valueDomain('horizontal', mirrored)).toEqual([0, 50]);
  });

  it('a colored sparkline keeps the zero baseline only when its bands stack', () => {
    const sparkline = (data: DataRow[]) => spec('vertical', { data, display: 'sparkline' });
    expect(valueDomain('vertical', sparkline(rows))).toEqual([0, 80]);
    expect(valueDomain('vertical', sparkline(rows.filter((row) => row.part === 'b')))).toEqual([
      37, 50,
    ]);
  });
});

describe('bars stack only the rows one facet panel or playback period draws', () => {
  // Each region stacks parts a and b in both years: North to 50, South to 80, East to 20.
  // Summed across the three panels a year would reach 150.
  const PARTS: Record<string, [number, number]> = {
    North: [30, 20],
    South: [45, 35],
    East: [12, 8],
  };
  const regionRows: DataRow[] = Object.entries(PARTS).flatMap(([region, [a, b]]) =>
    ['y2020', 'y2021'].flatMap((year) => [
      { region, year, part: 'a', value: a },
      { region, year, part: 'b', value: b },
    ]),
  );

  /** Row facets for horizontal bars, column facets for vertical: the value axis is shared. */
  function facetSpec(orient: Orient, options: Options = {}, independent = false): ChartSpec {
    const base = spec(orient, { data: regionRows, ...options, band: { field: 'year' } });
    const valueAxis = orient === 'horizontal' ? 'x' : 'y';
    return {
      ...base,
      encoding: {
        ...base.encoding,
        [orient === 'horizontal' ? 'row' : 'column']: { field: 'region', type: 'nominal' },
      },
      ...(independent ? { resolve: { scale: { [valueAxis]: 'independent' } } } : {}),
    } as ChartSpec;
  }

  /** How far each panel's longest stack or bar reaches across its plot, by panel. */
  function reachByPanel(layout: ChartLayout, orient: Orient): Record<string, number> {
    const reach: Record<string, number> = {};
    for (const panel of layout.facet!.panels) {
      const { x, y, width, height } = panel.area;
      const ends = panel.marks
        .filter((mark) => mark.type === 'rect')
        .map((mark) => (orient === 'horizontal' ? mark.x + mark.width - x : y + height - mark.y));
      reach[panel.key] = Math.max(...ends) / (orient === 'horizontal' ? width : height);
    }
    return reach;
  }

  function stackGroupsByPanel(layout: ChartLayout): Record<string, number> {
    return Object.fromEntries(
      layout.facet!.panels.map((panel) => [
        panel.key,
        new Set(
          panel.marks.flatMap((mark) => (mark.type === 'rect' ? (mark.stackGroup ?? []) : [])),
        ).size,
      ]),
    );
  }

  // One scale up to South's 80 for every panel: each stack reaches its own total over 80.
  const shared = { North: 50 / 80, South: 80 / 80, East: 20 / 80 };

  it.each(
    sweep.filter(({ type }) => type === 'nominal'),
  )('$orient default stacks share a scale for the largest one-panel stack at $width px, axisTick $axisTick', ({
    orient,
    width,
    axisTick,
  }) => {
    const layout = compileChart(facetSpec(orient), {
      width,
      height: 600,
      theme: { fonts: { sizes: { axisTick } } },
    });
    expect(stackGroupsByPanel(layout)).toEqual({ North: 2, South: 2, East: 2 });
    for (const [region, reach] of Object.entries(reachByPanel(layout, orient))) {
      expect(reach, region).toBeCloseTo(shared[region as keyof typeof shared], 6);
    }
  });

  it.each([
    ['horizontal', 'zero'],
    ['vertical', 'zero'],
    ['horizontal', true],
    ['vertical', true],
  ] as const)('%s explicit %s stacks share the one-panel scale too', (orient, stack) => {
    const layout = compileChart(facetSpec(orient, { value: { stack } }), {
      width: 680,
      height: 600,
    });
    expect(stackGroupsByPanel(layout)).toEqual({ North: 2, South: 2, East: 2 });
    for (const [region, reach] of Object.entries(reachByPanel(layout, orient))) {
      expect(reach, region).toBeCloseTo(shared[region as keyof typeof shared], 6);
    }
  });

  it.each([
    'horizontal',
    'vertical',
  ] as const)('%s independent value scales fit each panel to its own largest stack', (orient) => {
    const layout = compileChart(facetSpec(orient, {}, true), { width: 680, height: 600 });
    for (const [region, reach] of Object.entries(reachByPanel(layout, orient))) {
      expect(reach, region).toBeCloseTo(1, 6);
    }
  });

  it.each([
    'horizontal',
    'vertical',
  ] as const)('%s bars colored by their panel draw one bar per band, as without color', (orient) => {
    const data = regionRows.filter((row) => row.part === 'a');
    const colored = compileChart(
      facetSpec(orient, { data, color: { field: 'region', type: 'nominal' } }),
      {
        width: 680,
        height: 600,
      },
    );
    const plain = compileChart(facetSpec(orient, { data, color: null }), {
      width: 680,
      height: 600,
    });
    expect(stackGroupsByPanel(colored)).toEqual({ North: 0, South: 0, East: 0 });
    const reach = reachByPanel(colored, orient);
    const plainReach = reachByPanel(plain, orient);
    for (const region of Object.keys(PARTS)) {
      expect(reach[region], region).toBeCloseTo(plainReach[region], 6);
    }
    // South's 45 is the largest single bar.
    expect(reach.North / reach.South).toBeCloseTo(30 / 45, 6);
    expect(reach.South).toBeLessThanOrEqual(1);
  });

  it.each([
    'horizontal',
    'vertical',
  ] as const)('%s grouped bars keep the largest single value, as in an unfaceted chart', (orient) => {
    const grouped = { value: { stack: null } } as Options;
    const layout = compileChart(facetSpec(orient, grouped), { width: 680, height: 600 });
    const unfaceted = compileChart(
      spec(orient, { ...grouped, data: regionRows, band: { field: 'year' } }),
      {
        width: 680,
        height: 600,
      },
    );
    const plot = unfaceted.area;
    const longest = Math.max(
      ...unfaceted.marks
        .filter((mark) => mark.type === 'rect')
        .map((mark) =>
          orient === 'horizontal'
            ? (mark.x + mark.width - plot.x) / plot.width
            : (plot.y + plot.height - mark.y) / plot.height,
        ),
    );
    expect(stackGroupsByPanel(layout)).toEqual({ North: 0, South: 0, East: 0 });
    expect(reachByPanel(layout, orient).South).toBeCloseTo(longest, 6);
  });

  // The playback envelope holds every period's rows and names its time field as the partition.
  const periodRows = rows.flatMap((row) => [
    { ...row, year: 2000 },
    { ...row, year: 2001, part: row.part === 'a' ? 'b' : 'a' },
  ]);
  const solo = rows.filter((row) => row.part === 'b');
  const switching = solo.flatMap((row, i) => [
    { ...row, year: 2000 },
    { ...row, year: 2001, part: 'a', value: 30 + i },
  ]);

  function partitionedDomain(orient: Orient, source: ChartSpec, partition?: string): number[] {
    const normalized = normalizeChartFamilySpec(source, []);
    const scales = computeScales(
      { ...normalized, stackPartition: partition },
      area,
      normalized.data,
    );
    return (orient === 'horizontal' ? scales.x : scales.y)!.scale.domain().map(Number);
  }

  it.each([
    'horizontal',
    'vertical',
  ] as const)('%s stacks within one period of the partition', (orient) => {
    const source = spec(orient, { data: periodRows });
    expect(partitionedDomain(orient, source, 'year')).toEqual([0, 80]);
    expect(partitionedDomain(orient, source)).toEqual([0, 160]);
  });

  it.each([
    'horizontal',
    'vertical',
  ] as const)('%s bars whose color changes between periods never stack', (orient) => {
    expect(partitionedDomain(orient, spec(orient, { data: switching }), 'year')).toEqual([0, 50]);
    expect(partitionedDomain(orient, spec(orient, { data: switching }))).toEqual([0, 80]);
  });

  it('a colored sparkline with one row per band in each period keeps its tightened scale', () => {
    const sparkline = spec('vertical', { data: switching, display: 'sparkline' });
    expect(partitionedDomain('vertical', sparkline, 'year')).toEqual([30, 50]);
    expect(partitionedDomain('vertical', sparkline)).toEqual([0, 80]);
  });
});
