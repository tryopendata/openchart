/**
 * Text annotation anchors on a temporal axis (#141).
 *
 * Specs write temporal anchors as date strings. Earlier versions of the
 * editing API wrote epoch-ms numbers instead, and specs saved from those
 * edits must still place their annotations. A four-digit number keeps its
 * year meaning (`new Date("2024")`), the same rule the scales use for data.
 */

import type { ChartSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { compileChart } from '../../compile';
import { normalizeSpec } from '../../compiler/normalize';
import type { NormalizedChartSpec } from '../../compiler/types';
import { computeScales } from '../../layout/scales';
import { resolvePosition } from '../position';

const size = { width: 600, height: 400 };

function spec(x: string | number): ChartSpec {
  return {
    mark: 'line',
    data: [
      { date: '2024-01-01', value: 10 },
      { date: '2024-02-01', value: 20 },
      { date: '2024-03-01', value: 15 },
      { date: '2024-04-01', value: 30 },
    ],
    encoding: {
      x: { field: 'date', type: 'temporal' },
      y: { field: 'value', type: 'quantitative' },
    },
    annotations: [{ type: 'text', x, y: 15, text: 'Note' }],
  };
}

function anchorX(x: string | number): number | undefined {
  return compileChart(spec(x), size).annotations[0]?.dot?.x;
}

describe('temporal text annotation anchors', () => {
  it('places a date-string anchor', () => {
    expect(anchorX('2024-03-01')).toBeDefined();
  });

  it('places an epoch-ms anchor at the same x as the equivalent date string', () => {
    const fromString = anchorX('2024-03-01');
    expect(anchorX(Date.parse('2024-03-01'))).toBeCloseTo(fromString!, 6);
  });

  it('places an ISO timestamp anchor between data dates', () => {
    const mid = new Date((Date.parse('2024-02-01') + Date.parse('2024-03-01')) / 2).toISOString();
    const x = anchorX(mid);
    expect(x).toBeGreaterThan(anchorX('2024-02-01')!);
    expect(x).toBeLessThan(anchorX('2024-03-01')!);
  });
});

describe('resolvePosition on a time scale', () => {
  const yearly = normalizeSpec(
    {
      mark: 'line',
      data: [
        { year: '2020', v: 1 },
        { year: '2030', v: 2 },
      ],
      encoding: {
        x: { field: 'year', type: 'temporal' },
        y: { field: 'v', type: 'quantitative' },
      },
    },
    [],
  ) as NormalizedChartSpec;
  const scales = computeScales(yearly, { x: 0, y: 0, width: 1000, height: 100 }, yearly.data);

  it('keeps a four-digit number as a year', () => {
    expect(resolvePosition(2024, scales.x)).toBeCloseTo(resolvePosition('2024', scales.x)!, 6);
  });

  it('reads a larger number as epoch ms', () => {
    const ms = Date.parse('2024-01-01');
    expect(resolvePosition(ms, scales.x)).toBeCloseTo(resolvePosition('2024-01-01', scales.x)!, 6);
  });

  it('returns null for a value that is not a date', () => {
    expect(resolvePosition('not a date', scales.x)).toBeNull();
    expect(resolvePosition(Number.NaN, scales.x)).toBeNull();
  });
});
