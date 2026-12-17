import type { SparklineColumnConfig } from '@opendata-ai/openchart-core';
import { formatNumber, resolveTheme } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { computeSparkline } from '../sparkline';

const config: SparklineColumnConfig = { type: 'line' };

function endLabels(values: number[], locale?: string) {
  const result = computeSparkline(values, config, resolveTheme({ locale }), false);
  return [result?.formattedStartValue, result?.formattedEndValue];
}

describe('sparkline end labels use the library locale formatter', () => {
  it('matches formatNumber for de-DE, including the locale minus sign', () => {
    expect(endLabels([-1234, 5678], 'de-DE')).toEqual([
      formatNumber(-1234, 'de-DE'),
      formatNumber(5678, 'de-DE'),
    ]);
    expect(endLabels([-1234, 5678], 'de-DE')[0]).toBe('−1.234');
  });

  it('groups four-digit values in es-ES like the table does', () => {
    // Intl leaves four-digit es-ES numbers ungrouped; the library groups them.
    expect(endLabels([1, 1234], 'es-ES')[1]).toBe('1.234');
    expect(formatNumber(1234, 'es-ES')).toBe('1.234');
  });

  it('keeps en-US grouping and matches the table formatter for negatives', () => {
    expect(endLabels([1234, 5678])).toEqual(['1,234', '5,678']);
    expect(endLabels([-1234, 5678])[0]).toBe('−1,234');
    expect(formatNumber(-1234, 'en-US')).toBe('−1,234');
  });

  it('keeps every digit of integers past 12 significant digits', () => {
    expect(endLabels([1, 1234567890123], 'de-DE')[1]).toBe('1.234.567.890.123');
  });

  it('rounds half values away from zero', () => {
    expect(endLabels([-1234.5, 1234.5], 'de-DE')).toEqual(['−1.235', '1.235']);
  });
});
