import { describe, expect, it } from 'vitest';
import { compileChart } from '../../../compile';
import { validateSpec } from '../../validate';

const leaf = {
  mark: 'bar',
  data: [{ a: 'x', b: 1 }],
  encoding: { x: { field: 'a', type: 'nominal' }, y: { field: 'b', type: 'quantitative' } },
};

function errorsOf(spec: unknown) {
  return validateSpec(spec).errors.map((error) => `${error.path} ${error.code}`);
}

describe('theme ramp validation', () => {
  it.each([
    ['a non-array ramp', { blue: 'oops' }, ['/theme/colors/sequential/blue INVALID_TYPE']],
    ['a null stop', { blue: ['#fff', null] }, ['/theme/colors/sequential/blue/1 INVALID_VALUE']],
    [
      'a half pair',
      { blue: [{ light: '#fff' }] },
      ['/theme/colors/sequential/blue/0 INVALID_VALUE'],
    ],
    ['valid strings and pairs', { blue: ['#fff', { light: '#eee', dark: '#111' }] }, []],
  ])('reports %s', (_label, sequential, expected) => {
    expect(errorsOf({ ...leaf, theme: { colors: { sequential } } })).toEqual(expected);
  });

  it('reports diverging ramps inside layer leaves with the layer prefix', () => {
    expect(
      errorsOf({ layer: [{ ...leaf, theme: { colors: { diverging: { rd: [5] } } } }] }),
    ).toEqual(['/layer/0/theme/colors/diverging/rd/0 INVALID_VALUE']);
  });
});

describe('layer leaf locale validation', () => {
  it('rejects a non-string leaf locale with its layer path', () => {
    expect(errorsOf({ layer: [{ ...leaf, locale: 5 }] })).toEqual(['/layer/0/locale INVALID_TYPE']);
  });

  it('rejects a non-string leaf theme locale with its layer path', () => {
    expect(errorsOf({ layer: [leaf, { ...leaf, theme: { locale: {} } }] })).toEqual([
      '/layer/1/theme/locale INVALID_TYPE',
    ]);
  });
});

describe('default sequential ramp validation', () => {
  it.each([
    null,
    7,
    {},
    [],
  ])('rejects non-string default %j with a path and suggestion', (defaultSequential) => {
    expect(validateSpec({ ...leaf, theme: { colors: { defaultSequential } } }).errors).toEqual([
      {
        code: 'INVALID_TYPE',
        path: '/theme/colors/defaultSequential',
        message: 'theme.colors.defaultSequential must be a string naming a sequential ramp.',
        suggestion:
          'Use a ramp key such as "blue", or omit defaultSequential to use the first merged sequential ramp.',
      },
    ]);
  });
  it('reports invalid defaults inside layer leaves', () => {
    expect(
      errorsOf({ layer: [{ ...leaf, theme: { colors: { defaultSequential: false } } }] }),
    ).toEqual(['/layer/0/theme/colors/defaultSequential INVALID_TYPE']);
  });
  it('accepts unknown names without validation errors', () => {
    expect(
      validateSpec({ ...leaf, theme: { colors: { defaultSequential: 'unknown' } } }).errors,
    ).toEqual([]);
    const warnings: string[] = [];
    const layout = compileChart(
      { ...leaf, theme: { colors: { defaultSequential: 'unknown' } } },
      {
        width: 600,
        height: 400,
        onWarn: (warning) => warnings.push(warning),
      },
    );
    expect(layout.theme.colors.defaultSequential).toBe(
      Object.keys(layout.theme.colors.sequential)[0],
    );
    expect(warnings).toEqual([]);
  });
});
