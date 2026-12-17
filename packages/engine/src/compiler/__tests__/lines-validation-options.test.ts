import { describe, expect, it } from 'vitest';
import { validateSpec } from '../validate';
import {
  basemapLinesSpec,
  FLOW_ROWS,
  REGIONS,
  validFeatureLines,
} from './lines-validation.test-support';

describe('map lines layer validation', () => {
  describe('rule 6: size.type must be quantitative when given', () => {
    it.each([
      'nominal',
      'ordinal',
      'temporal',
      'bogus',
      123,
    ])('rejects size.type %j at /lines/size/type', (type) => {
      expect(
        validateSpec(basemapLinesSpec(validFeatureLines({ size: { field: 'volume', type } })))
          .errors,
      ).toEqual([
        expect.objectContaining({
          path: '/lines/size/type',
          code: 'INVALID_VALUE',
          message: expect.stringMatching(/^Spec error: lines\.size\.type must be "quantitative"/),
          suggestion: expect.stringContaining('quantitative'),
        }),
      ]);
    });
  });

  describe('rule 7: curve must be arc, straight, or great-circle', () => {
    it.each([
      ['greatCircle', 'Did you mean "great-circle"?'],
      ['GREAT-CIRCLE', 'Did you mean "great-circle"?'],
      ['stright', 'Did you mean "straight"?'],
      ['arcc', 'Did you mean "arc"?'],
    ])('rejects curve %j with did-you-mean suggestion', (curve, hint) => {
      expect(validateSpec(basemapLinesSpec(validFeatureLines({ curve }))).errors).toEqual([
        expect.objectContaining({
          path: '/lines/curve',
          code: 'INVALID_VALUE',
          message: expect.stringMatching(/^Spec error: lines\.curve .*arc, straight, great-circle/),
          suggestion: expect.stringContaining(hint),
        }),
      ]);
    });

    it.each(['bezier', 42, null, true])('rejects invalid curve %j without throwing', (curve) => {
      expect(validateSpec(basemapLinesSpec(validFeatureLines({ curve }))).errors).toEqual([
        expect.objectContaining({
          path: '/lines/curve',
          code: 'INVALID_VALUE',
          message: expect.stringMatching(/^Spec error: lines\.curve /),
          suggestion: expect.stringContaining('arc, straight, great-circle'),
        }),
      ]);
    });
  });

  describe('rule 8: arrow must be a boolean', () => {
    it.each(['yes', 1, 0, null, {}])('rejects arrow %j at /lines/arrow', (arrow) => {
      expect(validateSpec(basemapLinesSpec(validFeatureLines({ arrow }))).errors).toEqual([
        expect.objectContaining({
          path: '/lines/arrow',
          code: 'INVALID_TYPE',
          message: expect.stringMatching(/^Spec error: lines\.arrow must be a boolean/),
        }),
      ]);
    });
  });

  describe('bundle, text and textPriority', () => {
    it.each(['yes', 1, null, {}])('rejects bundle %j at /lines/bundle', (bundle) => {
      expect(validateSpec(basemapLinesSpec(validFeatureLines({ bundle }))).errors).toEqual([
        expect.objectContaining({ path: '/lines/bundle', code: 'INVALID_TYPE' }),
      ]);
    });

    it('accepts bundle with text and a quantitative textPriority', () => {
      const lines = validFeatureLines({
        bundle: true,
        text: { field: 'volume', type: 'quantitative' },
        textPriority: { field: 'volume', type: 'quantitative' },
      });
      expect(validateSpec(basemapLinesSpec(lines)).errors).toEqual([]);
    });

    it('rejects a text field that is not a column, with a did-you-mean', () => {
      const lines = validFeatureLines({ text: { field: 'volum', type: 'quantitative' } });
      expect(validateSpec(basemapLinesSpec(lines)).errors).toEqual([
        expect.objectContaining({
          path: '/lines/text/field',
          suggestion: expect.stringContaining('volume'),
        }),
      ]);
    });

    it.each([
      ['without text', { textPriority: { field: 'volume', type: 'quantitative' } }],
      [
        'with a nominal channel',
        {
          text: { field: 'volume', type: 'quantitative' },
          textPriority: { field: 'from', type: 'nominal' },
        },
      ],
    ])('rejects textPriority %s at /lines/textPriority', (_, overrides) => {
      expect(validateSpec(basemapLinesSpec(validFeatureLines(overrides))).errors).toEqual([
        expect.objectContaining({ path: '/lines/textPriority', code: 'INVALID_VALUE' }),
      ]);
    });
  });

  describe('rule 9: opacity must be a finite number in [0, 1]', () => {
    it.each([
      '0.5',
      1.5,
      -0.01,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
      null,
      true,
    ])('rejects opacity %j at /lines/opacity', (opacity) => {
      expect(validateSpec(basemapLinesSpec(validFeatureLines({ opacity }))).errors).toEqual([
        expect.objectContaining({
          path: '/lines/opacity',
          code: 'INVALID_VALUE',
          message: expect.stringMatching(/^Spec error: lines\.opacity must be a finite number/),
        }),
      ]);
    });
  });

  describe('rule 10: color rules, color scale, and CSS-injection checks', () => {
    it.each(['#c00', 42, true, null])('rejects scalar lines.color %j at /lines/color', (color) => {
      expect(validateSpec(basemapLinesSpec(validFeatureLines({ color }))).errors).toEqual([
        expect.objectContaining({
          path: '/lines/color',
          code: 'INVALID_VALUE',
          message: 'Spec error: lines.color must be an object: { field } or { value }',
        }),
      ]);
    });

    it.each([
      ['an empty value', { value: '' }, '/lines/color/value', 'INVALID_VALUE'],
      ['a blank value', { value: '   ' }, '/lines/color/value', 'INVALID_VALUE'],
      ['neither field nor value', { type: 'nominal' }, '/lines/color/field', 'MISSING_FIELD'],
      ['an empty field', { field: '', type: 'nominal' }, '/lines/color/field', 'INVALID_VALUE'],
      ['a blank field', { field: '   ', type: 'nominal' }, '/lines/color/field', 'INVALID_VALUE'],
    ])('rejects lines.color with %s', (_label, color, path, code) => {
      expect(validateSpec(basemapLinesSpec(validFeatureLines({ color }))).errors).toEqual([
        expect.objectContaining({
          path,
          code,
          message: 'Spec error: lines.color must have a "field" string or a "value" color',
        }),
      ]);
    });

    it('rejects lines.color with field and value together, naming the extra key', () => {
      const color = { field: 'corridor', value: '#c00' };
      expect(validateSpec(basemapLinesSpec(validFeatureLines({ color }))).errors).toEqual([
        {
          path: '/lines/color/value',
          code: 'INVALID_VALUE',
          message: 'Spec error: lines.color must have a "field" string or a "value" color',
          suggestion:
            'Keep one: color: { field: "myField" } for a scale, or color: { value: "#c00" } for one fixed color',
        },
        {
          path: '/lines/color/field',
          code: 'INVALID_VALUE',
          message: 'Unknown field "field" at /lines/color',
          suggestion: 'Remove it. Allowed fields: value.',
        },
      ]);
    });

    it('rejects unknown scale.scheme and invalid scale.domainMid on lines.color', () => {
      expect(
        validateSpec(
          basemapLinesSpec(
            validFeatureLines({
              color: {
                field: 'volume',
                type: 'quantitative',
                scale: { scheme: 'not-a-palette' },
              },
            }),
          ),
        ).errors,
      ).toEqual([
        expect.objectContaining({
          path: '/lines/color/scale/scheme',
          code: 'INVALID_VALUE',
          message: expect.stringMatching(
            /^Spec error: lines\.color\.scale\.scheme "not-a-palette"/,
          ),
        }),
      ]);

      expect(
        validateSpec(
          basemapLinesSpec(
            validFeatureLines({
              color: {
                field: 'volume',
                type: 'quantitative',
                scale: { domainMid: 80 },
              },
            }),
          ),
        ).errors,
      ).toEqual([
        expect.objectContaining({
          path: '/lines/color/scale/domainMid',
          code: 'INVALID_VALUE',
          message: expect.stringMatching(/domainMid requires a diverging scheme/),
        }),
      ]);

      expect(
        validateSpec(
          basemapLinesSpec(
            validFeatureLines({
              data: [{ ...FLOW_ROWS[0], volume: 0 }],
              color: {
                field: 'volume',
                type: 'quantitative',
                scale: { type: 'log' },
              },
            }),
          ),
        ).errors,
      ).toEqual([
        expect.objectContaining({
          path: '/lines/color/scale/type',
          code: 'INVALID_VALUE',
          message: expect.stringMatching(/Log color scale.*requires positive values/),
        }),
      ]);
    });

    it.each([
      'url(x)',
      'url(https://example.com/x)',
      'red; fill: url(https://example.com/x)',
    ])('rejects CSS-injecting lines.color value %j at /lines/color/value', (value) => {
      expect(
        validateSpec(basemapLinesSpec(validFeatureLines({ color: { value } }))).errors,
      ).toEqual([
        expect.objectContaining({
          path: '/lines/color/value',
          code: 'INVALID_VALUE',
          message: expect.stringContaining('lines.color.value'),
        }),
      ]);
    });

    it('rejects CSS-injecting entries in lines.color.scale.range', () => {
      expect(
        validateSpec(
          basemapLinesSpec(
            validFeatureLines({
              color: {
                field: 'corridor',
                type: 'nominal',
                scale: { range: ['#1b7fa3', 'url(https://example.com/x)'] },
              },
            }),
          ),
        ).errors,
      ).toEqual([
        expect.objectContaining({
          path: '/lines/color/scale/range/1',
          code: 'INVALID_VALUE',
          message: expect.stringContaining('lines.color.scale.range[1]'),
        }),
      ]);
    });

    it('keeps existing points.color error paths and messages unchanged', () => {
      const spec = {
        type: 'map',
        geo: { features: REGIONS, idField: 'name', projection: 'mercator' },
        data: [],
        encoding: {},
        points: {
          data: [{ name: 'Alpha', lon: -7.5, lat: 2.5 }],
          longitude: { field: 'lon', type: 'quantitative' },
          latitude: { field: 'lat', type: 'quantitative' },
          color: { field: 'name', value: '#c00' },
        },
      };
      expect(validateSpec(spec).errors).toEqual([
        expect.objectContaining({
          path: '/points/color/value',
          code: 'INVALID_VALUE',
          message: 'Spec error: points.color must have a "field" string or a "value" color',
        }),
        // The value form of the grammar has no field key.
        expect.objectContaining({ path: '/points/color/field', code: 'INVALID_VALUE' }),
      ]);
    });

    it('rejects a whitespace-only color field on points and lines alike', () => {
      const points = {
        type: 'map',
        geo: { features: REGIONS, idField: 'name', projection: 'mercator' },
        data: [],
        encoding: {},
        points: {
          data: [{ name: 'Alpha', lon: -7.5, lat: 2.5 }],
          longitude: { field: 'lon', type: 'quantitative' },
          latitude: { field: 'lat', type: 'quantitative' },
          color: { field: '  ', type: 'nominal' },
        },
      };
      const lines = basemapLinesSpec(
        validFeatureLines({ color: { field: '  ', type: 'nominal' } }),
      );
      for (const [spec, path] of [
        [points, '/points/color/field'],
        [lines, '/lines/color/field'],
      ] as const) {
        expect(validateSpec(spec).errors).toEqual([
          expect.objectContaining({ path, code: 'INVALID_VALUE' }),
        ]);
      }
    });
  });
});
