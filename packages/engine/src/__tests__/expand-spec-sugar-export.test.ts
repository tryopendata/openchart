/**
 * Hosts that validate specs the way the compile path does (the site playground)
 * need the sugar expansion compileChart runs before validateSpec.
 */
import { describe, expect, it } from 'vitest';
import { expandSpecSugar, validateSpec } from '../index';

describe('expandSpecSugar export', () => {
  const rows = [{ x: 'A', y: 1 }];
  const encoding = {
    x: { field: 'x', type: 'nominal' },
    y: { field: 'y', type: 'quantitative' },
  };

  it('accepts the Vega-Lite data.values form and unwraps it to rows', () => {
    const spec = { mark: 'bar', data: { values: rows }, encoding };
    expect(validateSpec(spec).errors).toEqual([]);
    const warnings: string[] = [];
    const expanded = expandSpecSugar(spec, warnings, false);
    expect(expanded.data).toEqual(rows);
    expect(validateSpec(expanded).errors).toEqual([]);
  });

  it('still rejects a data object that is not the values wrapper', () => {
    const spec = { mark: 'bar', data: { value: rows }, encoding };
    expect(validateSpec(spec).errors.map(({ path, code }) => [path, code])).toEqual([
      ['/data/values', 'MISSING_FIELD'],
      ['/data/value', 'INVALID_VALUE'],
    ]);
  });
});
