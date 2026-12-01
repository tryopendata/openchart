import { describe, expect, it } from 'vitest';
import { LOCALE_DEFINITIONS } from '../definitions';
import { formatDate, formatNumber } from '../format';
import { getNumberLocale, getTimeLocale } from '../format-locale';
import { SUPPORTED_LOCALES } from '../supported';

describe('frozen locale definitions', () => {
  it.each([
    ['en-US', '1,234.50', 'Mar 2024'],
    ['en-GB', '1,234.50', 'Mar 2024'],
    ['de-DE', '1.234,50', 'März 2024'],
    ['fr-FR', '1 234,50', 'mars 2024'],
    ['es-ES', '1.234,50', 'mar 2024'],
    ['pt-BR', '1.234,50', 'mar. 2024'],
    ['pt-PT', '1 234,50', 'mar. 2024'],
    ['it-IT', '1.234,50', 'mar 2024'],
    ['nl-NL', '1.234,50', 'mrt 2024'],
  ])('formats %s from fixed definitions', (locale, number, month) => {
    expect([formatNumber(1234.5, locale), formatDate('2024-03-01', locale, 'month')]).toEqual([
      number,
      month,
    ]);
  });
  it('freezes every definition and its nested data', () => {
    function frozen(value: unknown): boolean {
      if (value === null || typeof value !== 'object') return true;
      return Object.isFrozen(value) && Object.values(value).every(frozen);
    }
    expect(Object.keys(LOCALE_DEFINITIONS)).toEqual([...SUPPORTED_LOCALES]);
    expect(frozen(LOCALE_DEFINITIONS)).toBe(true);
  });
  it('reuses cached locale instances for aliases and default tags', () => {
    expect(getNumberLocale('de')).toBe(getNumberLocale('DE-de'));
    expect(getTimeLocale('de')).toBe(getTimeLocale('DE-de'));
    expect(getNumberLocale()).toBe(getNumberLocale('en-US'));
    expect(getTimeLocale()).toBe(getTimeLocale('xx-YY'));
  });
});
