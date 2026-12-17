import type { AxisTick } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { effectiveDensity, thinTicksUntilFit, ticksOverlap } from '../layout/axes';

// ---------------------------------------------------------------------------
// effectiveDensity unit tests
// ---------------------------------------------------------------------------

describe('effectiveDensity', () => {
  const MINIMAL_THRESHOLD = 120;
  const REDUCED_THRESHOLD = 200;

  it('returns base density when axis length exceeds all thresholds', () => {
    expect(effectiveDensity('full', 500, MINIMAL_THRESHOLD, REDUCED_THRESHOLD)).toBe('full');
    expect(effectiveDensity('reduced', 500, MINIMAL_THRESHOLD, REDUCED_THRESHOLD)).toBe('reduced');
    expect(effectiveDensity('minimal', 500, MINIMAL_THRESHOLD, REDUCED_THRESHOLD)).toBe('minimal');
  });

  it('forces minimal density below the minimal threshold', () => {
    expect(effectiveDensity('full', 80, MINIMAL_THRESHOLD, REDUCED_THRESHOLD)).toBe('minimal');
    expect(effectiveDensity('reduced', 80, MINIMAL_THRESHOLD, REDUCED_THRESHOLD)).toBe('minimal');
    expect(effectiveDensity('minimal', 80, MINIMAL_THRESHOLD, REDUCED_THRESHOLD)).toBe('minimal');
  });

  it('caps at reduced density between thresholds', () => {
    // 'full' base should step down to 'reduced'
    expect(effectiveDensity('full', 160, MINIMAL_THRESHOLD, REDUCED_THRESHOLD)).toBe('reduced');
  });

  it('does not increase density beyond base when between thresholds', () => {
    // 'minimal' base should stay 'minimal' even between thresholds
    expect(effectiveDensity('minimal', 160, MINIMAL_THRESHOLD, REDUCED_THRESHOLD)).toBe('minimal');
    // 'reduced' base should stay 'reduced'
    expect(effectiveDensity('reduced', 160, MINIMAL_THRESHOLD, REDUCED_THRESHOLD)).toBe('reduced');
  });

  it('handles exact threshold boundaries', () => {
    // At exactly the minimal threshold, we're NOT below it
    expect(effectiveDensity('full', 120, MINIMAL_THRESHOLD, REDUCED_THRESHOLD)).toBe('reduced');
    // At exactly the reduced threshold, we're NOT below it
    expect(effectiveDensity('full', 200, MINIMAL_THRESHOLD, REDUCED_THRESHOLD)).toBe('full');
  });

  it('handles zero and negative lengths', () => {
    expect(effectiveDensity('full', 0, MINIMAL_THRESHOLD, REDUCED_THRESHOLD)).toBe('minimal');
    expect(effectiveDensity('full', -10, MINIMAL_THRESHOLD, REDUCED_THRESHOLD)).toBe('minimal');
  });

  it('works with custom thresholds (x-axis uses different values)', () => {
    const X_MINIMAL = 150;
    const X_REDUCED = 300;

    expect(effectiveDensity('full', 100, X_MINIMAL, X_REDUCED)).toBe('minimal');
    expect(effectiveDensity('full', 200, X_MINIMAL, X_REDUCED)).toBe('reduced');
    expect(effectiveDensity('full', 400, X_MINIMAL, X_REDUCED)).toBe('full');
  });
});

// ---------------------------------------------------------------------------
// ticksOverlap unit tests
// ---------------------------------------------------------------------------

describe('ticksOverlap', () => {
  const fontSize = 12;
  const fontWeight = 400;

  it('returns false for empty or single tick', () => {
    expect(ticksOverlap([], fontSize, fontWeight)).toBe(false);
    expect(ticksOverlap([{ value: 0, position: 100, label: 'A' }], fontSize, fontWeight)).toBe(
      false,
    );
  });

  it('returns false when ticks are well-spaced', () => {
    const ticks: AxisTick[] = [
      { value: 0, position: 0, label: 'A' },
      { value: 1, position: 200, label: 'B' },
      { value: 2, position: 400, label: 'C' },
    ];
    expect(ticksOverlap(ticks, fontSize, fontWeight)).toBe(false);
  });

  it('returns true when ticks are too close together', () => {
    const ticks: AxisTick[] = [
      { value: 0, position: 0, label: 'January 2025' },
      { value: 1, position: 30, label: 'February 2025' },
      { value: 2, position: 60, label: 'March 2025' },
    ];
    expect(ticksOverlap(ticks, fontSize, fontWeight)).toBe(true);
  });

  it('uses measureText when provided', () => {
    const ticks: AxisTick[] = [
      { value: 0, position: 0, label: 'A' },
      { value: 1, position: 100, label: 'B' },
    ];

    // With a measureText that reports very wide labels, they should overlap
    const wideMeasure = () => ({ width: 200, height: 12 });
    expect(ticksOverlap(ticks, fontSize, fontWeight, wideMeasure)).toBe(true);

    // With a measureText that reports very narrow labels, they should not overlap
    const narrowMeasure = () => ({ width: 1, height: 12 });
    expect(ticksOverlap(ticks, fontSize, fontWeight, narrowMeasure)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// thinTicksUntilFit unit tests
// ---------------------------------------------------------------------------

describe('thinTicksUntilFit', () => {
  const fontSize = 12;
  const fontWeight = 400;

  it('returns original array when no overlap', () => {
    const ticks: AxisTick[] = [
      { value: 0, position: 0, label: 'A' },
      { value: 1, position: 200, label: 'B' },
      { value: 2, position: 400, label: 'C' },
    ];
    const result = thinTicksUntilFit(ticks, fontSize, fontWeight);
    expect(result).toBe(ticks); // Same reference, not a copy
  });

  it('thins overlapping ticks while keeping first and last', () => {
    // Ticks at 10px intervals with long labels that will overlap
    const ticks: AxisTick[] = Array.from({ length: 8 }, (_, i) => ({
      value: i,
      position: i * 10,
      label: 'Long Label Text',
    }));

    const result = thinTicksUntilFit(ticks, fontSize, fontWeight);

    // Should have fewer ticks than the original
    expect(result.length).toBeLessThan(ticks.length);
    // Should always keep first and last
    expect(result[0]).toBe(ticks[0]);
    expect(result[result.length - 1]).toBe(ticks[ticks.length - 1]);
    // Should have at least MIN_TICK_COUNT (2)
    expect(result.length).toBeGreaterThanOrEqual(2);
  });

  it('returns at least 2 ticks even when labels are very wide', () => {
    const ticks: AxisTick[] = [
      { value: 0, position: 0, label: 'Very Long Label That Is Wide' },
      { value: 1, position: 5, label: 'Another Very Long Label' },
      { value: 2, position: 10, label: 'Yet Another Long Label Here' },
    ];
    const result = thinTicksUntilFit(ticks, fontSize, fontWeight);
    expect(result.length).toBeGreaterThanOrEqual(2);
  });
});

// ---------------------------------------------------------------------------
// Vertical orientation overlap detection
// ---------------------------------------------------------------------------

describe('ticksOverlap with vertical orientation', () => {
  const fontSize = 12;
  const fontWeight = 400;

  it('returns false when vertical ticks have sufficient spacing', () => {
    // Labels at 30px intervals with 12px font (14.4px with lineHeight)
    const ticks: AxisTick[] = [
      { value: 0, position: 0, label: '100' },
      { value: 1, position: 30, label: '200' },
      { value: 2, position: 60, label: '300' },
      { value: 3, position: 90, label: '400' },
      { value: 4, position: 120, label: '500' },
    ];
    expect(ticksOverlap(ticks, fontSize, fontWeight, undefined, 'vertical')).toBe(false);
  });

  it('returns true when vertical ticks are too close', () => {
    // Labels at 10px intervals with 12px font - should overlap vertically
    const ticks: AxisTick[] = [
      { value: 0, position: 0, label: '100' },
      { value: 1, position: 10, label: '200' },
      { value: 2, position: 20, label: '300' },
    ];
    expect(ticksOverlap(ticks, fontSize, fontWeight, undefined, 'vertical')).toBe(true);
  });

  it('ignores label text width for vertical orientation', () => {
    // Very wide labels but well-spaced vertically - should NOT overlap
    const ticks: AxisTick[] = [
      { value: 0, position: 0, label: 'Very Long Label Text Here' },
      { value: 1, position: 40, label: 'Another Very Long Label' },
      { value: 2, position: 80, label: 'Yet Another Long Label' },
    ];
    // Horizontal would detect overlap, vertical should not
    expect(ticksOverlap(ticks, fontSize, fontWeight, undefined, 'horizontal')).toBe(true);
    expect(ticksOverlap(ticks, fontSize, fontWeight, undefined, 'vertical')).toBe(false);
  });
});
