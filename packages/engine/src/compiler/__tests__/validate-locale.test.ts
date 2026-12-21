import { describe, expect, it } from 'vitest';
import { compileChart, compileLayer } from '../../compile';
import { validateSpec } from '../validate';
import { isLocaleWarning, localeWarnings } from '../validation/locale';

const supported = 'en-US, en-GB, de-DE, fr-FR, es-ES, pt-BR, pt-PT, it-IT, nl-NL';
const spec = {
  mark: 'bar',
  data: [{ x: 'A', y: 1 }],
  encoding: { x: { field: 'x', type: 'nominal' }, y: { field: 'y', type: 'quantitative' } },
};
const warning = (locale: string): string =>
  `locale "${locale}" is not supported; using en-US. Supported: ${supported}`;

describe('locale warnings', () => {
  it('identifies locale warnings without treating other warnings as locale warnings', () => {
    expect([isLocaleWarning(warning('de-CH')), isLocaleWarning('Other warning')]).toEqual([
      true,
      false,
    ]);
  });
  it.each([
    { locale: 42, path: '/locale' },
    { locale: null, path: '/locale' },
    { locale: 42, path: '/theme/locale' },
    { locale: null, path: '/theme/locale' },
  ])('rejects $locale at $path', ({ locale, path }) => {
    const authored = path === '/locale' ? { ...spec, locale } : { ...spec, theme: { locale } };
    expect(validateSpec(authored)).toEqual({
      valid: false,
      spec: null,
      errors: [
        {
          path,
          code: 'INVALID_TYPE',
          message: 'locale must be a string such as "de-DE"',
          suggestion: 'Use a string such as "de-DE".',
        },
      ],
    });
    expect(() => compileChart(authored, { width: 600, height: 400 })).toThrow(
      new Error(`Invalid spec:\n${path}: locale must be a string such as "de-DE"`),
    );
  });
  it.each([42, null])('falls back for a non-string host theme locale %j', (locale) => {
    const options = JSON.parse(JSON.stringify({ width: 600, height: 400, theme: { locale } }));
    const warnings: string[] = [];
    const chart = compileChart(spec, { ...options, onWarn: (message) => warnings.push(message) });
    expect(chart.theme.locale).toBe('en-US');
    expect(warnings).toEqual([
      `[INVALID_LOCALE_TYPE] locale must be a string such as "de-DE"; received ${locale}. Using en-US.`,
    ]);
  });

  it('names the inherited locale in the legacy warning after an invalid override', () => {
    const warnings: string[] = [];
    const chart = compileChart(
      { ...spec, theme: { locale: 'de-DE' } },
      {
        width: 600,
        height: 400,
        theme: JSON.parse('{"locale":42}'),
        onWarn: (message) => warnings.push(message),
      },
    );
    expect({ locale: chart.theme.locale, warnings }).toEqual({
      locale: 'de-DE',
      warnings: [
        '[INVALID_LOCALE_TYPE] locale must be a string such as "de-DE"; received 42. Using de-DE.',
      ],
    });
  });

  it('does not read a rejected locale getter again to format its warning', () => {
    const warnings: string[] = [];
    const chart = compileChart(spec, {
      width: 600,
      height: 400,
      theme: {
        get locale(): string {
          throw new Error('locale not available');
        },
        colors: { text: '#123456' },
      },
      onWarn: (message) => warnings.push(message),
    });
    expect([chart.theme.locale, chart.theme.colors.text, warnings]).toEqual([
      'en-US',
      '#123456',
      [expect.stringContaining('/options/theme/locale')],
    ]);
  });

  it('keeps identical unsupported locales authored on separate leaves', () => {
    const warnings: string[] = [];
    compileLayer(
      {
        data: spec.data,
        encoding: { x: { field: 'x', type: 'nominal' }, y: { field: 'y', type: 'quantitative' } },
        layer: [
          { mark: 'bar', locale: 'xx-YY' },
          { mark: 'point', locale: 'xx-YY' },
        ],
      },
      { width: 600, height: 400, onWarn: (message) => warnings.push(message) },
    );
    expect(warnings).toEqual([warning('xx-YY'), warning('xx-YY')]);
  });

  it('warns once for an unsupported root locale across two layer leaves', () => {
    const warnings: string[] = [];
    const chart = compileLayer(
      {
        locale: 'xx-YY',
        data: spec.data,
        encoding: { x: { field: 'x', type: 'nominal' }, y: { field: 'y', type: 'quantitative' } },
        layer: [{ mark: 'bar' }, { mark: 'point' }],
      },
      { width: 600, height: 400, onWarn: (message) => warnings.push(message) },
    );
    expect(warnings).toEqual([warning('xx-YY')]);
    expect(chart.theme.locale).toBe('en-US');
  });

  it.each(['de-CH', 'xx-YY'])('warns exactly once for unsupported %s without errors', (locale) => {
    const warnings: string[] = [];
    const chart = compileChart(
      { ...spec, locale },
      { width: 600, height: 400, onWarn: (w) => warnings.push(w) },
    );
    expect(warnings).toEqual([warning(locale)]);
    expect(chart.theme.locale).toBe('en-US');
    expect(validateSpec({ ...spec, locale })).toEqual({
      valid: true,
      errors: [],
      spec: { ...spec, locale },
    });
  });
  it('matches mixed case and aliases without warnings', () => {
    expect([localeWarnings('DE-de'), localeWarnings('de'), localeWarnings(undefined)]).toEqual([
      [],
      [],
      [],
    ]);
    const warnings: string[] = [];
    for (const locale of ['de', 'DE-de', undefined]) {
      expect(
        compileChart(
          { ...spec, locale },
          { width: 600, height: 400, onWarn: (w) => warnings.push(w) },
        ).theme.locale,
      ).toBe(locale ? 'de-DE' : 'en-US');
    }
    expect(warnings).toEqual([]);
  });
  it('warns only for the effective tag using spec, option and theme precedence', () => {
    const warnings: string[] = [];
    compileChart(
      { ...spec, theme: { locale: 'de-CH' } },
      { width: 600, height: 400, onWarn: (w) => warnings.push(w) },
    );
    compileChart(
      { ...spec, theme: { locale: 'de-CH' } },
      { width: 600, height: 400, theme: { locale: 'fr-FR' }, onWarn: (w) => warnings.push(w) },
    );
    compileChart(
      { ...spec, locale: 'xx-YY' },
      { width: 600, height: 400, theme: { locale: 'fr-FR' }, onWarn: (w) => warnings.push(w) },
    );
    expect(warnings).toEqual([warning('de-CH'), warning('xx-YY')]);
  });
});
