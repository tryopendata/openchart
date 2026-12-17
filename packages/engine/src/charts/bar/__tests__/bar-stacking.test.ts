/** computeBarMarks: stacked, grouped and colored bars, including the wage-data reproduction. */
import type { Rect } from '@opendata-ai/openchart-core';
import { resolveTheme } from '@opendata-ai/openchart-core';
import type { ScaleBand, ScaleLinear } from 'd3-scale';
import { describe, expect, it } from 'vitest';
import type { NormalizedChartSpec } from '../../../compiler/types';
import { computeScales } from '../../../layout/scales';
import { computeBarMarks } from '../compute';
import { CONTAINER_WIDTH, chartArea, fullStrategy, makeGroupedBarSpec } from './bar.test-support';

describe('computeBarMarks', () => {
  describe('stacked bars (stack: zero)', () => {
    function makeStackedBarSpec(): NormalizedChartSpec {
      const spec = makeGroupedBarSpec();
      (spec.encoding.x as { stack?: string }).stack = 'zero';
      return spec;
    }

    it('produces marks for all data rows', () => {
      const spec = makeStackedBarSpec();
      const scales = computeScales(spec, chartArea, spec.data);
      const marks = computeBarMarks(spec, scales, chartArea, fullStrategy, CONTAINER_WIDTH);

      // 3 categories * 2 groups = 6
      expect(marks).toHaveLength(6);
    });

    it('segments within a category have different colors', () => {
      const spec = makeStackedBarSpec();
      const scales = computeScales(spec, chartArea, spec.data);
      const marks = computeBarMarks(spec, scales, chartArea, fullStrategy, CONTAINER_WIDTH);

      // Find Q1 bars
      const q1Marks = marks.filter((m) => m.aria.label.includes('Q1'));
      expect(q1Marks).toHaveLength(2);
      expect(q1Marks[0].fill).not.toBe(q1Marks[1].fill);
    });

    it('stacked segments share the same y position within a category', () => {
      const spec = makeStackedBarSpec();
      const scales = computeScales(spec, chartArea, spec.data);
      const marks = computeBarMarks(spec, scales, chartArea, fullStrategy, CONTAINER_WIDTH);

      const q1East = marks.find(
        (m) => m.aria.label.includes('Q1') && m.aria.label.includes('East'),
      )!;
      const q1West = marks.find(
        (m) => m.aria.label.includes('Q1') && m.aria.label.includes('West'),
      )!;

      // Stacked bars share the same y position (full band height)
      expect(q1East.y).toBe(q1West.y);
    });

    it('stacked segments are placed end-to-end horizontally', () => {
      const spec = makeStackedBarSpec();
      const scales = computeScales(spec, chartArea, spec.data);
      const marks = computeBarMarks(spec, scales, chartArea, fullStrategy, CONTAINER_WIDTH);

      // Each category stacks East then West: East spans 0..East, West spans East..East+West.
      const x = scales.x!.scale as ScaleLinear<number, number>;
      const y = scales.y!.scale as ScaleBand<string>;
      const round = (v: number) => Math.round(v * 1000) / 1000;
      const span = (from: number, to: number) => [round(x(from)), round(x(to))];
      expect(
        marks.map((m) => [m.aria.label, m.stackGroup, round(m.x), round(m.x + m.width), m.y]),
      ).toEqual([
        ['Q1, East: 50', 'Q1', ...span(0, 50), y('Q1')],
        ['Q1, West: 40', 'Q1', ...span(50, 90), y('Q1')],
        ['Q2, East: 60', 'Q2', ...span(0, 60), y('Q2')],
        ['Q2, West: 55', 'Q2', ...span(60, 115), y('Q2')],
        ['Q3, East: 45', 'Q3', ...span(0, 45), y('Q3')],
        ['Q3, West: 70', 'Q3', ...span(45, 115), y('Q3')],
      ]);
    });

    it('stacked bars have zero corner radius', () => {
      const spec = makeStackedBarSpec();
      const scales = computeScales(spec, chartArea, spec.data);
      const marks = computeBarMarks(spec, scales, chartArea, fullStrategy, CONTAINER_WIDTH);

      expect(marks).toHaveLength(6);
      for (const mark of marks) {
        expect(mark.cornerRadius).toBe(0);
        expect(mark.cornerRadiusSides).toBeUndefined();
      }
    });

    it('stacked segments carry a 1px seam stroke in the canvas color', () => {
      const spec = makeStackedBarSpec();
      const scales = computeScales(spec, chartArea, spec.data);
      const marks = computeBarMarks(
        spec,
        scales,
        chartArea,
        fullStrategy,
        CONTAINER_WIDTH,
        resolveTheme({ colors: { background: '#ffffff' } }),
      );

      expect(marks).toHaveLength(6);
      for (const mark of marks) {
        expect(mark.stroke).toBe('#ffffff');
        expect(mark.strokeWidth).toBe(1);
      }
    });
  });

  describe('stack: undefined (omitted) stacks by default (v8 VL-aligned default)', () => {
    function makeDefaultStackBarSpec(): NormalizedChartSpec {
      return {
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
        darkMode: 'off',
        labels: { density: 'auto', format: '' },
      };
    }

    it('stacks segments end-to-end without an explicit stack property', () => {
      const spec = makeDefaultStackBarSpec();
      const scales = computeScales(spec, chartArea, spec.data);
      const marks = computeBarMarks(spec, scales, chartArea, fullStrategy, CONTAINER_WIDTH);

      const q1Marks = marks.filter((m) => m.aria.label.includes('Q1'));
      expect(q1Marks).toHaveLength(2);
      expect(q1Marks[0].y).toBe(q1Marks[1].y);
      const [first, second] = q1Marks;
      expect(second.x).toBeCloseTo(first.x + first.width, 0);
      expect(marks.map((m) => m.stackGroup)).toEqual(['Q1', 'Q1', 'Q2', 'Q2']);
    });
  });

  describe('grouped bars (stack: null)', () => {
    it('produces marks for all data rows', () => {
      const spec = makeGroupedBarSpec();
      const scales = computeScales(spec, chartArea, spec.data);
      const marks = computeBarMarks(spec, scales, chartArea, fullStrategy, CONTAINER_WIDTH);

      expect(marks).toHaveLength(6);
    });

    it('grouped bars within a category have different y positions', () => {
      const spec = makeGroupedBarSpec();
      const scales = computeScales(spec, chartArea, spec.data);
      const marks = computeBarMarks(spec, scales, chartArea, fullStrategy, CONTAINER_WIDTH);

      const q1East = marks.find(
        (m) => m.aria.label.includes('Q1') && m.aria.label.includes('East'),
      )!;
      const q1West = marks.find(
        (m) => m.aria.label.includes('Q1') && m.aria.label.includes('West'),
      )!;

      expect(q1East.y).not.toBe(q1West.y);
    });

    it('grouped bars all start from baseline (not cumulative)', () => {
      const spec = makeGroupedBarSpec();
      const scales = computeScales(spec, chartArea, spec.data);
      const marks = computeBarMarks(spec, scales, chartArea, fullStrategy, CONTAINER_WIDTH);

      const q1East = marks.find(
        (m) => m.aria.label.includes('Q1') && m.aria.label.includes('East'),
      )!;
      const q1West = marks.find(
        (m) => m.aria.label.includes('Q1') && m.aria.label.includes('West'),
      )!;

      // Both bars start at the same x position (baseline)
      expect(q1East.x).toBe(q1West.x);
    });

    it('grouped bars have cornerRadius 2 on the value end', () => {
      const spec = makeGroupedBarSpec();
      const scales = computeScales(spec, chartArea, spec.data);
      const marks = computeBarMarks(spec, scales, chartArea, fullStrategy, CONTAINER_WIDTH);

      expect(marks).toHaveLength(6);
      for (const mark of marks) {
        expect(mark.cornerRadius).toBe(2);
        expect(mark.cornerRadiusSides).toEqual({ tl: false, tr: true, br: true, bl: false });
      }
    });

    it('grouped bars do not set stackGroup', () => {
      const spec = makeGroupedBarSpec();
      const scales = computeScales(spec, chartArea, spec.data);
      const marks = computeBarMarks(spec, scales, chartArea, fullStrategy, CONTAINER_WIDTH);

      expect(marks.map((m) => [m.aria.label, m.stackGroup])).toEqual([
        ['Q1, East: 50', undefined],
        ['Q1, West: 40', undefined],
        ['Q2, East: 60', undefined],
        ['Q2, West: 55', undefined],
        ['Q3, East: 45', undefined],
        ['Q3, West: 70', undefined],
      ]);
    });

    it('sub-band heights are smaller than full bandwidth (stacked bars use full height)', () => {
      const groupedSpec = makeGroupedBarSpec();
      const groupedScales = computeScales(groupedSpec, chartArea, groupedSpec.data);
      const groupedMarks = computeBarMarks(
        groupedSpec,
        groupedScales,
        chartArea,
        fullStrategy,
        CONTAINER_WIDTH,
      );

      // With 2 groups, each sub-bar should be less than the full bandwidth
      const stackedSpec = makeGroupedBarSpec();
      (stackedSpec.encoding.x as { stack?: string }).stack = 'zero';
      const stackedScales = computeScales(stackedSpec, chartArea, stackedSpec.data);
      const stackedMarks = computeBarMarks(
        stackedSpec,
        stackedScales,
        chartArea,
        fullStrategy,
        CONTAINER_WIDTH,
      );

      expect(groupedMarks[0].height).toBeLessThan(stackedMarks[0].height);
      expect(groupedMarks[0].height).toBeGreaterThan(0);
    });

    it('scale domain covers max individual value, not stacked sum', () => {
      const spec = makeGroupedBarSpec();
      const scales = computeScales(spec, chartArea, spec.data);

      // Max individual value is 70 (Q3 West), not 115 (Q3 stacked sum)
      const xScale = scales.x!.scale;
      const domain = xScale.domain() as number[];
      // Domain should not extend to the stacked sum (115)
      expect(domain[1]).toBeLessThanOrEqual(80); // some nice rounding above 70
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
        darkMode: 'off',
        labels: { density: 'auto', format: '' },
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
        darkMode: 'off',
        labels: { density: 'auto', format: '' },
      };
      const scales = computeScales(spec, chartArea, spec.data);
      const marks = computeBarMarks(spec, scales, chartArea, fullStrategy, CONTAINER_WIDTH);

      expect(marks).toHaveLength(3);
      // Each bar should have different colors
      const colors = new Set(marks.map((m) => m.fill));
      expect(colors.size).toBe(3);
      // Non-stacked bars should have corner radius
      expect(marks[0].cornerRadius).toBe(2);
      // Bars should not be stacked (no stackGroup)
      expect(marks[0].stackGroup).toBeUndefined();
    });

    it('handles negative values in colored bars', () => {
      const spec: NormalizedChartSpec = {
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
        darkMode: 'off',
        labels: { density: 'auto', format: '' },
      };
      const scales = computeScales(spec, chartArea, spec.data);
      const marks = computeBarMarks(spec, scales, chartArea, fullStrategy, CONTAINER_WIDTH);

      expect(marks).toHaveLength(2);
      const decline = marks.find((m) => m.aria.label.includes('Decline'))!;
      const growth = marks.find((m) => m.aria.label.includes('Growth'))!;
      // Negative bar starts to the left of positive bar
      expect(decline.x).toBeLessThan(growth.x);
      expect(decline.width).toBeGreaterThan(0);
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
        darkMode: 'off',
        labels: { density: 'auto', format: '' },
      };
    }

    it('grouped (stack: null): bars sit at different y positions within each category', () => {
      const spec = makeWageSpec(false);
      const scales = computeScales(spec, chartArea, spec.data);
      const marks = computeBarMarks(spec, scales, chartArea, fullStrategy, CONTAINER_WIDTH);

      // 2 firm sizes × 2 years = 4 bars
      expect(marks).toHaveLength(4);

      const smallFirmMarks = marks.filter((m) => m.aria.label.includes('<5'));
      expect(smallFirmMarks).toHaveLength(2);
      expect(smallFirmMarks[0].y).not.toBe(smallFirmMarks[1].y);
    });

    it('grouped (stack: null): scale domain covers max individual value, not stacked sum', () => {
      const spec = makeWageSpec(false);
      const scales = computeScales(spec, chartArea, spec.data);

      // Max individual pay is 74800. Stacked sum for 5000+ employees = 62300 + 74800 = 137100.
      // Grouped bars should NOT extend domain to 137100.
      const xScale = scales.x!.scale;
      const domain = xScale.domain() as number[];
      expect(domain[1]).toBeLessThan(137100);
      expect(domain[1]).toBeGreaterThanOrEqual(74800);
    });

    it('stacked with stack:zero: segments are contiguous end-to-end within each category', () => {
      const spec = makeWageSpec(true);
      const scales = computeScales(spec, chartArea, spec.data);
      const marks = computeBarMarks(spec, scales, chartArea, fullStrategy, CONTAINER_WIDTH);

      expect(marks).toHaveLength(4);

      // For stacked bars, the second segment starts exactly where the first ends.
      const smallFirmMarks = marks
        .filter((m) => m.aria.label.includes('<5'))
        .sort((a, b) => a.x - b.x);
      expect(smallFirmMarks).toHaveLength(2);
      expect(smallFirmMarks[1].x).toBeCloseTo(smallFirmMarks[0].x + smallFirmMarks[0].width, 1);
    });

    it('stacked with stack:zero: segments share the same y position (stacked on same row)', () => {
      const spec = makeWageSpec(true);
      const scales = computeScales(spec, chartArea, spec.data);
      const marks = computeBarMarks(spec, scales, chartArea, fullStrategy, CONTAINER_WIDTH);

      const smallFirmMarks = marks.filter((m) => m.aria.label.includes('<5'));
      expect(smallFirmMarks).toHaveLength(2);
      expect(smallFirmMarks[0].y).toBe(smallFirmMarks[1].y);
    });

    it('grouped vs stacked: grouped bars each start from baseline', () => {
      const stackedSpec = makeWageSpec(true);
      const stackedScales = computeScales(stackedSpec, chartArea, stackedSpec.data);
      const stackedMarks = computeBarMarks(
        stackedSpec,
        stackedScales,
        chartArea,
        fullStrategy,
        CONTAINER_WIDTH,
      );

      const groupedSpec = makeWageSpec(false);
      const groupedScales = computeScales(groupedSpec, chartArea, groupedSpec.data);
      const groupedMarks = computeBarMarks(
        groupedSpec,
        groupedScales,
        chartArea,
        fullStrategy,
        CONTAINER_WIDTH,
      );

      expect(groupedMarks).toHaveLength(4);

      // Grouped bars each start from the baseline (same x for both years within a firm size)
      const smallFirmGrouped = groupedMarks.filter((m) => m.aria.label.includes('<5'));
      expect(smallFirmGrouped[0].x).toBe(smallFirmGrouped[1].x);

      // Stacked bars for the same category have different x positions (end-to-end)
      const smallFirmStacked = stackedMarks.filter((m) => m.aria.label.includes('<5'));
      expect(smallFirmStacked[0].x).not.toBe(smallFirmStacked[1].x);
    });
  });
});
