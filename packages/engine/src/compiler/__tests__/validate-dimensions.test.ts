import { describe, expect, it } from 'vitest';
import type { ValidationError } from '../types';
import { validateSpec } from '../validate';

const chart = {
  mark: 'line',
  display: 'sparkline',
  data: [
    { period: 1, value: 2 },
    { period: 2, value: 3 },
  ],
  encoding: {
    x: { field: 'period', type: 'ordinal' },
    y: { field: 'value', type: 'quantitative' },
  },
};

const race = {
  type: 'race',
  mark: 'bar',
  data: [
    { name: 'A', period: 1, value: 2 },
    { name: 'A', period: 2, value: 3 },
  ],
  encoding: {
    time: { field: 'period', type: 'quantitative' },
    key: { field: 'name' },
    value: { field: 'value' },
  },
};

function dimensionError(
  field: 'width' | 'height',
  code: ValidationError['code'],
  received: string,
  prefix = '',
): ValidationError {
  return {
    code,
    path: `${prefix}/${field}`,
    message: `Spec error: ${field} must be a positive finite number (received ${received})`,
    suggestion: `Set ${field} to a positive pixel number (e.g. ${field}: ${field === 'width' ? 600 : 500}), or omit it to use container sizing.`,
  };
}

describe('spec dimensions', () => {
  it.each([
    { kind: 'sparkline chart', spec: chart },
    { kind: 'layer', spec: { layer: [chart, chart] } },
    { kind: 'race', spec: race },
  ])('$kind accepts optional positive dimensions and rejects invalid ones', ({ spec }) => {
    for (const input of [spec, { ...spec, width: 72, height: 18 }]) {
      expect(validateSpec(input)).toEqual({ valid: true, errors: [], normalized: input });
    }
    expect(validateSpec({ ...spec, width: 0 })).toEqual({
      valid: false,
      errors: [dimensionError('width', 'INVALID_VALUE', '0')],
      normalized: null,
    });
    expect(validateSpec({ ...spec, height: -1 })).toEqual({
      valid: false,
      errors: [dimensionError('height', 'INVALID_VALUE', '-1')],
      normalized: null,
    });
    expect(validateSpec({ ...spec, width: NaN, height: Infinity })).toEqual({
      valid: false,
      errors: [
        dimensionError('width', 'INVALID_VALUE', 'NaN'),
        dimensionError('height', 'INVALID_VALUE', 'Infinity'),
      ],
      normalized: null,
    });
    expect(validateSpec({ ...spec, width: '', height: null })).toEqual({
      valid: false,
      errors: [
        dimensionError('width', 'INVALID_TYPE', '""'),
        dimensionError('height', 'INVALID_TYPE', 'null'),
      ],
      normalized: null,
    });
  });

  it('reports dimensions at each authored layer path', () => {
    const input = {
      data: chart.data,
      encoding: chart.encoding,
      layer: [
        { mark: 'line', width: 0 },
        { height: Infinity, layer: [{ mark: 'line', width: -1 }] },
      ],
    };
    expect(validateSpec(input)).toEqual({
      valid: false,
      errors: [
        dimensionError('width', 'INVALID_VALUE', '0', '/layer/0'),
        dimensionError('height', 'INVALID_VALUE', 'Infinity', '/layer/1'),
        dimensionError('width', 'INVALID_VALUE', '-1', '/layer/1/layer/0'),
      ],
      normalized: null,
    });
  });

  it('reports wrong-type dimensions that cannot be serialized as JSON', () => {
    const circular: Record<string, unknown> = {};
    circular.self = circular;
    expect(validateSpec({ ...chart, width: 1n, height: circular })).toEqual({
      valid: false,
      errors: [
        dimensionError('width', 'INVALID_TYPE', 'bigint'),
        dimensionError('height', 'INVALID_TYPE', 'object'),
      ],
      normalized: null,
    });
  });
});
