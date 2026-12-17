import type { Rect } from '@opendata-ai/openchart-core';
import { buildD3Formatter } from '@opendata-ai/openchart-core';
import type { ScaleBand, ScaleLinear } from 'd3-scale';
import { describe, expect, it } from 'vitest';
import type { NormalizedChartSpec } from '../../../compiler/types';
import { computeScales } from '../../../layout/scales';
import { computeBarMarks } from '../compute';
import { computeBarLabels } from '../labels';
import {
  CONTAINER_WIDTH,
  chartArea,
  fullStrategy,
  makeGroupedBarSpec,
  makeNegativeBarSpec,
  makeSimpleBarSpec,
} from './bar.test-support';

describe('computeBarMarks', () => {
  describe('simple bars', () => {
    it('produces one RectMark per data row', () => {
      const spec = makeSimpleBarSpec();
      const scales = computeScales(spec, chartArea, spec.data);
      const marks = computeBarMarks(spec, scales, chartArea, fullStrategy, CONTAINER_WIDTH);

      expect(marks.map((m) => [m.type, m.key, m.aria.label, m.data])).toEqual([
        ['rect', '|Apple', 'Apple: 50', { category: 'Apple', value: 50 }],
        ['rect', '|Banana', 'Banana: 30', { category: 'Banana', value: 30 }],
        ['rect', '|Cherry', 'Cherry: 70', { category: 'Cherry', value: 70 }],
      ]);
      // Each bar spans zero to its own value on x and fills its category's band on y.
      const x = scales.x!.scale as ScaleLinear<number, number>;
      const y = scales.y!.scale as ScaleBand<string>;
      expect(marks).toHaveLength(3);
      for (const mark of marks) {
        const row = mark.data as { category: string; value: number };
        expect(mark.x).toBeCloseTo(x(0), 6);
        expect(mark.width).toBeCloseTo(x(row.value) - x(0), 6);
        expect(mark.y).toBeCloseTo(y(row.category)!, 6);
        expect(mark.height).toBeCloseTo(y.bandwidth(), 6);
      }
    });

    it('bars have positive width and height', () => {
      const spec = makeSimpleBarSpec();
      const scales = computeScales(spec, chartArea, spec.data);
      const marks = computeBarMarks(spec, scales, chartArea, fullStrategy, CONTAINER_WIDTH);

      expect(marks).toHaveLength(3);
      for (const mark of marks) {
        expect(mark.width).toBeGreaterThan(0);
        expect(mark.height).toBeGreaterThan(0);
      }
    });

    it('wider bars correspond to larger values', () => {
      const spec = makeSimpleBarSpec();
      const scales = computeScales(spec, chartArea, spec.data);
      const marks = computeBarMarks(spec, scales, chartArea, fullStrategy, CONTAINER_WIDTH);

      // Cherry (70) should be wider than Banana (30)
      const cherry = marks.find((m) => m.aria.label.includes('Cherry'))!;
      const banana = marks.find((m) => m.aria.label.includes('Banana'))!;
      expect(cherry.width).toBeGreaterThan(banana.width);
    });

    it('bars round only their value end', () => {
      const spec = makeSimpleBarSpec();
      const scales = computeScales(spec, chartArea, spec.data);
      const marks = computeBarMarks(spec, scales, chartArea, fullStrategy, CONTAINER_WIDTH);

      expect(marks[0].cornerRadius).toBe(2);
      // Positive horizontal bar: right end rounds, baseline end stays square.
      expect(marks[0].cornerRadiusSides).toEqual({
        tl: false,
        tr: true,
        br: true,
        bl: false,
      });
    });

    it('negative bars round the left (value) end instead', () => {
      const spec = makeSimpleBarSpec();
      spec.data = [
        { category: 'Apple', value: -50 },
        { category: 'Banana', value: 30 },
      ];
      const scales = computeScales(spec, chartArea, spec.data);
      const marks = computeBarMarks(spec, scales, chartArea, fullStrategy, CONTAINER_WIDTH);

      expect(marks[0].cornerRadiusSides).toEqual({
        tl: true,
        tr: false,
        br: false,
        bl: true,
      });
      expect(marks[1].cornerRadiusSides).toEqual({
        tl: false,
        tr: true,
        br: true,
        bl: false,
      });
    });

    it('band padding leaves a gap of one third of the bar thickness', () => {
      const spec = makeSimpleBarSpec();
      const scales = computeScales(spec, chartArea, spec.data);
      const marks = computeBarMarks(spec, scales, chartArea, fullStrategy, CONTAINER_WIDTH);

      // d3 paddingInner is a fraction of the STEP, so the default 0.25 puts the
      // bar at 75% of the step and the gap at a third of the bar.
      const step = Math.abs(marks[1].y - marks[0].y);
      expect(marks[0].height / step).toBeCloseTo(0.75, 6);
    });

    it('each bar has an aria label with category and value', () => {
      const spec = makeSimpleBarSpec();
      const scales = computeScales(spec, chartArea, spec.data);
      const marks = computeBarMarks(spec, scales, chartArea, fullStrategy, CONTAINER_WIDTH);

      expect(marks[0].aria.label).toContain('Apple');
      expect(marks[0].aria.label).toContain('50');
    });
  });

  describe('negative values', () => {
    it('negative bars extend leftward from baseline', () => {
      const spec = makeNegativeBarSpec();
      const scales = computeScales(spec, chartArea, spec.data);
      const marks = computeBarMarks(spec, scales, chartArea, fullStrategy, CONTAINER_WIDTH);

      const decline = marks.find((m) => m.aria.label.includes('Decline'))!;
      const growth = marks.find((m) => m.aria.label.includes('Growth'))!;

      // Negative bar should start to the left of where positive bar starts
      expect(decline.x).toBeLessThan(growth.x);
    });

    it('negative bars still have positive width', () => {
      const spec = makeNegativeBarSpec();
      const scales = computeScales(spec, chartArea, spec.data);
      const marks = computeBarMarks(spec, scales, chartArea, fullStrategy, CONTAINER_WIDTH);

      expect(marks.map((m) => m.aria.label)).toEqual([
        'Growth: 15',
        'Decline: \u221210',
        'Stable: 2',
      ]);
      expect(marks).toHaveLength(3);
      for (const mark of marks) {
        expect(mark.width).toBeGreaterThan(0);
      }
    });
  });

  describe('x-domain excludes zero', () => {
    it('simple bars anchor at the domain minimum, not xScale(0)', () => {
      const spec = makeSimpleBarSpec();
      (spec.encoding.x as { scale?: { domain: number[] } }).scale = { domain: [65, 95] };
      const scales = computeScales(spec, chartArea, spec.data);
      const marks = computeBarMarks(spec, scales, chartArea, fullStrategy, CONTAINER_WIDTH);

      const xScale = scales.x!.scale as (v: number) => number;
      const left = xScale(65);

      // Every bar starts at the plot-area left edge (xScale of the domain min),
      // not at the far-left extrapolation of xScale(0).
      expect(marks).toHaveLength(3);
      for (const mark of marks) {
        expect(mark.x).toBeCloseTo(left, 5);
        // Bars never bleed left of the plot area into the y-axis label gutter.
        expect(mark.x).toBeGreaterThanOrEqual(chartArea.x);
      }
      // Guard against the old behavior: xScale(0) lands well left of the plot area.
      expect(xScale(0)).toBeLessThan(chartArea.x);
    });

    it('grouped bars anchor at the domain minimum, not xScale(0)', () => {
      const spec = makeGroupedBarSpec();
      (spec.encoding.x as { scale?: { domain: number[] } }).scale = { domain: [65, 95] };
      // Lift values into the [65, 95] window so widths stay positive.
      spec.data = spec.data.map((d) => ({ ...d, value: 70 + (d.value as number) / 10 }));
      const scales = computeScales(spec, chartArea, spec.data);
      const marks = computeBarMarks(spec, scales, chartArea, fullStrategy, CONTAINER_WIDTH);

      const xScale = scales.x!.scale as (v: number) => number;
      const left = xScale(65);

      expect(marks).toHaveLength(6);
      for (const mark of marks) {
        expect(mark.x).toBeCloseTo(left, 5);
        expect(mark.x).toBeGreaterThanOrEqual(chartArea.x);
      }
    });
  });

  describe('x-domain includes zero (no regression)', () => {
    it('simple bars still anchor at xScale(0) for a default [0, max] domain', () => {
      const spec = makeSimpleBarSpec();
      const scales = computeScales(spec, chartArea, spec.data);
      const marks = computeBarMarks(spec, scales, chartArea, fullStrategy, CONTAINER_WIDTH);

      const xScale = scales.x!.scale as (v: number) => number;
      expect(marks).toHaveLength(3);
      for (const mark of marks) {
        expect(mark.x).toBeCloseTo(xScale(0), 5);
      }
    });

    it('diverging bars (domain crosses zero) still anchor at xScale(0)', () => {
      const spec = makeNegativeBarSpec();
      const scales = computeScales(spec, chartArea, spec.data);
      const marks = computeBarMarks(spec, scales, chartArea, fullStrategy, CONTAINER_WIDTH);

      const xScale = scales.x!.scale as (v: number) => number;
      const zero = xScale(0);

      const growth = marks.find((m) => m.aria.label.includes('Growth'))!;
      const decline = marks.find((m) => m.aria.label.includes('Decline'))!;
      // Positive bar starts at zero; negative bar ends at zero.
      expect(growth.x).toBeCloseTo(zero, 5);
      expect(decline.x + decline.width).toBeCloseTo(zero, 5);
    });
  });

  describe('edge cases', () => {
    it('returns empty array when no x encoding', () => {
      const spec: NormalizedChartSpec = {
        markType: 'bar',
        markDef: { type: 'bar' },
        data: [{ category: 'A', value: 10 }],
        encoding: {
          y: { field: 'category', type: 'nominal' },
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
      expect(marks).toHaveLength(0);
    });

    it('returns empty array for empty data', () => {
      const spec: NormalizedChartSpec = {
        markType: 'bar',
        markDef: { type: 'bar' },
        data: [],
        encoding: {
          x: { field: 'value', type: 'quantitative' },
          y: { field: 'category', type: 'nominal' },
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
      expect(marks).toHaveLength(0);
    });
  });
});

// ---------------------------------------------------------------------------
// computeBarLabels tests
// ---------------------------------------------------------------------------

describe('computeBarLabels', () => {
  it('produces one label per bar mark', () => {
    const spec = makeSimpleBarSpec();
    const scales = computeScales(spec, chartArea, spec.data);
    const marks = computeBarMarks(spec, scales, chartArea, fullStrategy, CONTAINER_WIDTH);
    const labels = computeBarLabels(marks, chartArea);

    expect(labels).toHaveLength(marks.length);
  });

  it('labels contain the value text', () => {
    const spec = makeSimpleBarSpec();
    const scales = computeScales(spec, chartArea, spec.data);
    const marks = computeBarMarks(spec, scales, chartArea, fullStrategy, CONTAINER_WIDTH);
    const labels = computeBarLabels(marks, chartArea);

    // Each label carries its own bar's value and sits on that bar's centre line.
    expect(labels.map((l) => [l.text, l.visible])).toEqual([
      ['50', true],
      ['30', true],
      ['70', true],
    ]);
    expect(labels).toHaveLength(3);
    labels.forEach((label, i) => {
      expect(label.y).toBeCloseTo(marks[i].y + marks[i].height / 2, 6);
    });
  });

  it('applies d3 label format string', () => {
    const spec = makeSimpleBarSpec();
    const scales = computeScales(spec, chartArea, spec.data);
    const marks = computeBarMarks(spec, scales, chartArea, fullStrategy, CONTAINER_WIDTH);
    const labels = computeBarLabels(marks, chartArea, 'auto', buildD3Formatter('$,.0f'));

    expect(labels.map((l) => l.text)).toEqual(['$50', '$30', '$70']);
  });

  it('applies format with literal alpha suffix (e.g. "T")', () => {
    const spec: NormalizedChartSpec = {
      markType: 'bar',
      markDef: { type: 'bar' },
      data: [
        { company: 'Apple', cap: 3.75 },
        { company: 'Meta', cap: 1.63 },
      ],
      encoding: {
        x: { field: 'cap', type: 'quantitative' },
        y: { field: 'company', type: 'nominal' },
      },
      chrome: {},
      annotations: [],
      responsive: true,
      theme: {},
      darkMode: 'off',
      labels: { density: 'all', format: '$,.2~fT' },
    };
    const scales = computeScales(spec, chartArea, spec.data);
    const marks = computeBarMarks(spec, scales, chartArea, fullStrategy, CONTAINER_WIDTH);
    const labels = computeBarLabels(marks, chartArea, 'all', buildD3Formatter('$,.2~fT'));

    expect(labels.map((l) => l.text)).toEqual(['$3.75T', '$1.63T']);
  });

  it('applies format with non-alpha suffix (e.g. "%")', () => {
    const spec = makeSimpleBarSpec();
    const scales = computeScales(spec, chartArea, spec.data);
    const marks = computeBarMarks(spec, scales, chartArea, fullStrategy, CONTAINER_WIDTH);
    const labels = computeBarLabels(marks, chartArea, 'auto', buildD3Formatter('.0f%'));

    expect(labels.map((l) => l.text)).toEqual(['50%', '30%', '70%']);
  });

  it('applies fixed label color to outside labels', () => {
    // Narrow chart area forces bars < 40px, putting labels outside
    const smallArea: Rect = { x: 80, y: 20, width: 30, height: 300 };
    const spec: NormalizedChartSpec = {
      markType: 'bar',
      markDef: { type: 'bar', size: 6, cornerRadius: 'pill' },
      data: [
        { category: 'A', value: 1 },
        { category: 'B', value: 2 },
      ],
      encoding: {
        x: { field: 'value', type: 'quantitative' },
        y: { field: 'category', type: 'nominal' },
      },
      chrome: {},
      annotations: [],
      responsive: true,
      theme: {},
      darkMode: 'off',
      labels: { density: 'auto', format: '', prefix: '' },
    };
    const scales = computeScales(spec, smallArea, spec.data);
    const marks = computeBarMarks(spec, scales, smallArea, fullStrategy, CONTAINER_WIDTH);
    const labels = computeBarLabels(
      marks,
      smallArea,
      'all',
      undefined,
      undefined,
      undefined,
      '#a1a1aa',
    );

    // Outside labels should use the fixed color; inside labels use contrast-adjusted colors
    const outsideLabels = labels.filter((l) => l.style.textAnchor === 'start');
    expect(outsideLabels.length).toBeGreaterThan(0);
    for (const label of outsideLabels) {
      expect(label.style.fill).toBe('#a1a1aa');
    }
  });
});

describe('markDef overrides', () => {
  it('markDef.size reduces bar height and centers within band', () => {
    const spec = makeSimpleBarSpec();
    spec.markDef = { type: 'bar', size: 6 };
    const scales = computeScales(spec, chartArea, spec.data);
    const marks = computeBarMarks(spec, scales, chartArea, fullStrategy, CONTAINER_WIDTH);

    expect(marks.map((m) => m.height)).toEqual([6, 6, 6]);

    // Bars should be centered: offset = (bandwidth - 6) / 2
    const specDefault = makeSimpleBarSpec();
    const scalesDefault = computeScales(specDefault, chartArea, specDefault.data);
    const marksDefault = computeBarMarks(
      specDefault,
      scalesDefault,
      chartArea,
      fullStrategy,
      CONTAINER_WIDTH,
    );
    for (let i = 0; i < marks.length; i++) {
      expect(marks[i].y).toBeGreaterThan(marksDefault[i].y);
    }
  });

  it('markDef.size is capped at bandwidth', () => {
    const spec = makeSimpleBarSpec();
    spec.markDef = { type: 'bar', size: 9999 };
    const scales = computeScales(spec, chartArea, spec.data);
    const marks = computeBarMarks(spec, scales, chartArea, fullStrategy, CONTAINER_WIDTH);

    const bandwidth = marks[0].height;
    // Should be capped at bandwidth, not 9999
    expect(bandwidth).toBeLessThan(9999);
  });

  it('markDef.cornerRadius "pill" resolves to half the bar height', () => {
    const spec = makeSimpleBarSpec();
    spec.markDef = { type: 'bar', size: 6, cornerRadius: 'pill' };
    const scales = computeScales(spec, chartArea, spec.data);
    const marks = computeBarMarks(spec, scales, chartArea, fullStrategy, CONTAINER_WIDTH);

    expect(marks.map((m) => m.cornerRadius)).toEqual([3, 3, 3]);
  });

  it('markDef.cornerRadius as number overrides default', () => {
    const spec = makeSimpleBarSpec();
    spec.markDef = { type: 'bar', cornerRadius: 8 };
    const scales = computeScales(spec, chartArea, spec.data);
    const marks = computeBarMarks(spec, scales, chartArea, fullStrategy, CONTAINER_WIDTH);

    expect(marks.map((m) => m.cornerRadius)).toEqual([8, 8, 8]);
  });

  it('markDef.size is skipped for stacked bars', () => {
    const spec = makeGroupedBarSpec();
    spec.markDef = { type: 'bar', size: 6 };
    // The grouped fixture opts out of stacking; drop that so the default stack applies.
    delete (spec.encoding.x as { stack?: null }).stack;
    const scales = computeScales(spec, chartArea, spec.data);
    const marks = computeBarMarks(spec, scales, chartArea, fullStrategy, CONTAINER_WIDTH);

    // Every segment stacks and keeps the full band thickness instead of the size override.
    const bandwidth = (scales.y!.scale as ScaleBand<string>).bandwidth();
    expect(marks.map((m) => m.stackGroup)).toEqual(['Q1', 'Q1', 'Q2', 'Q2', 'Q3', 'Q3']);
    expect(marks).toHaveLength(6);
    for (const mark of marks) {
      expect(mark.height).toBeCloseTo(bandwidth, 6);
    }
  });

  it('combined size + pill uses adjusted size for radius', () => {
    const spec = makeSimpleBarSpec();
    spec.markDef = { type: 'bar', size: 10, cornerRadius: 'pill' };
    const scales = computeScales(spec, chartArea, spec.data);
    const marks = computeBarMarks(spec, scales, chartArea, fullStrategy, CONTAINER_WIDTH);

    expect(marks.map((m) => [m.height, m.cornerRadius])).toEqual([
      [10, 5],
      [10, 5],
      [10, 5],
    ]);
  });
});

describe('bar numeric observations', () => {
  it('skips missing and nonfinite lengths while preserving zero and signed numeric strings', () => {
    const spec = makeSimpleBarSpec();
    spec.data = [
      null,
      undefined,
      '',
      '  ',
      false,
      true,
      NaN,
      Infinity,
      -Infinity,
      'bad',
      0,
      ' 20 ',
      -10,
    ].map((value, index) => ({ category: String(index), value: value }));
    const scales = computeScales(spec, chartArea, spec.data);
    const marks = computeBarMarks(spec, scales, chartArea, fullStrategy, CONTAINER_WIDTH);
    expect(marks).toHaveLength(3);
    expect(marks.map((mark) => mark.data.value)).toEqual([0, ' 20 ', -10]);
    for (const mark of marks) {
      expect([mark.x, mark.y, mark.width, mark.height].every(Number.isFinite)).toBe(true);
    }
  });

  it('does not pull a nonzero domain down to missing values', () => {
    const spec = makeSimpleBarSpec();
    const channel = spec.encoding.x!;
    channel.scale = { zero: false, nice: false };
    spec.data = [20, 30, '', ' ', false, true].map((value, index) => ({
      category: String(index),
      value: value,
    }));
    const scales = computeScales(spec, chartArea, spec.data);
    expect(scales.x!.scale.domain()).toEqual([20, 30]);
  });
});
