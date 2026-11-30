import { describe, expect, it } from 'vitest';
import { validateSpec } from '../validate';

function spec(innerRadius: unknown) {
  return {
    mark: { type: 'arc', innerRadius },
    data: [{ name: 'A', value: 10 }],
    encoding: {
      theta: { field: 'value', type: 'quantitative' },
      color: { field: 'name', type: 'nominal' },
    },
  };
}

describe('arc inner radius validation', () => {
  it.each([
    -0.1,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    '20',
    null,
  ])('rejects invalid radius %s at its authored path', (radius) => {
    const result = validateSpec(spec(radius));
    expect(result.valid).toBe(false);
    expect(result.errors).toEqual([
      {
        code: 'INVALID_VALUE',
        path: '/mark/innerRadius',
        message:
          'mark.innerRadius must be 0 or more: a fraction of the radius below 1, or pixels from 1 up.',
        suggestion:
          'Use 0 for a pie, a fraction such as 0.6 for a donut, or a pixel radius such as 20.',
      },
    ]);
  });

  it.each([0, 0.2, 0.9, 1, 20, 500, undefined])('accepts radius %s', (radius) => {
    const result = validateSpec(spec(radius));
    expect(result.errors).toEqual([]);
    expect(result.valid).toBe(true);
  });
});
