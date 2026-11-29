import type { ChartSpec } from '@opendata-ai/openchart-core';
import { compileChart } from '@opendata-ai/openchart-engine';
import { describe, expect, it } from 'vitest';
import { invertScale } from '../interactions/invert';

describe('invertScale', () => {
  describe('continuous (linear interpolation)', () => {
    it('returns midpoint data value for midpoint pixel', () => {
      const result = invertScale(
        { topPixel: 0, bottomPixel: 400, topData: 0, bottomData: 100 },
        200,
      );
      expect(result).toBe(50);
    });

    it('returns topData at topPixel', () => {
      const result = invertScale({ topPixel: 0, bottomPixel: 400, topData: 0, bottomData: 100 }, 0);
      expect(result).toBe(0);
    });

    it('returns bottomData at bottomPixel', () => {
      const result = invertScale(
        { topPixel: 0, bottomPixel: 400, topData: 0, bottomData: 100 },
        400,
      );
      expect(result).toBe(100);
    });

    it('handles inverted y-axis (topData > bottomData)', () => {
      const result = invertScale(
        { topPixel: 50, bottomPixel: 350, topData: 100, bottomData: 0 },
        200,
      );
      expect(result).toBe(50);
    });

    it('returns topData when span is zero', () => {
      const result = invertScale(
        { topPixel: 100, bottomPixel: 100, topData: 42, bottomData: 99 },
        100,
      );
      expect(result).toBe(42);
    });

    it('extrapolates beyond range', () => {
      const result = invertScale(
        { topPixel: 0, bottomPixel: 200, topData: 0, bottomData: 100 },
        400,
      );
      expect(result).toBe(200);
    });
  });

  describe('band/point (snap to nearest)', () => {
    it('snaps to nearest domain value', () => {
      const result = invertScale(
        {
          topPixel: 0,
          bottomPixel: 300,
          topData: 0,
          bottomData: 0,
          domain: ['A', 'B', 'C'],
          positions: [50, 150, 250],
        },
        140,
      );
      expect(result).toBe('B');
    });

    it('snaps to first value when pixel is before all positions', () => {
      const result = invertScale(
        {
          topPixel: 0,
          bottomPixel: 300,
          topData: 0,
          bottomData: 0,
          domain: ['A', 'B', 'C'],
          positions: [50, 150, 250],
        },
        0,
      );
      expect(result).toBe('A');
    });

    it('snaps to last value when pixel is after all positions', () => {
      const result = invertScale(
        {
          topPixel: 0,
          bottomPixel: 300,
          topData: 0,
          bottomData: 0,
          domain: ['A', 'B', 'C'],
          positions: [50, 150, 250],
        },
        300,
      );
      expect(result).toBe('C');
    });

    it('returns exact match on position', () => {
      const result = invertScale(
        {
          topPixel: 0,
          bottomPixel: 300,
          topData: 0,
          bottomData: 0,
          domain: ['X', 'Y', 'Z'],
          positions: [50, 150, 250],
        },
        150,
      );
      expect(result).toBe('Y');
    });

    it('handles numeric domain values', () => {
      const result = invertScale(
        {
          topPixel: 0,
          bottomPixel: 200,
          topData: 0,
          bottomData: 0,
          domain: [2020, 2021, 2022],
          positions: [33, 100, 167],
        },
        110,
      );
      expect(result).toBe(2021);
    });

    it('returns topData for empty domain/positions arrays', () => {
      const result = invertScale(
        {
          topPixel: 0,
          bottomPixel: 300,
          topData: 42,
          bottomData: 0,
          domain: [],
          positions: [],
        },
        150,
      );
      expect(result).toBe(21);
    });
  });

  describe('non-linear continuous scales', () => {
    it('log scale: midpoint pixel produces geometric mean, not arithmetic', () => {
      const result = invertScale(
        { topPixel: 0, bottomPixel: 400, topData: 1, bottomData: 1000, scaleType: 'log' },
        200,
      );
      expect(result).toBeCloseTo(Math.sqrt(1000), 5);
    });

    it('log scale: endpoints produce exact values', () => {
      const top = invertScale(
        { topPixel: 0, bottomPixel: 400, topData: 1, bottomData: 1000, scaleType: 'log' },
        0,
      );
      expect(top).toBeCloseTo(1, 10);
      const bottom = invertScale(
        { topPixel: 0, bottomPixel: 400, topData: 1, bottomData: 1000, scaleType: 'log' },
        400,
      );
      expect(bottom).toBeCloseTo(1000, 10);
    });

    it('sqrt scale: midpoint pixel produces correct inverse', () => {
      const result = invertScale(
        { topPixel: 0, bottomPixel: 400, topData: 0, bottomData: 100, scaleType: 'sqrt' },
        200,
      );
      expect(result).toBeCloseTo(25, 5);
    });

    it('symlog scale: endpoints produce exact values', () => {
      const top = invertScale(
        { topPixel: 0, bottomPixel: 400, topData: 0, bottomData: 1000, scaleType: 'symlog' },
        0,
      );
      expect(top).toBeCloseTo(0, 10);
      const bottom = invertScale(
        { topPixel: 0, bottomPixel: 400, topData: 0, bottomData: 1000, scaleType: 'symlog' },
        400,
      );
      expect(bottom).toBeCloseTo(1000, 5);
    });
  });

  describe('temporal scales (spec values are ISO date strings)', () => {
    // Jan 1 and Apr 1 2024, UTC. The engine places a temporal annotation
    // anchor from a date string, so an edit must emit one, not epoch ms.
    const jan = Date.UTC(2024, 0, 1);
    const apr = Date.UTC(2024, 3, 1);

    it.each(['utc', 'time'] as const)('%s scale returns an ISO string for the instant', (type) => {
      const result = invertScale(
        { topPixel: 0, bottomPixel: 400, topData: jan, bottomData: apr, scaleType: type },
        200,
      );
      expect(typeof result).toBe('string');
      expect(Date.parse(result as string)).toBe(jan + (apr - jan) / 2);
    });

    it('returns the endpoint date exactly', () => {
      const result = invertScale(
        { topPixel: 0, bottomPixel: 400, topData: jan, bottomData: apr, scaleType: 'utc' },
        0,
      );
      expect(result).toBe('2024-01-01T00:00:00.000Z');
    });

    it('returns an ISO string when the pixel span is zero', () => {
      const result = invertScale(
        { topPixel: 100, bottomPixel: 100, topData: jan, bottomData: apr, scaleType: 'utc' },
        100,
      );
      expect(result).toBe('2024-01-01T00:00:00.000Z');
    });
  });
});

describe('edit round trip on a temporal axis', () => {
  const withNote = (x: string | number): ChartSpec => ({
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
  });
  const size = { width: 600, height: 400 };

  it('a note added at a pixel compiles back to that pixel', () => {
    const layout = compileChart(withNote('2024-03-01'), size);
    const pixel = layout.area.x + layout.area.width / 2;
    const x = invertScale(layout.xInvert!, pixel);

    const placed = compileChart(withNote(x), size).annotations[0];
    expect(placed?.dot?.x).toBeCloseTo(pixel, 6);
  });
});
