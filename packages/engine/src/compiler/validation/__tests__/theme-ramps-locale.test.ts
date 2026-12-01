import { describe, expect, it } from 'vitest';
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
