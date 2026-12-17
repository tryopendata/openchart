import type { LineMark, PointMark } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import type { NormalizedChartSpec } from '../../../compiler/types';
import { computeScales } from '../../../layout/scales';
import { computeAreaMarks } from '../area';
import { computeLineMarks } from '../compute';
import {
  chartArea,
  fullStrategy,
  makeMissingDataSpec,
  makeMultiSeriesSpec,
  makeSingleSeriesSpec,
} from './line.test-support';

// ---------------------------------------------------------------------------
// Line mark computation tests
// ---------------------------------------------------------------------------

describe('computeLineMarks', () => {
  describe('single series', () => {
    it('produces one LineMark and PointMarks for each data point', () => {
      const spec = makeSingleSeriesSpec();
      const scales = computeScales(spec, chartArea, spec.data);
      const marks = computeLineMarks(spec, scales, chartArea, fullStrategy);

      const lineMarks = marks.filter((m): m is LineMark => m.type === 'line');
      const pointMarks = marks.filter((m): m is PointMark => m.type === 'point');

      expect(lineMarks).toHaveLength(1);
      expect(pointMarks).toHaveLength(3);
    });

    it('line mark has correct number of points', () => {
      const spec = makeSingleSeriesSpec();
      const scales = computeScales(spec, chartArea, spec.data);
      const marks = computeLineMarks(spec, scales, chartArea, fullStrategy);

      const lineMark = marks.find((m): m is LineMark => m.type === 'line')!;
      expect(lineMark.points).toHaveLength(3);
    });

    it('line mark points are within chart area bounds', () => {
      const spec = makeSingleSeriesSpec();
      const scales = computeScales(spec, chartArea, spec.data);
      const marks = computeLineMarks(spec, scales, chartArea, fullStrategy);

      const lineMark = marks.find((m): m is LineMark => m.type === 'line')!;
      for (const point of lineMark.points) {
        expect(point.x).toBeGreaterThanOrEqual(chartArea.x);
        expect(point.x).toBeLessThanOrEqual(chartArea.x + chartArea.width);
        // Y axis is inverted (higher values = lower y)
        expect(point.y).toBeGreaterThanOrEqual(chartArea.y);
        expect(point.y).toBeLessThanOrEqual(chartArea.y + chartArea.height);
      }
    });

    it('single series has no seriesKey', () => {
      const spec = makeSingleSeriesSpec();
      const scales = computeScales(spec, chartArea, spec.data);
      const marks = computeLineMarks(spec, scales, chartArea, fullStrategy);

      const lineMark = marks.find((m): m is LineMark => m.type === 'line')!;
      expect(lineMark.seriesKey).toBeUndefined();
    });

    it('visible point marks have filled opacity when point: true', () => {
      const spec = makeSingleSeriesSpec();
      const scales = computeScales(spec, chartArea, spec.data);
      const marks = computeLineMarks(spec, scales, chartArea, fullStrategy);

      const pointMarks = marks.filter((m): m is PointMark => m.type === 'point');
      for (const pm of pointMarks) {
        expect(pm.fillOpacity).toBe(1);
      }
    });
  });

  describe('multi-series', () => {
    it('produces separate LineMarks for each series', () => {
      const spec = makeMultiSeriesSpec();
      const scales = computeScales(spec, chartArea, spec.data);
      const marks = computeLineMarks(spec, scales, chartArea, fullStrategy);

      const lineMarks = marks.filter((m): m is LineMark => m.type === 'line');
      expect(lineMarks).toHaveLength(2);
    });

    it('each series has a distinct seriesKey', () => {
      const spec = makeMultiSeriesSpec();
      const scales = computeScales(spec, chartArea, spec.data);
      const marks = computeLineMarks(spec, scales, chartArea, fullStrategy);

      const lineMarks = marks.filter((m): m is LineMark => m.type === 'line');
      const keys = lineMarks.map((m) => m.seriesKey);
      expect(keys).toContain('US');
      expect(keys).toContain('UK');
    });

    it('each series has different stroke colors', () => {
      const spec = makeMultiSeriesSpec();
      const scales = computeScales(spec, chartArea, spec.data);
      const marks = computeLineMarks(spec, scales, chartArea, fullStrategy);

      const lineMarks = marks.filter((m): m is LineMark => m.type === 'line');
      expect(lineMarks[0].stroke).not.toBe(lineMarks[1].stroke);
    });

    it('produces point marks for all data points across all series', () => {
      const spec = makeMultiSeriesSpec();
      const scales = computeScales(spec, chartArea, spec.data);
      const marks = computeLineMarks(spec, scales, chartArea, fullStrategy);

      const pointMarks = marks.filter((m): m is PointMark => m.type === 'point');
      // 3 points per series * 2 series = 6
      expect(pointMarks).toHaveLength(6);
    });
  });

  describe('missing data', () => {
    it('breaks line at null values - fewer points in the line', () => {
      const spec = makeMissingDataSpec();
      const scales = computeScales(spec, chartArea, spec.data);
      const marks = computeLineMarks(spec, scales, chartArea, fullStrategy);

      expect(marks.filter((mark) => mark.type === 'line')).toHaveLength(0);
      expect(marks.filter((mark) => mark.type === 'point')).toHaveLength(2);
    });

    it('produces point marks only for valid data points', () => {
      const spec = makeMissingDataSpec();
      const scales = computeScales(spec, chartArea, spec.data);
      const marks = computeLineMarks(spec, scales, chartArea, fullStrategy);

      const pointMarks = marks.filter((m): m is PointMark => m.type === 'point');
      expect(pointMarks).toHaveLength(2);
    });
  });

  describe('x-axis sorting', () => {
    it('sorts unsorted temporal data so points increase left-to-right', () => {
      const spec: NormalizedChartSpec = {
        ...makeSingleSeriesSpec(),
        data: [
          { date: '2022-01-01', value: 30 },
          { date: '2020-01-01', value: 10 },
          { date: '2021-01-01', value: 40 },
        ],
      };
      const scales = computeScales(spec, chartArea, spec.data);
      const marks = computeLineMarks(spec, scales, chartArea, fullStrategy);

      const lineMark = marks.find((m): m is LineMark => m.type === 'line')!;
      // Points should have monotonically increasing x pixel values
      for (let i = 1; i < lineMark.points.length; i++) {
        expect(lineMark.points[i].x).toBeGreaterThan(lineMark.points[i - 1].x);
      }
    });

    it('sorts reverse-ordered dates correctly', () => {
      const spec: NormalizedChartSpec = {
        ...makeSingleSeriesSpec(),
        data: [
          { date: '2025-01-01', value: 50 },
          { date: '2024-01-01', value: 40 },
          { date: '2023-01-01', value: 30 },
          { date: '2022-01-01', value: 20 },
          { date: '2021-01-01', value: 10 },
        ],
      };
      const scales = computeScales(spec, chartArea, spec.data);
      const marks = computeLineMarks(spec, scales, chartArea, fullStrategy);

      const lineMark = marks.find((m): m is LineMark => m.type === 'line')!;
      expect(lineMark.points).toHaveLength(5);
      for (let i = 1; i < lineMark.points.length; i++) {
        expect(lineMark.points[i].x).toBeGreaterThan(lineMark.points[i - 1].x);
      }
    });

    it('sorts unsorted numeric x-axis data', () => {
      const spec: NormalizedChartSpec = {
        ...makeSingleSeriesSpec(),
        data: [
          { date: 2022, value: 30 },
          { date: 2020, value: 10 },
          { date: 2021, value: 40 },
        ],
        encoding: {
          x: { field: 'date', type: 'quantitative' },
          y: { field: 'value', type: 'quantitative' },
        },
      };
      const scales = computeScales(spec, chartArea, spec.data);
      const marks = computeLineMarks(spec, scales, chartArea, fullStrategy);

      const lineMark = marks.find((m): m is LineMark => m.type === 'line')!;
      for (let i = 1; i < lineMark.points.length; i++) {
        expect(lineMark.points[i].x).toBeGreaterThan(lineMark.points[i - 1].x);
      }
    });

    it('sorts each series independently in multi-series', () => {
      const spec: NormalizedChartSpec = {
        ...makeMultiSeriesSpec(),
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
      const marks = computeLineMarks(spec, scales, chartArea, fullStrategy);

      const lineMarks = marks.filter((m): m is LineMark => m.type === 'line');
      for (const lm of lineMarks) {
        for (let i = 1; i < lm.points.length; i++) {
          expect(lm.points[i].x).toBeGreaterThan(lm.points[i - 1].x);
        }
      }
    });

    it('attaches data rows in sorted order on marks', () => {
      const spec: NormalizedChartSpec = {
        ...makeSingleSeriesSpec(),
        data: [
          { date: '2022-01-01', value: 30 },
          { date: '2020-01-01', value: 10 },
          { date: '2021-01-01', value: 40 },
        ],
      };
      const scales = computeScales(spec, chartArea, spec.data);
      const marks = computeLineMarks(spec, scales, chartArea, fullStrategy);

      const lineMark = marks.find((m): m is LineMark => m.type === 'line')!;
      // The data array on the mark should be chronologically ordered
      const dates = lineMark.data!.map((r) => r.date);
      expect(dates).toEqual(['2020-01-01', '2021-01-01', '2022-01-01']);
    });

    it('sorts data before handling null y-value line breaks', () => {
      // Unsorted data with a null in the middle chronologically.
      // After sorting: 2020 (10), 2021 (null), 2022 (30) -> line breaks at 2021
      const spec: NormalizedChartSpec = {
        ...makeSingleSeriesSpec(),
        data: [
          { date: '2022-01-01', value: 30 },
          { date: '2021-01-01', value: null },
          { date: '2020-01-01', value: 10 },
        ],
      };
      const scales = computeScales(spec, chartArea, spec.data);
      const marks = computeLineMarks(spec, scales, chartArea, fullStrategy);

      expect(marks.filter((mark) => mark.type === 'line')).toHaveLength(0);
      const points = marks.filter((mark): mark is PointMark => mark.type === 'point');
      expect(points).toHaveLength(2);
      expect(points[1].cx).toBeGreaterThan(points[0].cx);
    });

    it('produces identical output for already-sorted data', () => {
      // Verify sorting doesn't break pre-sorted input (regression check)
      const sorted = makeSingleSeriesSpec(); // already chronological
      const shuffled: NormalizedChartSpec = {
        ...sorted,
        data: [
          { date: '2021-01-01', value: 40 },
          { date: '2020-01-01', value: 10 },
          { date: '2022-01-01', value: 30 },
        ],
      };

      const sortedScales = computeScales(sorted, chartArea, sorted.data);
      const sortedMarks = computeLineMarks(sorted, sortedScales, chartArea, fullStrategy);

      const shuffledScales = computeScales(shuffled, chartArea, shuffled.data);
      const shuffledMarks = computeLineMarks(shuffled, shuffledScales, chartArea, fullStrategy);

      const sortedLine = sortedMarks.find((m): m is LineMark => m.type === 'line')!;
      const shuffledLine = shuffledMarks.find((m): m is LineMark => m.type === 'line')!;

      // Both should produce the same pixel positions
      expect(sortedLine.points).toEqual(shuffledLine.points);
    });

    it('sorts within-year dates by month in multi-series', () => {
      const spec: NormalizedChartSpec = {
        ...makeMultiSeriesSpec(),
        data: [
          { date: '2020-12-01', value: 30, country: 'US' },
          { date: '2020-03-01', value: 10, country: 'US' },
          { date: '2020-07-01', value: 20, country: 'US' },
          { date: '2020-12-01', value: 45, country: 'UK' },
          { date: '2020-03-01', value: 15, country: 'UK' },
          { date: '2020-07-01', value: 25, country: 'UK' },
        ],
      };
      const scales = computeScales(spec, chartArea, spec.data);
      const marks = computeLineMarks(spec, scales, chartArea, fullStrategy);

      const lineMarks = marks.filter((m): m is LineMark => m.type === 'line');
      expect(lineMarks).toHaveLength(2);

      for (const lm of lineMarks) {
        // Data rows should be Mar -> Jul -> Dec
        const dates = lm.data!.map((r) => r.date);
        expect(dates).toEqual(['2020-03-01', '2020-07-01', '2020-12-01']);
      }
    });
  });

  describe('edge cases', () => {
    it('returns empty array when no x encoding', () => {
      const spec: NormalizedChartSpec = {
        markType: 'line',
        markDef: { type: 'line', point: true },
        data: [{ value: 10 }],
        encoding: {
          y: { field: 'value', type: 'quantitative' },
        },
        chrome: {},
        annotations: [],
        responsive: true,
        theme: {},
        darkMode: 'off',
        labels: { density: 'auto', format: '' },
      };
      const scales = computeScales(spec, chartArea, spec.data);
      const marks = computeLineMarks(spec, scales, chartArea, fullStrategy);
      expect(marks).toHaveLength(0);
    });

    it('returns empty array for empty data', () => {
      const spec: NormalizedChartSpec = {
        markType: 'line',
        markDef: { type: 'line', point: true },
        data: [],
        encoding: {
          x: { field: 'date', type: 'temporal' },
          y: { field: 'value', type: 'quantitative' },
        },
        chrome: {},
        annotations: [],
        responsive: true,
        theme: {},
        darkMode: 'off',
        labels: { density: 'auto', format: '' },
      };
      const scales = computeScales(spec, chartArea, spec.data);
      const marks = computeLineMarks(spec, scales, chartArea, fullStrategy);
      expect(marks).toHaveLength(0);
    });
  });
});

// ---------------------------------------------------------------------------
// seriesStyles tests
// ---------------------------------------------------------------------------

describe('seriesStyles', () => {
  it('applies dashed line style to a specific series', () => {
    const spec = makeMultiSeriesSpec();
    spec.seriesStyles = { UK: { lineStyle: 'dashed' } };
    const scales = computeScales(spec, chartArea, spec.data);
    const marks = computeLineMarks(spec, scales, chartArea, fullStrategy);

    const lineMarks = marks.filter((m): m is LineMark => m.type === 'line');
    const ukLine = lineMarks.find((m) => m.seriesKey === 'UK');
    const usLine = lineMarks.find((m) => m.seriesKey === 'US');

    expect(ukLine?.strokeDasharray).toBe('6 4');
    expect(usLine?.strokeDasharray).toBeUndefined();
  });

  it('applies dotted line style', () => {
    const spec = makeMultiSeriesSpec();
    spec.seriesStyles = { US: { lineStyle: 'dotted' } };
    const scales = computeScales(spec, chartArea, spec.data);
    const marks = computeLineMarks(spec, scales, chartArea, fullStrategy);

    const usLine = marks.find((m): m is LineMark => m.type === 'line' && m.seriesKey === 'US');
    expect(usLine?.strokeDasharray).toBe('2 3');
  });

  it('hides point markers when showPoints is false', () => {
    const spec = makeMultiSeriesSpec();
    spec.seriesStyles = { UK: { showPoints: false } };
    const scales = computeScales(spec, chartArea, spec.data);
    const marks = computeLineMarks(spec, scales, chartArea, fullStrategy);

    const ukPoints = marks.filter(
      (m): m is PointMark => m.type === 'point' && m.data.country === 'UK',
    );
    const usPoints = marks.filter(
      (m): m is PointMark => m.type === 'point' && m.data.country === 'US',
    );

    // UK points should have r=0 (hidden)
    expect(ukPoints.every((p) => p.r === 0)).toBe(true);
    // US points should still have default radius
    expect(usPoints.every((p) => p.r > 0)).toBe(true);
  });

  it('overrides strokeWidth for a series', () => {
    const spec = makeMultiSeriesSpec();
    spec.seriesStyles = { UK: { strokeWidth: 1.5 } };
    const scales = computeScales(spec, chartArea, spec.data);
    const marks = computeLineMarks(spec, scales, chartArea, fullStrategy);

    const lineMarks = marks.filter((m): m is LineMark => m.type === 'line');
    const ukLine = lineMarks.find((m) => m.seriesKey === 'UK');
    const usLine = lineMarks.find((m) => m.seriesKey === 'US');

    expect(ukLine?.strokeWidth).toBe(1.5);
    expect(usLine?.strokeWidth).toBe(2); // default
  });

  it('sets opacity on a series', () => {
    const spec = makeMultiSeriesSpec();
    spec.seriesStyles = { UK: { opacity: 0.5 } };
    const scales = computeScales(spec, chartArea, spec.data);
    const marks = computeLineMarks(spec, scales, chartArea, fullStrategy);

    const ukLine = marks.find((m): m is LineMark => m.type === 'line' && m.seriesKey === 'UK');
    const usLine = marks.find((m): m is LineMark => m.type === 'line' && m.seriesKey === 'US');

    expect(ukLine?.opacity).toBe(0.5);
    expect(usLine?.opacity).toBeUndefined();
  });

  it('combines multiple style overrides on the same series', () => {
    const spec = makeMultiSeriesSpec();
    spec.seriesStyles = {
      UK: { lineStyle: 'dashed', showPoints: false, strokeWidth: 1, opacity: 0.6 },
    };
    const scales = computeScales(spec, chartArea, spec.data);
    const marks = computeLineMarks(spec, scales, chartArea, fullStrategy);

    const ukLine = marks.find((m): m is LineMark => m.type === 'line' && m.seriesKey === 'UK');
    expect(ukLine?.strokeDasharray).toBe('6 4');
    expect(ukLine?.strokeWidth).toBe(1);
    expect(ukLine?.opacity).toBe(0.6);

    const ukPoints = marks.filter(
      (m): m is PointMark => m.type === 'point' && m.data.country === 'UK',
    );
    expect(ukPoints.every((p) => p.r === 0)).toBe(true);
  });

  it('does not apply styles when seriesStyles is empty', () => {
    const spec = makeMultiSeriesSpec();
    spec.seriesStyles = {};
    const scales = computeScales(spec, chartArea, spec.data);
    const marks = computeLineMarks(spec, scales, chartArea, fullStrategy);

    const lineMarks = marks.filter((m): m is LineMark => m.type === 'line');
    for (const line of lineMarks) {
      expect(line.strokeDasharray).toBeUndefined();
      expect(line.opacity).toBeUndefined();
      expect(line.strokeWidth).toBe(2);
    }
  });
});

// ---------------------------------------------------------------------------
// Sequential (quantitative) color
// ---------------------------------------------------------------------------

describe('sequential color encoding', () => {
  function makeSequentialColorSpec(): NormalizedChartSpec {
    return {
      markType: 'line',
      markDef: { type: 'line' },
      data: [
        { date: '2020-01-01', value: 10 },
        { date: '2021-01-01', value: 40 },
        { date: '2022-01-01', value: 30 },
      ],
      encoding: {
        x: { field: 'date', type: 'temporal' },
        y: { field: 'value', type: 'quantitative' },
        color: { field: 'value', type: 'quantitative' },
      },
      chrome: {},
      annotations: [],
      responsive: true,
      theme: {},
      darkMode: 'off',
      labels: { density: 'auto', format: '' },
    };
  }

  it('produces a single line mark (no grouping) with sequential color', () => {
    const spec = makeSequentialColorSpec();
    const scales = computeScales(spec, chartArea, spec.data);
    const marks = computeLineMarks(spec, scales, chartArea, fullStrategy);

    const lineMarks = marks.filter((m): m is LineMark => m.type === 'line');
    expect(lineMarks).toHaveLength(1);
    // Should not group into multiple series
    expect(lineMarks[0].seriesKey).toBeUndefined();
  });

  it('auto-shows point marks for sequential color', () => {
    const spec = makeSequentialColorSpec();
    // markDef.point is NOT set, but points should appear anyway for sequential color
    const scales = computeScales(spec, chartArea, spec.data);
    const marks = computeLineMarks(spec, scales, chartArea, fullStrategy);

    const pointMarks = marks.filter((m): m is PointMark => m.type === 'point');
    expect(pointMarks).toHaveLength(3);
    // Points should be visible (r > 0)
    expect(pointMarks.every((p) => p.r > 0)).toBe(true);
  });

  it('assigns different colors to points based on data value', () => {
    const spec = makeSequentialColorSpec();
    const scales = computeScales(spec, chartArea, spec.data);
    const marks = computeLineMarks(spec, scales, chartArea, fullStrategy);

    const pointMarks = marks.filter((m): m is PointMark => m.type === 'point');
    // The three points have values 10, 40, 30 so should get distinct colors
    const colors = pointMarks.map((p) => p.fill);
    // Min (10) and max (40) should definitely differ
    expect(colors[0]).not.toBe(colors[1]);
  });

  it('handles NaN values gracefully in sequential color', () => {
    const spec = makeSequentialColorSpec();
    spec.data = [
      { date: '2020-01-01', value: 10 },
      { date: '2021-01-01', value: 'not a number' },
      { date: '2022-01-01', value: 30 },
    ];
    const scales = computeScales(spec, chartArea, spec.data);
    // Should not throw
    const marks = computeLineMarks(spec, scales, chartArea, fullStrategy);
    const pointMarks = marks.filter((m): m is PointMark => m.type === 'point');
    // All points should have a valid fill color (string)
    for (const p of pointMarks) {
      expect(typeof p.fill).toBe('string');
      expect(p.fill.length).toBeGreaterThan(0);
    }
  });
});

describe('line and area numeric observations', () => {
  it.each([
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
  ])('does not turn %s into a measured line or area point', (value) => {
    const spec = makeSingleSeriesSpec();
    spec.encoding.x = { field: 'x', type: 'quantitative' };
    spec.data = [
      { x: 0, value: 0 },
      { x: 1, value },
      { x: 2, value: ' 20 ' },
    ];
    const scales = computeScales(spec, chartArea, spec.data);
    const marks = computeLineMarks(spec, scales, chartArea, fullStrategy);
    expect(marks.filter((mark) => mark.type === 'line')).toHaveLength(0);
    const points = marks.filter((mark): mark is PointMark => mark.type === 'point');
    expect(points.map((point) => point.data.x)).toEqual([0, 2]);
    expect(points.every((point) => Number.isFinite(point.cx) && Number.isFinite(point.cy))).toBe(
      true,
    );
    const areas = computeAreaMarks(
      { ...spec, markType: 'area', markDef: { type: 'area' } },
      scales,
      chartArea,
      fullStrategy,
    );
    expect(areas).toHaveLength(0);
  });

  it('leaves a shared gap in a stack when an authored boundary observation is missing', () => {
    const spec = makeMultiSeriesSpec();
    spec.markType = 'area';
    spec.markDef = { type: 'area' };
    spec.encoding.x = { field: 'x', type: 'quantitative' };
    spec.data = ['US', 'UK'].flatMap((country) =>
      [0, 1, 2].map((x) => ({
        country,
        x,
        value: x === 1 && country === 'US' ? ' ' : country === 'US' ? 10 : 20,
      })),
    );
    const scales = computeScales(spec, chartArea, spec.data);
    const marks = computeAreaMarks(spec, scales, chartArea, fullStrategy);
    expect(marks).toHaveLength(0);
  });

  it('does not fill an interval down to zero when its authored lower bound is missing', () => {
    const spec = makeSingleSeriesSpec();
    spec.markType = 'area';
    spec.markDef = { type: 'area' };
    spec.encoding.x = { field: 'x', type: 'quantitative' };
    spec.encoding.y2 = { field: 'lower', type: 'quantitative' };
    spec.data = [
      { x: 0, value: 20, lower: 10 },
      { x: 1, value: 20, lower: ' ' },
      { x: 2, value: 20, lower: 10 },
    ];
    const scales = computeScales(spec, chartArea, spec.data);
    const marks = computeAreaMarks(spec, scales, chartArea, fullStrategy);
    expect(marks).toHaveLength(0);
  });
});
