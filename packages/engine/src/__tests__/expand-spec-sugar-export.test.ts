/**
 * Hosts that validate specs the way the compile path does (the site playground)
 * need the sugar expansion compileChart runs before validateSpec.
 */
import { describe, expect, it } from 'vitest';
import { expandSpecSugar, validateSpec } from '../index';

describe('expandSpecSugar export', () => {
  it('unwraps data.values so validateSpec accepts the Vega-Lite form', () => {
    const spec = {
      mark: 'bar',
      data: { values: [{ x: 'A', y: 1 }] },
      encoding: { x: { field: 'x', type: 'nominal' }, y: { field: 'y', type: 'quantitative' } },
    };
    expect(validateSpec(spec).valid).toBe(false);
    const warnings: string[] = [];
    const expanded = expandSpecSugar(spec, warnings, false);
    expect(validateSpec(expanded).errors).toEqual([]);
  });
});
