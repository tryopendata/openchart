import { describe, expect, it } from 'vitest';
import { compile } from '../index';
import { validateSpec } from '../validate';
import { validLineData, validLineSpec } from './validate.test-support';

/** Every reported error as its pointer and code, in report order. */
const diagnostics = (result: ReturnType<typeof validateSpec>) =>
  result.errors.map((error) => [error.path, error.code]);

const validBarSpec = {
  mark: 'bar',
  data: [
    { category: 'A', count: 10 },
    { category: 'B', count: 20 },
  ],
  encoding: {
    x: { field: 'count', type: 'quantitative' },
    y: { field: 'category', type: 'nominal' },
  },
};

const validArcSpec = {
  mark: 'arc',
  data: [
    { label: 'Apples', amount: 30 },
    { label: 'Oranges', amount: 50 },
    { label: 'Bananas', amount: 20 },
  ],
  encoding: {
    theta: { field: 'amount', type: 'quantitative' },
    color: { field: 'label', type: 'nominal' },
  },
};

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('validateSpec', () => {
  describe('basic shape checks', () => {
    it('rejects null with INVALID_TYPE code', () => {
      const result = validateSpec(null);
      expect(result.valid).toBe(false);
      expect(result.errors[0].message).toContain('non-null object');
      expect(result.errors[0].code).toBe('INVALID_TYPE');
      expect(result.errors[0].suggestion).toContain('"mark" field');
    });

    it('rejects arrays', () => {
      const result = validateSpec([1, 2, 3]);
      expect(result.valid).toBe(false);
      expect(diagnostics(result)).toEqual([['', 'INVALID_TYPE']]);
      expect(result.errors[0].code).toBe('INVALID_TYPE');
    });

    it('rejects strings', () => {
      const result = validateSpec('hello');
      expect(result.valid).toBe(false);
      expect(diagnostics(result)).toEqual([['', 'INVALID_TYPE']]);
      expect(result.errors[0].code).toBe('INVALID_TYPE');
    });

    it('rejects objects without mark or type with MISSING_FIELD code', () => {
      const result = validateSpec({ data: [] });
      expect(result.valid).toBe(false);
      expect(diagnostics(result)).toEqual([['/mark', 'MISSING_FIELD']]);
      expect(result.errors[0].code).toBe('MISSING_FIELD');
      expect(result.errors[0].suggestion).toContain('bar');
    });

    it('rejects invalid mark values with INVALID_VALUE code', () => {
      const result = validateSpec({ mark: 'waterfall' });
      expect(result.valid).toBe(false);
      expect(diagnostics(result)).toEqual([['/mark', 'INVALID_VALUE']]);
      expect(result.errors[0].message).toContain('"waterfall" is not a valid mark type');
      expect(result.errors[0].code).toBe('INVALID_VALUE');
      expect(result.errors[0].suggestion).toContain('line');
    });
  });

  describe('chart specs', () => {
    it('accepts a valid line spec', () => {
      const result = validateSpec(validLineSpec);
      expect(result.valid).toBe(true);
      expect(result.errors).toHaveLength(0);
      expect(result.normalized).not.toBeNull();
    });

    it('accepts a valid bar spec', () => {
      const result = validateSpec(validBarSpec);
      expect(result.errors).toEqual([]);
      expect(result.valid).toBe(true);
    });

    it('accepts a valid arc spec', () => {
      const result = validateSpec(validArcSpec);
      expect(result.errors).toEqual([]);
      expect(result.valid).toBe(true);
    });

    it('rejects empty data with EMPTY_DATA code and suggestion', () => {
      const result = validateSpec({ ...validLineSpec, data: [] });
      expect(result.valid).toBe(false);
      expect(diagnostics(result)).toEqual([['/data', 'EMPTY_DATA']]);
      expect(result.errors[0].message).toContain('non-empty array');
      expect(result.errors[0].code).toBe('EMPTY_DATA');
      expect(result.errors[0].suggestion).toContain('Add at least one data row');
    });

    it('rejects non-array data with INVALID_TYPE code', () => {
      const result = validateSpec({ ...validLineSpec, data: 'not an array' });
      expect(result.valid).toBe(false);
      expect(diagnostics(result)).toEqual([['/data', 'INVALID_TYPE']]);
      expect(result.errors[0].message).toContain('must be an array');
      expect(result.errors[0].code).toBe('INVALID_TYPE');
    });

    it('rejects missing encoding with MISSING_FIELD code and channel suggestion', () => {
      const result = validateSpec({
        mark: 'line',
        data: validLineData,
      });
      expect(result.valid).toBe(false);
      expect(diagnostics(result)).toEqual([['/encoding', 'MISSING_FIELD']]);
      expect(result.errors[0].message).toContain('requires an "encoding" object');
      expect(result.errors[0].code).toBe('MISSING_FIELD');
      // Should suggest the required channels for this chart type
      expect(result.errors[0].suggestion).toContain('encoding');
    });

    it('rejects missing required channel with MISSING_FIELD code', () => {
      const result = validateSpec({
        mark: 'line',
        data: validLineData,
        encoding: {
          x: { field: 'date', type: 'temporal' },
          // Missing y, which is required for line charts
        },
      });
      expect(result.valid).toBe(false);
      expect(diagnostics(result)).toEqual([['/encoding/y', 'MISSING_FIELD']]);
      const yError = result.errors.find((e) => e.message.includes('encoding.y'));
      expect(yError).toBeDefined();
      expect(yError!.code).toBe('MISSING_FIELD');
      // Suggestion should mention available data columns
      expect(yError!.suggestion).toContain('date');
    });

    it('rejects field referencing non-existent column with DATA_FIELD_MISSING code', () => {
      const result = validateSpec({
        mark: 'line',
        data: validLineData,
        encoding: {
          x: { field: 'nonexistent', type: 'temporal' },
          y: { field: 'value', type: 'quantitative' },
        },
      });
      expect(result.valid).toBe(false);
      expect(diagnostics(result)).toEqual([['/encoding/x/field', 'DATA_FIELD_MISSING']]);
      const fieldError = result.errors.find((e) =>
        e.message.includes('"nonexistent" does not exist'),
      );
      expect(fieldError).toBeDefined();
      expect(fieldError!.code).toBe('DATA_FIELD_MISSING');
      expect(fieldError!.suggestion).toContain('date');
      expect(fieldError!.suggestion).toContain('value');
      expect(fieldError!.suggestion).toContain('country');
    });

    it('rejects invalid field type with INVALID_VALUE code', () => {
      const result = validateSpec({
        mark: 'line',
        data: validLineData,
        encoding: {
          x: { field: 'date', type: 'bogus' },
          y: { field: 'value', type: 'quantitative' },
        },
      });
      expect(result.valid).toBe(false);
      const typeError = result.errors.find((e) => e.message.includes('"bogus" is not valid'));
      expect(typeError).toBeDefined();
      expect(typeError!.code).toBe('INVALID_VALUE');
      expect(typeError!.path).toBe('/encoding/x/type');
      expect(typeError!.suggestion).toContain('quantitative');
      expect(typeError!.suggestion).toContain('temporal');
    });

    it('rejects disallowed type for channel with ENCODING_MISMATCH code', () => {
      const result = validateSpec({
        mark: 'line',
        data: validLineData,
        encoding: {
          x: { field: 'date', type: 'quantitative' },
          y: { field: 'value', type: 'quantitative' },
        },
      });
      expect(result.valid).toBe(false);
      expect(diagnostics(result)).toEqual([
        ['/encoding/x/type', 'ENCODING_MISMATCH'],
        ['/encoding/x', 'ENCODING_MISMATCH'],
      ]);
      const mismatchError = result.errors.find((e) => e.message.includes('does not accept type'));
      expect(mismatchError).toBeDefined();
      expect(mismatchError!.code).toBe('ENCODING_MISMATCH');
      expect(mismatchError!.suggestion).toContain('Change');
    });

    it('catches temporal field with non-date values with ENCODING_MISMATCH', () => {
      const result = validateSpec({
        mark: 'line',
        data: [
          { x: 'not-a-date', y: 10 },
          { x: 'also-not-a-date', y: 20 },
        ],
        encoding: {
          x: { field: 'x', type: 'temporal' },
          y: { field: 'y', type: 'quantitative' },
        },
      });
      expect(result.valid).toBe(false);
      expect(diagnostics(result)).toEqual([['/encoding/x', 'ENCODING_MISMATCH']]);
      const dateError = result.errors.find((e) => e.message.includes('non-date values'));
      expect(dateError).toBeDefined();
      expect(dateError!.code).toBe('ENCODING_MISMATCH');
      expect(dateError!.suggestion).toContain('nominal');
    });

    it('catches quantitative field with non-numeric values with ENCODING_MISMATCH', () => {
      const result = validateSpec({
        mark: 'point',
        data: [
          { x: 'hello', y: 10 },
          { x: 'world', y: 20 },
        ],
        encoding: {
          x: { field: 'x', type: 'quantitative' },
          y: { field: 'y', type: 'quantitative' },
        },
      });
      expect(result.valid).toBe(false);
      expect(diagnostics(result)).toEqual([['/encoding/x', 'ENCODING_MISMATCH']]);
      const numError = result.errors.find((e) => e.message.includes('non-numeric values'));
      expect(numError).toBeDefined();
      expect(numError!.code).toBe('ENCODING_MISMATCH');
      expect(numError!.suggestion).toContain('nominal');
    });

    it.each([
      'auto',
      'force',
      'off',
      'maybe',
    ])('rejects removed spec darkMode %s with a migration instruction', (darkMode) => {
      const result = validateSpec({
        ...validLineSpec,
        darkMode,
      });
      expect(result.valid).toBe(false);
      expect(diagnostics(result)).toEqual([['/darkMode', 'INVALID_VALUE']]);
      const dmError = result.errors.find((e) => e.message.includes('darkMode'));
      expect(dmError).toBeDefined();
      expect(dmError!.code).toBe('INVALID_VALUE');
      expect(dmError!.path).toBe('/darkMode');
      expect(dmError!.message).toContain('mount option');
      expect(dmError!.suggestion).toContain('migrateSpecV8');
    });

    it('rejects missing encoding channel field with MISSING_FIELD code', () => {
      const result = validateSpec({
        mark: 'bar',
        data: [{ a: 1, b: 2 }],
        encoding: {
          x: { type: 'quantitative' },
          y: { field: 'a', type: 'nominal' },
        },
      });
      expect(result.valid).toBe(false);
      expect(diagnostics(result)).toEqual([['/encoding/x/field', 'MISSING_FIELD']]);
      const fieldError = result.errors.find((e) =>
        e.message.includes('must have a "field" string'),
      );
      expect(fieldError).toBeDefined();
      expect(fieldError!.code).toBe('MISSING_FIELD');
      expect(fieldError!.suggestion).toContain('a');
    });

    it('accepts tooltip as an array of valid encoding channels', () => {
      const result = validateSpec({
        mark: 'bar',
        data: [{ a: 1, b: 2, c: 3 }],
        encoding: {
          x: { field: 'a', type: 'quantitative' },
          y: { field: 'b', type: 'nominal' },
          tooltip: [
            { field: 'a', type: 'quantitative' },
            { field: 'c', type: 'quantitative' },
          ],
        },
      });
      expect(result.valid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    it('rejects tooltip array element with missing field', () => {
      const result = validateSpec({
        mark: 'bar',
        data: [{ a: 1, b: 2 }],
        encoding: {
          x: { field: 'a', type: 'quantitative' },
          y: { field: 'b', type: 'nominal' },
          tooltip: [{ field: 'a', type: 'quantitative' }, { type: 'quantitative' }],
        },
      });
      expect(result.valid).toBe(false);
      expect(diagnostics(result)).toEqual([['/encoding/tooltip/1/field', 'MISSING_FIELD']]);
      const err = result.errors.find((e) => e.message.includes('tooltip[1]'));
      expect(err).toBeDefined();
      expect(err!.code).toBe('MISSING_FIELD');
      expect(err!.path).toBe('/encoding/tooltip/1/field');
    });
  });

  describe('range marks', () => {
    const rangeData = [
      { country: 'Japan', y2000: 81.1, y2024: 87.9 },
      { country: 'USA', y2000: 79.5, y2024: 81.3 },
    ];

    it('accepts a valid horizontal range spec (x + x2, nominal y)', () => {
      const result = validateSpec({
        mark: 'range',
        data: rangeData,
        encoding: {
          y: { field: 'country', type: 'nominal' },
          x: { field: 'y2000', type: 'quantitative' },
          x2: { field: 'y2024' },
        },
      });
      expect(result.valid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    it('accepts a valid vertical range spec (y + y2, nominal x)', () => {
      const result = validateSpec({
        mark: 'range',
        data: [{ month: 'Jan', lo: 27, hi: 39 }],
        encoding: {
          x: { field: 'month', type: 'nominal' },
          y: { field: 'lo', type: 'quantitative' },
          y2: { field: 'hi' },
        },
      });
      expect(result.valid).toBe(true);
    });

    it('rejects a horizontal range spec without x2, naming encoding.x2', () => {
      const result = validateSpec({
        mark: 'range',
        data: rangeData,
        encoding: {
          y: { field: 'country', type: 'nominal' },
          x: { field: 'y2000', type: 'quantitative' },
        },
      });
      expect(result.valid).toBe(false);
      expect(diagnostics(result)).toEqual([['/encoding/x2', 'MISSING_FIELD']]);
      const err = result.errors.find((e) => e.path === '/encoding/x2');
      expect(err).toBeDefined();
      expect(err!.code).toBe('MISSING_FIELD');
      expect(err!.message).toContain('encoding.x2');
      expect(err!.suggestion).toContain('x2: { field:');
    });

    it('rejects a vertical range spec without y2, naming encoding.y2', () => {
      const result = validateSpec({
        mark: 'range',
        data: [{ month: 'Jan', lo: 27, hi: 39 }],
        encoding: {
          x: { field: 'month', type: 'nominal' },
          y: { field: 'lo', type: 'quantitative' },
        },
      });
      expect(result.valid).toBe(false);
      expect(diagnostics(result)).toEqual([['/encoding/y2', 'MISSING_FIELD']]);
      const err = result.errors.find((e) => e.path === '/encoding/y2');
      expect(err).toBeDefined();
      expect(err!.code).toBe('MISSING_FIELD');
      expect(err!.message).toContain('encoding.y2');
    });

    it('rejects y2 on a horizontal range spec', () => {
      const result = validateSpec({
        mark: 'range',
        data: rangeData,
        encoding: {
          y: { field: 'country', type: 'nominal' },
          x: { field: 'y2000', type: 'quantitative' },
          x2: { field: 'y2024' },
          y2: { field: 'y2024' },
        },
      });
      expect(result.valid).toBe(false);
      expect(diagnostics(result)).toEqual([['/encoding/y2', 'INVALID_VALUE']]);
      const err = result.errors.find((e) => e.path === '/encoding/y2');
      expect(err).toBeDefined();
      expect(err!.code).toBe('INVALID_VALUE');
    });

    it('rejects a range spec without any categorical axis', () => {
      const result = validateSpec({
        mark: 'range',
        data: rangeData,
        encoding: {
          y: { field: 'y2000', type: 'quantitative' },
          x: { field: 'y2024', type: 'quantitative' },
        },
      });
      expect(result.valid).toBe(false);
      expect(diagnostics(result)).toEqual([['/encoding', 'ENCODING_MISMATCH']]);
      const err = result.errors.find((e) => e.code === 'ENCODING_MISMATCH');
      expect(err).toBeDefined();
      expect(err!.message).toContain('category axis');
    });

    it('rejects an unknown mark.style value', () => {
      const result = validateSpec({
        mark: { type: 'range', style: 'ribbon' },
        data: rangeData,
        encoding: {
          y: { field: 'country', type: 'nominal' },
          x: { field: 'y2000', type: 'quantitative' },
          x2: { field: 'y2024' },
        },
      });
      expect(result.valid).toBe(false);
      expect(diagnostics(result)).toEqual([['/mark/style', 'INVALID_VALUE']]);
      const err = result.errors.find((e) => e.path === '/mark/style');
      expect(err).toBeDefined();
      expect(err!.code).toBe('INVALID_VALUE');
      expect(err!.message).toContain('dumbbell, arrow, bar');
    });
  });

  describe('error codes and suggestions', () => {
    it('every error has a code', () => {
      // Test several invalid specs and verify all errors have codes
      const results = [
        validateSpec(null),
        validateSpec({ data: [] }),
        validateSpec({ mark: 'waterfall' }),
        validateSpec({ mark: 'line', data: [] }),
        validateSpec({
          mark: 'line',
          data: [{ x: 1 }],
          encoding: { x: { field: 'missing', type: 'quantitative' } },
        }),
      ];

      for (const result of results) {
        for (const error of result.errors) {
          expect([
            'MISSING_FIELD',
            'INVALID_TYPE',
            'INVALID_VALUE',
            'ENCODING_MISMATCH',
            'DATA_FIELD_MISSING',
            'EMPTY_DATA',
          ]).toContain(error.code);
        }
      }
    });

    it('every error has a suggestion', () => {
      const results = [
        validateSpec(null),
        validateSpec({ data: [] }),
        validateSpec({ mark: 'waterfall' }),
        validateSpec({ mark: 'line', data: [] }),
      ];

      for (const result of results) {
        for (const error of result.errors) {
          expect(typeof error.suggestion).toBe('string');
          expect(error.suggestion!.length).toBeGreaterThan(0);
        }
      }
    });

    it('DATA_FIELD_MISSING suggestion lists available fields', () => {
      const result = validateSpec({
        mark: 'bar',
        data: [{ alpha: 1, beta: 2, gamma: 3 }],
        encoding: {
          x: { field: 'nonexistent', type: 'quantitative' },
          y: { field: 'alpha', type: 'nominal' },
        },
      });

      const fieldError = result.errors.find((e) => e.code === 'DATA_FIELD_MISSING');
      expect(fieldError).toBeDefined();
      expect(fieldError!.suggestion).toContain('alpha');
      expect(fieldError!.suggestion).toContain('beta');
      expect(fieldError!.suggestion).toContain('gamma');
    });
  });

  describe('transform-created fields', () => {
    it('accepts encoding fields produced by a chained bin + aggregate (histogram)', () => {
      const result = validateSpec({
        mark: 'bar',
        data: [{ hours: 3.1 }, { hours: 3.4 }, { hours: 4.0 }],
        transform: [
          { bin: { step: 0.5 }, field: 'hours', as: 'binStart' },
          { aggregate: [{ op: 'count', field: 'hours', as: 'finishers' }], groupby: ['binStart'] },
        ],
        encoding: {
          x: { field: 'binStart', type: 'ordinal' },
          y: { field: 'finishers', type: 'quantitative' },
        },
      });

      expect(result.valid).toBe(true);
      expect(result.errors.find((e) => e.code === 'DATA_FIELD_MISSING')).toBeUndefined();
    });

    it('accepts an encoding field produced by a window transform', () => {
      const result = validateSpec({
        mark: 'bar',
        data: [
          { day: '1', value: 10 },
          { day: '2', value: 20 },
        ],
        transform: [
          { window: [{ op: 'cumsum', field: 'value', as: 'running' }], sort: [{ field: 'day' }] },
        ],
        encoding: {
          x: { field: 'day', type: 'ordinal' },
          y: { field: 'running', type: 'quantitative' },
        },
      });

      expect(result.valid).toBe(true);
      expect(result.errors.find((e) => e.code === 'DATA_FIELD_MISSING')).toBeUndefined();
    });
  });

  describe('row/column facet validation', () => {
    it('validates row channel field and type', () => {
      const result = validateSpec({
        mark: 'bar',
        data: validLineData,
        encoding: {
          x: { field: 'value', type: 'quantitative' },
          y: { field: 'country', type: 'nominal' },
          row: { field: 'nonexistent', type: 'nominal' },
        },
      });
      expect(diagnostics(result)).toEqual([['/encoding/row/field', 'DATA_FIELD_MISSING']]);
    });

    it('rejects row with invalid type', () => {
      const result = validateSpec({
        mark: 'bar',
        data: validLineData,
        encoding: {
          x: { field: 'value', type: 'quantitative' },
          y: { field: 'country', type: 'nominal' },
          row: { field: 'country', type: 'quantitative' as 'nominal' },
        },
      });
      // The bad type is reported at the authored type; the channel also reports its mismatch.
      expect(result.errors.find((e) => e.code === 'INVALID_VALUE')?.path).toBe(
        '/encoding/row/type',
      );
    });

    it('rejects row + facet together', () => {
      const result = validateSpec({
        mark: 'bar',
        data: validLineData,
        encoding: {
          x: { field: 'value', type: 'quantitative' },
          y: { field: 'country', type: 'nominal' },
          row: { field: 'country', type: 'nominal' },
          facet: { field: 'country', type: 'nominal' },
        },
      });
      expect(diagnostics(result)).toEqual([['/encoding/row', 'INVALID_VALUE']]);
      expect(result.errors[0].message).toContain('encoding.row and encoding.facet');
    });

    it('rejects row + column together', () => {
      const result = validateSpec({
        mark: 'bar',
        data: validLineData,
        encoding: {
          x: { field: 'value', type: 'quantitative' },
          y: { field: 'country', type: 'nominal' },
          row: { field: 'country', type: 'nominal' },
          column: { field: 'date', type: 'ordinal' },
        },
      });
      expect(diagnostics(result)).toEqual([
        ['/encoding/row', 'INVALID_VALUE'],
        ['/encoding/column', 'INVALID_VALUE'],
      ]);
      expect(result.errors.map((e) => e.message)).toEqual([
        expect.stringContaining('encoding.row and encoding.column'),
        expect.stringContaining('encoding.row and encoding.column'),
      ]);
    });

    it('accepts valid row channel', () => {
      const result = validateSpec({
        mark: 'bar',
        data: validLineData,
        encoding: {
          x: { field: 'value', type: 'quantitative' },
          y: { field: 'country', type: 'nominal' },
          row: { field: 'country', type: 'nominal' },
        },
      });
      expect(result.errors).toEqual([]);
      expect(result.valid).toBe(true);
    });

    it('rejects column + facet together', () => {
      const result = validateSpec({
        mark: 'bar',
        data: validLineData,
        encoding: {
          x: { field: 'value', type: 'quantitative' },
          y: { field: 'country', type: 'nominal' },
          column: { field: 'country', type: 'nominal' },
          facet: { field: 'country', type: 'nominal' },
        },
      });
      expect(diagnostics(result)).toEqual([['/encoding/column', 'INVALID_VALUE']]);
      expect(result.errors[0].message).toContain('encoding.column and encoding.facet');
    });

    it('accepts valid column channel', () => {
      const result = validateSpec({
        mark: 'bar',
        data: validLineData,
        encoding: {
          x: { field: 'country', type: 'nominal' },
          y: { field: 'value', type: 'quantitative' },
          column: { field: 'country', type: 'nominal' },
        },
      });
      expect(result.errors).toEqual([]);
      expect(result.valid).toBe(true);
    });
  });
});

describe('JSON Pointer error paths', () => {
  const paths = (spec: unknown) => validateSpec(spec).errors.map((e) => e.path);
  const pointer = /^(\/([^~/]|~[01])*)*$/;

  it('uses root-relative RFC 6901 pointers for every error', () => {
    // Each error points at the authored value that is wrong, rooted at the document.
    const invalid: Array<[unknown, string[]]> = [
      [null, ['']],
      [{ nope: true }, ['/mark']],
      [{ hconcat: [] }, ['/hconcat']],
      [{ ...validLineSpec, data: [] }, ['/data']],
      [
        { ...validLineSpec, encoding: { ...validLineSpec.encoding, y: { field: 'missing' } } },
        ['/encoding/y/field'],
      ],
      [
        { ...validLineSpec, encoding: { ...validLineSpec.encoding, tooltip: [{ type: 'bogus' }] } },
        ['/encoding/tooltip/0/field', '/encoding/tooltip/0/type'],
      ],
      [
        { ...validLineSpec, transform: [{ calculate: 'datum.a * 2', as: 'b' }] },
        ['/transform/0/calculate'],
      ],
      [{ type: 'table', data: [{ a: 1 }], columns: [{ key: 'b' }] }, ['/columns/0/key']],
      [
        { type: 'graph', nodes: [{ id: 'a' }], edges: [{ source: 'a', target: 'z' }] },
        ['/edges/0/target'],
      ],
      [{ ...validLineSpec, animation: { enter: { duration: -1 } } }, ['/animation/enter/duration']],
      [{ layer: [validLineSpec, { mark: 'nope' }] }, ['/layer/1/mark']],
    ];
    for (const [spec, expected] of invalid) {
      const result = paths(spec);
      expect(result, JSON.stringify(spec)).toEqual(expected);
      for (const path of result) expect(path).toMatch(pointer);
    }
  });

  it('escapes authored keys', () => {
    expect(paths({ ...validLineSpec, fields: { 'a/b~c': 5 } })).toEqual(['/fields/a~1b~0c']);
  });

  it('roots layer leaf errors at the leaf that authored the value', () => {
    const leafField = paths({
      data: validLineData,
      encoding: { x: { field: 'date', type: 'temporal' } },
      layer: [
        { mark: 'line', encoding: { y: { field: 'value', type: 'quantitative' } } },
        { mark: 'point', encoding: { y: { field: 'missing', type: 'quantitative' } } },
      ],
    });
    expect(leafField).toEqual(['/layer/1/encoding/y/field']);

    const nested = paths({
      layer: [
        {
          layer: [validLineSpec, { ...validLineSpec, data: [{ date: 'x', value: 'y' }] }],
        },
      ],
    });
    // The inner leaf's own rows break both declared types and lack the color column.
    expect(nested).toEqual([
      '/layer/0/layer/1/encoding/x',
      '/layer/0/layer/1/encoding/y',
      '/layer/0/layer/1/encoding/color/field',
    ]);
  });

  it('points inherited encoding and data errors at the parent layer', () => {
    const result = paths({
      data: validLineData,
      encoding: { x: { field: 'nope', type: 'temporal' } },
      layer: [{ mark: 'line', encoding: { y: { field: 'value', type: 'quantitative' } } }],
    });
    expect(result).toEqual(['/encoding/x/field']);
  });

  it('prefixes annotation layout errors inside layers', () => {
    const result = paths({
      layer: [
        { ...validLineSpec, annotations: [{ type: 'text', x: 1, y: 1, text: 'a', maxWidth: 0 }] },
      ],
    });
    expect(result).toEqual(['/layer/0/annotations/0/maxWidth']);
  });

  it('names the pointer in compile errors', () => {
    expect(() =>
      compile({
        ...validLineSpec,
        encoding: { ...validLineSpec.encoding, y: { field: 'missing' } },
      }),
    ).toThrow(/^Invalid spec:\n\/encoding\/y\/field: /);
  });
});
