import type { ScaleLinear } from 'd3-scale';
import { describe, expect, it } from 'vitest';
import type { NormalizedChartSpec } from '../../../compiler/types';
import { computeScales } from '../../../layout/scales';
import { computeAreaMarks } from '../area';
import {
  chartArea,
  DARK_THEME,
  makeMultiSeriesSpec,
  makeSingleSeriesSpec,
} from './line.test-support';

// ---------------------------------------------------------------------------
// Area mark computation tests
// ---------------------------------------------------------------------------

describe('computeAreaMarks', () => {
  it('produces an AreaMark with a non-empty path for single series', () => {
    const spec = makeSingleSeriesSpec();
    // Change type to 'area' for the renderer (though compute doesn't check type)
    const scales = computeScales(spec, chartArea, spec.data);
    const marks = computeAreaMarks(spec, scales, chartArea);

    expect(marks).toHaveLength(1);
    expect(marks[0].type).toBe('area');
    expect(marks[0].path).toBeTruthy();
    expect(marks[0].path.length).toBeGreaterThan(0);
  });

  it('area mark has top and bottom boundary points', () => {
    const spec = makeSingleSeriesSpec();
    const scales = computeScales(spec, chartArea, spec.data);
    const marks = computeAreaMarks(spec, scales, chartArea);

    const area = marks[0];
    expect(area.topPoints).toHaveLength(3);
    expect(area.bottomPoints).toHaveLength(3);
  });

  it('area fill has appropriate opacity', () => {
    const spec = makeSingleSeriesSpec();
    const scales = computeScales(spec, chartArea, spec.data);
    const marks = computeAreaMarks(spec, scales, chartArea);

    expect(marks[0].fillOpacity).toBeGreaterThan(0);
    expect(marks[0].fillOpacity).toBeLessThanOrEqual(1);
  });

  it('area with y2 encoding uses y2 field as bottom boundary instead of baseline', () => {
    const spec: NormalizedChartSpec = {
      ...makeSingleSeriesSpec(),
      data: [
        { date: '2020-01-01', value: 80, value_low: 60 },
        { date: '2021-01-01', value: 90, value_low: 70 },
        { date: '2022-01-01', value: 85, value_low: 65 },
      ],
      encoding: {
        x: { field: 'date', type: 'temporal' },
        y: { field: 'value', type: 'quantitative' },
        y2: { field: 'value_low', type: 'quantitative' },
      },
    };
    const scales = computeScales(spec, chartArea, spec.data);
    const marks = computeAreaMarks(spec, scales, chartArea);

    expect(marks).toHaveLength(1);
    // Bottom points should NOT all be at the same baseline y coordinate
    const bottomYValues = marks[0].bottomPoints.map((p) => p.y);
    const allSame = bottomYValues.every((y) => y === bottomYValues[0]);
    expect(allSame).toBe(false);
    // Each bottom point should be between the top point and the chart bottom
    for (let i = 0; i < marks[0].topPoints.length; i++) {
      expect(marks[0].bottomPoints[i].y).toBeGreaterThan(marks[0].topPoints[i].y); // SVG coords: larger y = lower on screen
    }
  });

  it('stacked areas: produces multiple AreaMarks for multi-series with stack: "zero"', () => {
    const spec = makeMultiSeriesSpec();
    spec.encoding.y!.stack = 'zero';
    const scales = computeScales(spec, chartArea, spec.data);
    const marks = computeAreaMarks(spec, scales, chartArea);

    expect(marks.length).toBeGreaterThanOrEqual(2);
    const seriesKeys = marks.map((m) => m.seriesKey).filter(Boolean);
    expect(seriesKeys).toContain('US');
    expect(seriesKeys).toContain('UK');
  });

  it('stacked (default): produces multiple AreaMarks for multi-series without an explicit stack', () => {
    // v8 VL-aligned default: multi-series with color stacks unless `stack: null | false`.
    const spec = makeMultiSeriesSpec();
    const scales = computeScales(spec, chartArea, spec.data);
    const marks = computeAreaMarks(spec, scales, chartArea);

    expect(marks).toHaveLength(2);
    const seriesKeys = marks.map((m) => m.seriesKey).filter(Boolean);
    expect(seriesKeys).toContain('US');
    expect(seriesKeys).toContain('UK');
    // Stacked layers should have different baselines (one stacks on top of the other)
    const firstBottom = marks[0].bottomPoints[0]?.y;
    const secondBottom = marks[1].bottomPoints[0]?.y;
    expect(firstBottom).not.toBe(secondBottom);
  });

  it('overlap (stack: null): every series shares the same baseline (no stacking offset)', () => {
    const spec = makeMultiSeriesSpec();
    spec.encoding.y!.stack = null;
    const scales = computeScales(spec, chartArea, spec.data);
    const marks = computeAreaMarks(spec, scales, chartArea);

    // All bottom points across all series should be at the same baseline.
    const baselines = new Set<number>();
    expect(marks.map((m) => m.seriesKey)).toEqual(['US', 'UK']);
    expect(marks).toHaveLength(2);
    for (const mark of marks) {
      expect(mark.bottomPoints).toHaveLength(3);
      for (const p of mark.bottomPoints) {
        baselines.add(p.y);
      }
    }
    expect(baselines.size).toBe(1);
  });

  it('overlap (stack: null): both series use their flat color at 12% opacity', () => {
    const spec = makeMultiSeriesSpec();
    spec.encoding.y!.stack = null;
    spec.encoding.color = {
      field: 'country',
      type: 'nominal',
      scale: { range: ['#146f86', '#9c3c26'] },
    };
    const scales = computeScales(spec, chartArea, spec.data);
    const marks = computeAreaMarks(spec, scales, chartArea);

    expect(marks.map(({ seriesKey, fill, fillOpacity }) => [seriesKey, fill, fillOpacity])).toEqual(
      [
        ['US', '#146f86', 0.12],
        ['UK', '#9c3c26', 0.12],
      ],
    );
  });

  it('stack: false opts into overlap rendering, same as stack: null', () => {
    const spec = makeMultiSeriesSpec();
    spec.encoding.y!.stack = false;
    const scales = computeScales(spec, chartArea, spec.data);
    const marks = computeAreaMarks(spec, scales, chartArea);

    expect(marks).toHaveLength(2);
    const baselines = new Set(marks.flatMap((m) => m.bottomPoints.map((p) => p.y)));
    expect(baselines.size).toBe(1);
  });

  it('stack: true opts into stacked rendering', () => {
    const spec = makeMultiSeriesSpec();
    spec.encoding.y!.stack = true;
    const scales = computeScales(spec, chartArea, spec.data);
    const marks = computeAreaMarks(spec, scales, chartArea);

    expect(marks).toHaveLength(2);
    // Stacked layers should have different baselines (one stacks on top of the other)
    const firstBottom = marks[0].bottomPoints[0]?.y;
    const secondBottom = marks[1].bottomPoints[0]?.y;
    expect(firstBottom).not.toBe(secondBottom);
  });

  it('solo (single series) uses the richer solo gradient', () => {
    const spec = makeSingleSeriesSpec();
    const scales = computeScales(spec, chartArea, spec.data);
    const marks = computeAreaMarks(spec, scales, chartArea);

    expect(marks).toHaveLength(1);
    const fill = marks[0].fill as { gradient: string; stops: { opacity?: number }[] };
    expect(fill.gradient).toBe('linear');
    // Solo stops are heavier than overlap stops since there's no overlap.
    expect(fill.stops[0].opacity).toBe(0.2);
    expect(fill.stops[fill.stops.length - 1].opacity).toBe(0);
  });

  it('stacked areas render flat, with no gradient fill', () => {
    const spec = makeMultiSeriesSpec();
    spec.encoding.y!.stack = 'zero';
    const scales = computeScales(spec, chartArea, spec.data);
    const marks = computeAreaMarks(spec, scales, chartArea);

    expect(marks.length).toBeGreaterThan(0);
    expect(marks.map((m) => m.seriesKey)).toEqual(['US', 'UK']);
    for (const mark of marks) {
      // A vertical gradient inside a stacked band reads as a value change
      // within the band, which is what the band's height already encodes.
      expect(typeof mark.fill).toBe('string');
      expect(mark.fillOpacity).toBe(0.92);
    }
  });

  it('stacked areas render flat in dark mode too', () => {
    const spec = makeMultiSeriesSpec();
    spec.encoding.y!.stack = 'zero';
    const scales = computeScales(spec, chartArea, spec.data);
    const marks = computeAreaMarks(spec, scales, chartArea, DARK_THEME);

    expect(marks.length).toBeGreaterThan(0);
    expect(marks.map((m) => m.seriesKey)).toEqual(['US', 'UK']);
    for (const mark of marks) {
      expect(typeof mark.fill).toBe('string');
      expect(mark.fillOpacity).toBe(0.92);
    }
  });

  it('stacked: markDef.fill string still overrides per-layer gradient', () => {
    const spec = makeMultiSeriesSpec();
    spec.encoding.y!.stack = 'zero';
    spec.markDef = { type: 'area', fill: '#ff00ff' };
    const scales = computeScales(spec, chartArea, spec.data);
    const marks = computeAreaMarks(spec, scales, chartArea);

    expect(marks.map((m) => m.seriesKey)).toEqual(['US', 'UK']);
    expect(marks).toHaveLength(2);
    for (const mark of marks) {
      expect(mark.fill).toBe('#ff00ff');
      // Falls back to the historical 0.7 fillOpacity when user supplies flat color
      expect(mark.fillOpacity).toBe(0.7);
    }
  });

  describe('x-axis sorting', () => {
    it('sorts unsorted temporal data for single area', () => {
      const spec: NormalizedChartSpec = {
        ...makeSingleSeriesSpec(),
        data: [
          { date: '2022-01-01', value: 30 },
          { date: '2020-01-01', value: 10 },
          { date: '2021-01-01', value: 40 },
        ],
      };
      const scales = computeScales(spec, chartArea, spec.data);
      const marks = computeAreaMarks(spec, scales, chartArea);

      expect(marks).toHaveLength(1);
      for (let i = 1; i < marks[0].topPoints.length; i++) {
        expect(marks[0].topPoints[i].x).toBeGreaterThan(marks[0].topPoints[i - 1].x);
      }
    });

    it('sorts unsorted temporal data for stacked area', () => {
      const base = makeMultiSeriesSpec();
      base.encoding.y!.stack = 'zero';
      const spec: NormalizedChartSpec = {
        ...base,
        data: [
          { date: '2022-01-01', value: 30, country: 'US' },
          { date: '2020-01-01', value: 10, country: 'US' },
          { date: '2021-01-01', value: 40, country: 'US' },
          { date: '2022-01-01', value: 45, country: 'UK' },
          { date: '2020-01-01', value: 15, country: 'UK' },
          { date: '2021-01-01', value: 35, country: 'UK' },
        ],
      };
      const scales = computeScales(spec, chartArea, spec.data);
      const marks = computeAreaMarks(spec, scales, chartArea);

      expect(marks.map((m) => m.seriesKey)).toEqual(['US', 'UK']);
      expect(marks).toHaveLength(2);
      for (const mark of marks) {
        for (let i = 1; i < mark.topPoints.length; i++) {
          expect(mark.topPoints[i].x).toBeGreaterThan(mark.topPoints[i - 1].x);
        }
      }
    });

    it('sorts unsorted temporal data for overlap (stack: null)', () => {
      const base = makeMultiSeriesSpec();
      base.encoding.y!.stack = null;
      const spec: NormalizedChartSpec = {
        ...base,
        data: [
          { date: '2022-01-01', value: 30, country: 'US' },
          { date: '2020-01-01', value: 10, country: 'US' },
          { date: '2021-01-01', value: 40, country: 'US' },
          { date: '2022-01-01', value: 45, country: 'UK' },
          { date: '2020-01-01', value: 15, country: 'UK' },
          { date: '2021-01-01', value: 35, country: 'UK' },
        ],
      };
      const scales = computeScales(spec, chartArea, spec.data);
      const marks = computeAreaMarks(spec, scales, chartArea);

      expect(marks).toHaveLength(2);
      expect(marks.map((m) => m.seriesKey)).toEqual(['US', 'UK']);
      for (const mark of marks) {
        for (let i = 1; i < mark.topPoints.length; i++) {
          expect(mark.topPoints[i].x).toBeGreaterThan(mark.topPoints[i - 1].x);
        }
      }
    });

    it('attaches sorted data rows on single area marks', () => {
      const spec: NormalizedChartSpec = {
        ...makeSingleSeriesSpec(),
        data: [
          { date: '2022-01-01', value: 30 },
          { date: '2020-01-01', value: 10 },
          { date: '2021-01-01', value: 40 },
        ],
      };
      const scales = computeScales(spec, chartArea, spec.data);
      const marks = computeAreaMarks(spec, scales, chartArea);

      const dates = marks[0].data!.map((r) => r.date);
      expect(dates).toEqual(['2020-01-01', '2021-01-01', '2022-01-01']);
    });

    it('sorts stacked area with 3+ series and shuffled dates', () => {
      const spec: NormalizedChartSpec = {
        markType: 'line',
        markDef: { type: 'line', point: true },
        data: [
          { date: '2022-01-01', value: 30, region: 'A' },
          { date: '2020-01-01', value: 10, region: 'A' },
          { date: '2021-01-01', value: 20, region: 'A' },
          { date: '2021-01-01', value: 25, region: 'B' },
          { date: '2022-01-01', value: 35, region: 'B' },
          { date: '2020-01-01', value: 15, region: 'B' },
          { date: '2022-01-01', value: 40, region: 'C' },
          { date: '2020-01-01', value: 5, region: 'C' },
          { date: '2021-01-01', value: 30, region: 'C' },
        ],
        encoding: {
          x: { field: 'date', type: 'temporal' },
          y: { field: 'value', type: 'quantitative', stack: 'zero' },
          color: { field: 'region', type: 'nominal' },
        },
        chrome: {},
        annotations: [],
        responsive: true,
        theme: {},
        darkMode: 'off',
        labels: { density: 'auto', format: '' },
      };
      const scales = computeScales(spec, chartArea, spec.data);
      const marks = computeAreaMarks(spec, scales, chartArea);

      expect(marks).toHaveLength(3);
      expect(marks.map((m) => m.seriesKey)).toEqual(['A', 'B', 'C']);
      for (const mark of marks) {
        for (let i = 1; i < mark.topPoints.length; i++) {
          expect(mark.topPoints[i].x).toBeGreaterThan(mark.topPoints[i - 1].x);
        }
      }
    });

    it('produces identical output for pre-sorted and shuffled single area data', () => {
      const preSorted = makeSingleSeriesSpec();
      const shuffled: NormalizedChartSpec = {
        ...preSorted,
        data: [
          { date: '2021-01-01', value: 40 },
          { date: '2020-01-01', value: 10 },
          { date: '2022-01-01', value: 30 },
        ],
      };

      const preSortedScales = computeScales(preSorted, chartArea, preSorted.data);
      const preSortedMarks = computeAreaMarks(preSorted, preSortedScales, chartArea);

      const shuffledScales = computeScales(shuffled, chartArea, shuffled.data);
      const shuffledMarks = computeAreaMarks(shuffled, shuffledScales, chartArea);

      expect(preSortedMarks[0].topPoints).toEqual(shuffledMarks[0].topPoints);
      expect(preSortedMarks[0].bottomPoints).toEqual(shuffledMarks[0].bottomPoints);
    });
  });

  it('stacked areas: each layer has different baselines', () => {
    const spec: NormalizedChartSpec = {
      ...makeMultiSeriesSpec(),
      markType: 'area',
      markDef: { type: 'area' },
    };
    spec.encoding.y!.stack = 'zero';
    const scales = computeScales(spec, chartArea, spec.data);
    const marks = computeAreaMarks(spec, scales, chartArea);

    // US sits on the zero baseline; UK starts where US ends and tops out at the sum.
    const y = scales.y!.scale as ScaleLinear<number, number>;
    const us = [10, 40, 30];
    const uk = [15, 35, 45];
    expect(
      marks.map((m) => [m.seriesKey, m.bottomPoints.map((p) => p.y), m.topPoints.map((p) => p.y)]),
    ).toEqual([
      ['US', us.map(() => y(0)), us.map((v) => y(v))],
      ['UK', us.map((v) => y(v)), us.map((v, i) => y(v + uk[i]))],
    ]);
  });

  it('stacked areas: y-domain covers the stacked sum, not individual max', () => {
    // Three series each with value 100 at the same x point. The stacked sum
    // is 300, so the y-scale domain must go up to at least 300. Without the
    // stacked domain fix, the domain only reaches 100 and the top layers clip.
    const spec: NormalizedChartSpec = {
      markType: 'area',
      markDef: { type: 'area' },
      data: [
        { date: '2020-01-01', value: 100, group: 'A' },
        { date: '2021-01-01', value: 100, group: 'A' },
        { date: '2020-01-01', value: 100, group: 'B' },
        { date: '2021-01-01', value: 100, group: 'B' },
        { date: '2020-01-01', value: 100, group: 'C' },
        { date: '2021-01-01', value: 100, group: 'C' },
      ],
      encoding: {
        x: { field: 'date', type: 'temporal' },
        y: { field: 'value', type: 'quantitative', stack: 'zero' },
        color: { field: 'group', type: 'nominal' },
      },
      chrome: {},
      annotations: [],
      responsive: true,
      theme: {},
      darkMode: 'off',
      labels: { density: 'auto', format: '' },
    };
    const scales = computeScales(spec, chartArea, spec.data);
    const marks = computeAreaMarks(spec, scales, chartArea);

    expect(marks).toHaveLength(3);

    // The topmost layer's top points should be within the chart area, not
    // clipped beyond it. With a proper stacked domain the y-scale covers
    // 0..300 (niced), so all pixel positions stay within bounds.
    const lastLayer = marks[marks.length - 1];
    expect(lastLayer.topPoints).toHaveLength(2);
    for (const pt of lastLayer.topPoints) {
      expect(pt.y).toBeGreaterThanOrEqual(chartArea.y);
      expect(pt.y).toBeLessThanOrEqual(chartArea.y + chartArea.height);
    }
  });

  it('returns empty marks for unparseable temporal data', () => {
    // Quarterly strings like '2022-Q1' are not valid Date strings. The engine
    // should handle this gracefully (empty marks) rather than crashing or
    // producing NaN-filled paths.
    const spec: NormalizedChartSpec = {
      markType: 'area',
      markDef: { type: 'area' },
      data: [
        { quarter: '2022-Q1', revenue: 45, segment: 'Services' },
        { quarter: '2022-Q2', revenue: 52, segment: 'Services' },
        { quarter: '2022-Q1', revenue: 120, segment: 'Products' },
        { quarter: '2022-Q2', revenue: 135, segment: 'Products' },
      ],
      encoding: {
        x: { field: 'quarter', type: 'temporal' },
        y: { field: 'revenue', type: 'quantitative' },
        color: { field: 'segment', type: 'nominal' },
      },
      chrome: {},
      annotations: [],
      responsive: true,
      theme: {},
      darkMode: 'off',
      labels: { density: 'auto', format: '' },
    };
    const scales = computeScales(spec, chartArea, spec.data);
    const marks = computeAreaMarks(spec, scales, chartArea);

    // Should produce empty marks since dates can't be parsed, not crash
    expect(marks).toHaveLength(0);
  });
});
