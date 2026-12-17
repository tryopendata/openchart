import type { ChartSpec, DataRow, EncodingChannel } from '@opendata-ai/openchart-core';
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
