/** computeBarMarks: stacked, grouped and colored bars, including the wage-data reproduction. */
import type { Rect, RectMark, ResolvedTheme } from '@opendata-ai/openchart-core';
import { resolveTheme } from '@opendata-ai/openchart-core';
import type { ScaleBand, ScaleLinear } from 'd3-scale';
import { describe, expect, it } from 'vitest';
import type { NormalizedChartSpec } from '../../../compiler/types';
import { computeScales } from '../../../layout/scales';
import { NORMALIZED_CHART_DEFAULTS } from '../../__tests__/normalized-chart.test-support';
import { computeBarMarks } from '../compute';
import { CONTAINER_WIDTH, chartArea, fullStrategy, makeGroupedBarSpec } from './bar.test-support';

const round = (v: number) => Math.round(v * 1000) / 1000;

/** Lay the spec out on the shared plot area and expose the scales it resolved. */
function layoutBars(spec: NormalizedChartSpec, theme?: ResolvedTheme) {
  const scales = computeScales(spec, chartArea, spec.data);
  const marks = computeBarMarks(spec, scales, chartArea, fullStrategy, CONTAINER_WIDTH, theme);
  const x = scales.x!.scale as ScaleLinear<number, number>;
  const y = scales.y!.scale as ScaleBand<string>;
  const color = scales.color!.scale as (series: string) => string;
  return { marks, x, y, color };
}

/** Each mark as [label, series, stack group, fill, left, right, top, height], in emit order. */
function placement(marks: RectMark[]) {
  return marks.map((m) => [
    m.aria.label,
    m.seriesKey,
    m.stackGroup,
    m.fill,
    round(m.x),
    round(m.x + m.width),
    round(m.y),
    round(m.height),
  ]);
}

type BarLayout = ReturnType<typeof layoutBars>;

/** Expected placement of a stacked segment spanning `from`..`to` across its group's full band. */
function stackedSegment({ x, y, color }: BarLayout) {
  return (label: string, series: string, group: string, from: number, to: number) => [
    label,
    series,
    group,
    color(series),
    round(x(from)),
    round(x(to)),
    round(y(group)!),
    round(y.bandwidth()),
  ];
}

/**
 * Expected placement of a grouped bar from the baseline to `value`. Two series
 * split the band around a 1px gap (5% of the band, capped at 1px), first series on top.
 */
function groupedBar({ x, y, color }: BarLayout, first: string) {
  const sub = (y.bandwidth() - 1) / 2;
  return (label: string, series: string, group: string, value: number) => [
    label,
    series,
    undefined,
    color(series),
    round(x(0)),
    round(x(value)),
    round(y(group)! + (series === first ? 0 : sub + 1)),
    round(sub),
  ];
}

describe('computeBarMarks', () => {
  describe('stacked bars (stack: zero)', () => {
    function makeStackedBarSpec(): NormalizedChartSpec {
      const spec = makeGroupedBarSpec();
      (spec.encoding.x as { stack?: string }).stack = 'zero';
      return spec;
    }

    it('stacks each category’s series end-to-end on one full-height row in its series color', () => {
      const layout = layoutBars(makeStackedBarSpec());
      // Each category stacks East then West: East spans 0..East, West spans East..East+West.
      const seg = stackedSegment(layout);
      expect(layout.color('East')).not.toBe(layout.color('West'));
      expect(placement(layout.marks)).toEqual([
        seg('Q1, East: 50', 'East', 'Q1', 0, 50),
        seg('Q1, West: 40', 'West', 'Q1', 50, 90),
        seg('Q2, East: 60', 'East', 'Q2', 0, 60),
        seg('Q2, West: 55', 'West', 'Q2', 60, 115),
        seg('Q3, East: 45', 'East', 'Q3', 0, 45),
        seg('Q3, West: 70', 'West', 'Q3', 45, 115),
      ]);
    });

    it('squares every segment and separates them with a 1px seam in the canvas color', () => {
      // A non-white canvas, so a seam hardcoded to the default white can't pass.
      const theme = resolveTheme({ colors: { background: '#102030' } });
      const { marks } = layoutBars(makeStackedBarSpec(), theme);
      const finish = [0, undefined, '#102030', 1];
      expect(
        marks.map((m) => [m.cornerRadius, m.cornerRadiusSides, m.stroke, m.strokeWidth]),
      ).toEqual([finish, finish, finish, finish, finish, finish]);
    });
  });

  describe('stack: undefined (omitted) stacks by default (v8 VL-aligned default)', () => {
    function makeDefaultStackBarSpec(): NormalizedChartSpec {
      return {
        ...NORMALIZED_CHART_DEFAULTS,
        markType: 'bar',
        markDef: { type: 'bar' },
        data: [
          { category: 'Q1', value: 50, region: 'East' },
          { category: 'Q1', value: 40, region: 'West' },
          { category: 'Q2', value: 60, region: 'East' },
          { category: 'Q2', value: 55, region: 'West' },
        ],
        encoding: {
          x: { field: 'value', type: 'quantitative' },
          y: { field: 'category', type: 'nominal' },
          color: { field: 'region', type: 'nominal' },
        },
        chrome: {},
        annotations: [],
        responsive: true,
        theme: {},
        labels: { density: 'auto', format: '', prefix: '' },
      };
    }

    it('stacks segments end-to-end without an explicit stack property', () => {
      const layout = layoutBars(makeDefaultStackBarSpec());
      const seg = stackedSegment(layout);
      expect(placement(layout.marks)).toEqual([
        seg('Q1, East: 50', 'East', 'Q1', 0, 50),
        seg('Q1, West: 40', 'West', 'Q1', 50, 90),
        seg('Q2, East: 60', 'East', 'Q2', 0, 60),
        seg('Q2, West: 55', 'West', 'Q2', 60, 115),
      ]);
    });
  });

  describe('grouped bars (stack: null)', () => {
    it('dodges each series into its own sub-band, every bar starting at the baseline', () => {
      const layout = layoutBars(makeGroupedBarSpec());
      expect(layout.y.bandwidth()).toBeGreaterThan(20);
      const bar = groupedBar(layout, 'East');
      expect(layout.color('East')).not.toBe(layout.color('West'));
      expect(placement(layout.marks)).toEqual([
        bar('Q1, East: 50', 'East', 'Q1', 50),
        bar('Q1, West: 40', 'West', 'Q1', 40),
        bar('Q2, East: 60', 'East', 'Q2', 60),
        bar('Q2, West: 55', 'West', 'Q2', 55),
        bar('Q3, East: 45', 'East', 'Q3', 45),
        bar('Q3, West: 70', 'West', 'Q3', 70),
      ]);
    });

    it('rounds only the value end of each bar and draws no stack seam', () => {
      const { marks } = layoutBars(makeGroupedBarSpec(), resolveTheme({}));
      const finish = [2, { tl: false, tr: true, br: true, bl: false }, undefined, undefined];
      expect(
        marks.map((m) => [m.cornerRadius, m.cornerRadiusSides, m.stroke, m.strokeWidth]),
      ).toEqual([finish, finish, finish, finish, finish, finish]);
    });

    // Issue 1: at tight bandwidths on narrow plots, grouped sub-bars fall below
    // the readable floor and read as stripes. The engine reclaims reserved
    // inter-category whitespace to keep bars >= MIN_GROUPED_BAR_THICKNESS (8px).
    it('reclaims band whitespace so narrow-plot sub-bars meet the readable floor', () => {
      // 11 categories x 3 series in a short, phone-width plot -> sub-bars would
      // be ~7px without the reclaim.
      const data = [] as { district: string; source: string; dollars: number }[];
      for (let i = 0; i < 11; i++) {
        for (const source of ['State', 'Local', 'Federal']) {
          data.push({ district: `D${i}`, source, dollars: 100 + i });
        }
      }
      const spec: NormalizedChartSpec = {
        ...NORMALIZED_CHART_DEFAULTS,
        markType: 'bar',
        markDef: { type: 'bar' },
        data,
        encoding: {
          // Grouped is opt-out since v8 (stacked is now the default): stamp
          // stack: null explicitly since this test exercises the
          // grouped-bar-only readable-floor reclaim.
          x: { field: 'dollars', type: 'quantitative', stack: null },
          y: { field: 'district', type: 'nominal' },
          color: { field: 'source', type: 'nominal' },
        },
        chrome: {},
        annotations: [],
        responsive: true,
        theme: {},
        labels: { density: 'auto', format: '', prefix: '' },
      };

      // Narrow container (< NARROW_VIEWPORT_MAX): reclaim active. Same plot
      // geometry both times; only the container width toggles the gate, proving
      // the gate keys off the container, not the derived plot width.
      const plotArea: Rect = { x: 120, y: 20, width: 240, height: 380 };
      const scales = computeScales(spec, plotArea, spec.data);
      const narrowMarks = computeBarMarks(spec, scales, plotArea, fullStrategy, 400);
      expect(narrowMarks).toHaveLength(33);
      for (const mark of narrowMarks) {
        expect(mark.height).toBeGreaterThanOrEqual(8);
      }

      // Wide container (>= NARROW_VIEWPORT_MAX): reclaim gated off, so the same
      // tight-height plot is left untouched (bars may be thin, matching the
      // pre-fix desktop geometry). Bars must not be *taller* than the narrow
      // case, proving the reclaim only applies for narrow containers. A wide
      // container with a sub-500px plot (e.g. a large left gutter) is exactly
      // the desktop-embed case that must stay pixel-identical.
      const wideMarks = computeBarMarks(spec, scales, plotArea, fullStrategy, 700);
      const wideMax = Math.max(...wideMarks.map((m) => m.height));
      const narrowMin = Math.min(...narrowMarks.map((m) => m.height));
      expect(wideMax).toBeLessThan(narrowMin);
    });
  });

  describe('colored (non-stacked) bars', () => {
    it('renders colored bars when each category has one row with color encoding', () => {
      const spec: NormalizedChartSpec = {
        ...NORMALIZED_CHART_DEFAULTS,
        markType: 'bar',
        markDef: { type: 'bar' },
        data: [
          { category: 'Apple', value: 50, type: 'Fruit' },
          { category: 'Banana', value: 30, type: 'Tropical' },
          { category: 'Cherry', value: 70, type: 'Berry' },
        ],
        encoding: {
          x: { field: 'value', type: 'quantitative' },
          y: { field: 'category', type: 'nominal' },
          color: { field: 'type', type: 'nominal' },
        },
        chrome: {},
        annotations: [],
        responsive: true,
        theme: {},
        labels: { density: 'auto', format: '', prefix: '' },
      };
      const { marks, x, y, color } = layoutBars(spec);
      const band = round(y.bandwidth());
      const bar = (label: string, series: string, category: string, value: number) => [
        label,
        series,
        undefined,
        color(series),
        round(x(0)),
        round(x(value)),
        round(y(category)!),
        band,
      ];
      expect(new Set(['Fruit', 'Tropical', 'Berry'].map(color)).size).toBe(3);
      expect(placement(marks)).toEqual([
        bar('Apple, Fruit: 50', 'Fruit', 'Apple', 50),
        bar('Banana, Tropical: 30', 'Tropical', 'Banana', 30),
        bar('Cherry, Berry: 70', 'Berry', 'Cherry', 70),
      ]);
      const valueEnd = { tl: false, tr: true, br: true, bl: false };
      expect(marks.map((m) => [m.cornerRadius, m.cornerRadiusSides])).toEqual([
        [2, valueEnd],
        [2, valueEnd],
        [2, valueEnd],
      ]);
    });

    it('handles negative values in colored bars', () => {
      const spec: NormalizedChartSpec = {
        ...NORMALIZED_CHART_DEFAULTS,
        markType: 'bar',
        markDef: { type: 'bar' },
        data: [
          { category: 'Growth', value: 15, status: 'positive' },
          { category: 'Decline', value: -10, status: 'negative' },
        ],
        encoding: {
          x: { field: 'value', type: 'quantitative' },
          y: { field: 'category', type: 'nominal' },
          color: { field: 'status', type: 'nominal' },
        },
        chrome: {},
        annotations: [],
        responsive: true,
        theme: {},
        labels: { density: 'auto', format: '', prefix: '' },
      };
      const { marks, x } = layoutBars(spec);
      // The negative bar grows left from zero and rounds its left (value) end.
      const valueEndRight = { tl: false, tr: true, br: true, bl: false };
      const valueEndLeft = { tl: true, tr: false, br: false, bl: true };
      expect(
        marks.map((m) => [m.aria.label, round(m.x), round(m.x + m.width), m.cornerRadiusSides]),
      ).toEqual([
        ['Growth, positive: 15', round(x(0)), round(x(15)), valueEndRight],
        ['Decline, negative: −10', round(x(-10)), round(x(0)), valueEndLeft],
      ]);
    });
  });

  describe('stacked vs grouped (wage data reproduction)', () => {
    // 2 years × 2 firm-size categories — the canonical grouped-bar use case
    const wageData = [
      { size: '<5 employees', year: '2018', pay: 48200 },
      { size: '<5 employees', year: '2022', pay: 56400 },
      { size: '5,000+ employees', year: '2018', pay: 62300 },
      { size: '5,000+ employees', year: '2022', pay: 74800 },
    ];

    function makeWageSpec(stackZero = false): NormalizedChartSpec {
      return {
        ...NORMALIZED_CHART_DEFAULTS,
        markType: 'bar',
        markDef: { type: 'bar' },
        data: wageData,
        encoding: {
          // Grouped is opt-out since v8 (stacked is now the default): stamp
          // stack: null explicitly for the grouped case.
          x: {
            field: 'pay',
            type: 'quantitative',
            stack: stackZero ? 'zero' : null,
          },
          y: { field: 'size', type: 'nominal' },
          color: { field: 'year', type: 'nominal' },
        },
        chrome: {},
        annotations: [],
        responsive: true,
        theme: {},
        labels: { density: 'auto', format: '', prefix: '' },
      };
    }

    it('grouped (stack: null): each year gets its own sub-band starting at the baseline', () => {
      const layout = layoutBars(makeWageSpec(false));
      expect(layout.y.bandwidth()).toBeGreaterThan(20);
      const bar = groupedBar(layout, '2018');
      expect(placement(layout.marks)).toEqual([
        bar('<5 employees, 2018: 48.2k', '2018', '<5 employees', 48200),
        bar('<5 employees, 2022: 56.4k', '2022', '<5 employees', 56400),
        bar('5,000+ employees, 2018: 62.3k', '2018', '5,000+ employees', 62300),
        bar('5,000+ employees, 2022: 74.8k', '2022', '5,000+ employees', 74800),
      ]);
    });

    it('stacked (stack: zero): each firm size chains its years end-to-end on one row', () => {
      const layout = layoutBars(makeWageSpec(true));
      const seg = stackedSegment(layout);
      expect(placement(layout.marks)).toEqual([
        seg('<5 employees, 2018: 48.2k', '2018', '<5 employees', 0, 48200),
        seg('<5 employees, 2022: 56.4k', '2022', '<5 employees', 48200, 104600),
        seg('5,000+ employees, 2018: 62.3k', '2018', '5,000+ employees', 0, 62300),
        seg('5,000+ employees, 2022: 74.8k', '2022', '5,000+ employees', 62300, 137100),
      ]);
    });

    it('grouped (stack: null) scales to the largest single value, stacked to the largest sum', () => {
      // Largest single pay is 74,800; the 5,000+ stack sums to 137,100.
      const grouped = makeWageSpec(false);
      const stacked = makeWageSpec(true);
      expect(computeScales(grouped, chartArea, grouped.data).x!.scale.domain()).toEqual([0, 80000]);
      expect(computeScales(stacked, chartArea, stacked.data).x!.scale.domain()).toEqual([
        0, 140000,
      ]);
    });
  });
});
