import { timeFormatLocale, utcFormat } from 'd3-time-format';
import { describe, expect, it } from 'vitest';
import { LOCALE_DEFINITIONS } from '../definitions';
import { buildTemporalFormatter, formatDate, formatNumber, formatPercent } from '../format';
import { getNumberLocale, getTimeLocale } from '../format-locale';
import { SUPPORTED_LOCALES } from '../supported';

describe('frozen locale definitions', () => {
  it.each([
    ['en-US', '1,234.50', 'Mar 2024', '45%'],
    ['en-GB', '1,234.50', 'Mar 2024', '45%'],
    ['de-DE', '1.234,50', 'März 2024', '45 %'],
    ['fr-FR', '1 234,50', 'mars 2024', '45 %'],
    ['es-ES', '1.234,50', 'mar 2024', '45 %'],
    ['pt-BR', '1.234,50', 'mar. 2024', '45%'],
    ['pt-PT', '1 234,50', 'mar. 2024', '45%'],
    ['it-IT', '1.234,50', 'mar 2024', '45%'],
    ['nl-NL', '1.234,50', 'mrt 2024', '45%'],
  ])('formats %s from fixed definitions', (locale, number, month, percent) => {
    expect([
      formatNumber(1234.5, locale),
      formatDate('2024-03-01', locale, 'month'),
      formatNumber(-1234.5, locale),
      formatPercent(0.45, { locale }),
    ]).toEqual([number, month, `−${number}`, percent]);
  });
  it('freezes every definition and its nested data', () => {
    function frozen(value: unknown): boolean {
      if (value === null || typeof value !== 'object') return true;
      return Object.isFrozen(value) && Object.values(value).every(frozen);
    }
    expect(Object.keys(LOCALE_DEFINITIONS)).toEqual([...SUPPORTED_LOCALES]);
    expect(frozen(LOCALE_DEFINITIONS)).toBe(true);
  });
  it.each(['de', 'DE-de', 'xx-YY'])('formats aliases and fallbacks for %s', (locale) => {
    expect([
      getNumberLocale(locale).format(',.2f')(-1234.5),
      getTimeLocale(locale).utcFormat('%b %Y')(new Date('2024-03-01')),
    ]).toEqual(locale === 'xx-YY' ? ['−1,234.50', 'Mar 2024'] : ['−1.234,50', 'März 2024']);
  });
  it('matches the rendered US default patterns', () => {
    const def = LOCALE_DEFINITIONS['en-US'];
    expect(def.formats).toEqual({
      year: '%Y',
      quarter: '',
      month: '%b %Y',
      week: '%b %d',
      day: '%b %d, %Y',
      hour: '%b %d %H:%M',
      minute: '%H:%M',
    });
    expect(def.compactFormats).toEqual({
      year: '%Y',
      quarter: '',
      month: '%b',
      week: '%b %d',
      day: '%b %d',
      hour: '%H:%M',
      minute: '%H:%M',
    });
  });
  it('matches the default d3 US time locale exactly', () => {
    const def = LOCALE_DEFINITIONS['en-US'];
    const date = new Date('2024-03-05T13:04:00Z');
    const formatter = timeFormatLocale(def.time).utcFormat;
    expect(['%c', '%x', '%X', '%A %a %B %b %p'].map((pattern) => formatter(pattern)(date))).toEqual(
      ['%c', '%x', '%X', '%A %a %B %b %p'].map((pattern) => utcFormat(pattern)(date)),
    );
  });
  it('uses abbreviated Portuguese day periods', () => {
    expect([
      buildTemporalFormatter('%p', 'pt-PT')?.('2024-03-05T01:00:00Z'),
      buildTemporalFormatter('%p', 'pt-PT')?.('2024-03-05T13:00:00Z'),
    ]).toEqual(['a.m.', 'p.m.']);
  });
  it.each([
    ['de-DE', '5. März', '5. März 13:00', '5. März', 'Q1 2024'],
    ['nl-NL', '5 mrt', '5 mrt 13:00', '5 mrt', 'K1 2024'],
  ])('formats compact dates, hours, weeks and quarters for %s', (locale, compact, hour, week, quarter) => {
    expect([
      formatDate('2024-03-05', locale, undefined, true, true),
      formatDate('2024-03-05T13:00:00Z', locale, 'hour'),
      formatDate('2024-03-05', locale, 'week'),
      formatDate('2024-03-05', locale, 'quarter'),
    ]).toEqual([compact, hour, week, quarter]);
  });
});
