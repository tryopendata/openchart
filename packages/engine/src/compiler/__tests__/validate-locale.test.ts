import { describe, expect, it } from 'vitest';
import { compileChart, compileLayer } from '../../compile';
import { validateSpec } from '../validate';
import { localeWarnings } from '../validation/locale';

const supported = 'en-US, en-GB, de-DE, fr-FR, es-ES, pt-BR, pt-PT, it-IT, nl-NL';
const spec = {
  mark: 'bar',
  data: [{ x: 'A', y: 1 }],
  encoding: { x: { field: 'x', type: 'nominal' }, y: { field: 'y', type: 'quantitative' } },
};
const warning = (locale: string): string =>
  `locale "${locale}" is not supported; using en-US. Supported: ${supported}`;

describe('locale warnings', () => {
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
      normalized: { ...spec, locale },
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
