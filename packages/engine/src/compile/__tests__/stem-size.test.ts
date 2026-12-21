import { expect, it } from 'vitest';
import { compileChart, validateSpec } from '../../index';

const options = { width: 660, height: 420 };

const data = [{ category: 'West', amount: 8 }];
const encoding = {
  x: { field: 'amount', type: 'quantitative' },
  y: { field: 'category', type: 'nominal' },
};
for (const type of ['circle', 'lollipop']) {
  it.each([
    [{ mark: { type, size: 8 }, encoding }, '/mark/size'],
    [
      { mark: type, encoding: { ...encoding, size: { field: 'amount', type: 'quantitative' } } },
      '/encoding/size',
    ],
    [{ mark: type, encoding: { ...encoding, size: { value: 8 } } }, '/encoding/size'],
  ] as const)(`repairs an ignored size on ${type} at its source (%j)`, (input, path) => {
    const spec = { data, ...input };
    expect(validateSpec(spec).errors).toEqual([
      expect.objectContaining({ path, suggestion: expect.stringMatching(/point/) }),
    ]);
    expect(() => compileChart(spec, options)).toThrow(path);
  });
}
