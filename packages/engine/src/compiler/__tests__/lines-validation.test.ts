import { describe, expect, it } from 'vitest';
import { validateSpec } from '../validate';

const REGIONS = {
  type: 'FeatureCollection',
  features: [
    {
      type: 'Feature',
      id: 'Alpha',
      properties: { name: 'Alpha' },
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [-10, 0],
            [-5, 0],
            [-5, 5],
            [-10, 5],
            [-10, 0],
          ],
        ],
      },
    },
    {
      type: 'Feature',
      id: 'Beta',
      properties: { name: 'Beta' },
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [5, 0],
            [10, 0],
            [10, 5],
            [5, 5],
            [5, 0],
          ],
        ],
      },
    },
    {
      type: 'Feature',
      id: 'Gamma',
      properties: { name: 'Gamma' },
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [-2, 10],
            [3, 10],
            [3, 15],
            [-2, 15],
            [-2, 10],
          ],
        ],
      },
    },
  ],
};

const FLOW_ROWS = [
  {
    id: 'a-b',
    from: 'Alpha',
    to: 'Beta',
    lon: -7.5,
    lat: 2.5,
    lon2: 7.5,
    lat2: 2.5,
    volume: 120,
    corridor: 'Eastbound',
  },
  {
    id: 'b-g',
    from: 'Beta',
    to: 'Gamma',
    lon: 7.5,
    lat: 2.5,
    lon2: 0.5,
    lat2: 12.5,
    volume: 45,
    corridor: 'Northbound',
  },
];

function basemapLinesSpec(lines: unknown) {
  return {
    type: 'map',
    geo: { features: REGIONS, idField: 'name', projection: 'mercator' },
    data: [],
    encoding: {},
    lines,
  };
}

function choroplethLinesSpec(lines: unknown) {
  return {
    type: 'map',
    geo: { features: REGIONS, idField: 'name', projection: 'mercator' },
    data: [
      { region: 'Alpha', value: 10 },
      { region: 'Beta', value: 20 },
    ],
    encoding: {
      key: { field: 'region', type: 'nominal' },
      color: { field: 'value', type: 'quantitative' },
    },
    lines,
  };
}

function validFeatureLines(overrides: Record<string, unknown> = {}) {
  return {
    data: FLOW_ROWS,
    feature: { field: 'from', type: 'nominal' },
    feature2: { field: 'to', type: 'nominal' },
    ...overrides,
  };
}

function validCoordLines(overrides: Record<string, unknown> = {}) {
  return {
    data: FLOW_ROWS,
    longitude: { field: 'lon', type: 'quantitative' },
    latitude: { field: 'lat', type: 'quantitative' },
    longitude2: { field: 'lon2', type: 'quantitative' },
    latitude2: { field: 'lat2', type: 'quantitative' },
    ...overrides,
  };
}

describe('map lines layer validation', () => {
  describe('valid specs', () => {
    it('accepts a lines-only basemap spec with all optional channels and settings', () => {
      const result = validateSpec(
        basemapLinesSpec(
          validFeatureLines({
            size: { field: 'volume', type: 'quantitative' },
            color: { field: 'corridor', type: 'nominal' },
            key: { field: 'id', type: 'nominal' },
            curve: 'arc',
            arrow: true,
            opacity: 0.7,
            tooltip: [
              { field: 'from', type: 'nominal' },
              { field: 'volume', type: 'quantitative' },
            ],
          }),
        ),
      );
      expect(result.valid).toBe(true);
      expect(result.errors).toEqual([]);
    });

    it('accepts coordinate-to-coordinate and mixed coordinate/feature endpoints', () => {
      const coordToCoord = validateSpec(basemapLinesSpec(validCoordLines()));
      expect(coordToCoord.errors).toEqual([]);

      const coordsToFeature = validateSpec(
        basemapLinesSpec({
          data: FLOW_ROWS,
          longitude: { field: 'lon', type: 'quantitative' },
          latitude: { field: 'lat', type: 'quantitative' },
          feature2: { field: 'to', type: 'nominal' },
        }),
      );
      expect(coordsToFeature.errors).toEqual([]);

      const featureToCoords = validateSpec(
        basemapLinesSpec({
          data: FLOW_ROWS,
          feature: { field: 'from', type: 'nominal' },
          longitude2: { field: 'lon2', type: 'quantitative' },
          latitude2: { field: 'lat2', type: 'quantitative' },
        }),
      );
      expect(featureToCoords.errors).toEqual([]);
    });

    it('skips the column check when lines.data is empty', () => {
      const result = validateSpec(
        basemapLinesSpec({
          data: [],
          feature: { field: 'anyStart', type: 'nominal' },
          feature2: { field: 'anyEnd', type: 'nominal' },
          size: { field: 'anySize', type: 'quantitative' },
          color: { field: 'anyColor', type: 'nominal' },
          key: { field: 'anyKey', type: 'nominal' },
          tooltip: [{ field: 'anyTip', type: 'nominal' }],
        }),
      );
      expect(result.errors).toEqual([]);
    });

    it('takes available columns as the union of keys across all rows', () => {
      const result = validateSpec(
        basemapLinesSpec({
          data: [
            { from: 'Alpha', to: 'Beta' },
            { from: 'Beta', to: 'Gamma', volume: 50 },
          ],
          feature: { field: 'from', type: 'nominal' },
          feature2: { field: 'to', type: 'nominal' },
          size: { field: 'volume', type: 'quantitative' },
        }),
      );
      expect(result.errors).toEqual([]);
    });

    it('rejects a line channel without its field type, which the published grammar requires', () => {
      const lines = {
        data: FLOW_ROWS,
        feature: { field: 'from', type: 'nominal' },
        feature2: { field: 'to', type: 'nominal' },
        size: { field: 'volume' },
      };
      expect(validateSpec(basemapLinesSpec(lines)).errors).toEqual([
        {
          code: 'MISSING_FIELD',
          path: '/lines/size/type',
          message: 'Missing required field "type" at /lines/size',
          suggestion: 'Add "type".',
        },
      ]);
    });

    it.each(['arc', 'straight', 'great-circle'] as const)('accepts curve %j', (curve) => {
      expect(validateSpec(basemapLinesSpec(validFeatureLines({ curve }))).errors).toEqual([]);
    });

    it.each([0, 0.5, 1])('accepts boundary opacity %s', (opacity) => {
      expect(validateSpec(basemapLinesSpec(validFeatureLines({ opacity }))).errors).toEqual([]);
    });

    it('accepts fixed color value, quantitative color scale, single tooltip, arrow false, and choropleth coexistence', () => {
      expect(
        validateSpec(
          choroplethLinesSpec(
            validFeatureLines({
              color: { value: '#1b7fa3' },
              arrow: false,
              tooltip: { field: 'volume', type: 'quantitative' },
            }),
          ),
        ).errors,
      ).toEqual([]);

      expect(
        validateSpec(
          basemapLinesSpec(
            validFeatureLines({
              color: { field: 'volume', type: 'quantitative', scale: { scheme: 'blue' } },
              tooltip: [],
            }),
          ),
        ).errors,
      ).toEqual([]);
    });
  });

  describe('rule 1: lines must be a plain object', () => {
    it.each([
      ['an array', []],
      ['a string', 'flows'],
      ['null', null],
      ['a number', 42],
      ['a boolean', true],
    ])('rejects lines as %s at /lines', (_label, lines) => {
      expect(validateSpec(choroplethLinesSpec(lines)).errors).toEqual([
        expect.objectContaining({
          path: '/lines',
          code: 'INVALID_TYPE',
          message: expect.stringMatching(/^Spec error: lines must be an object/),
          suggestion: expect.any(String),
        }),
      ]);
    });
  });

  describe('rule 2: lines.data must be an array', () => {
    it.each([
      ['missing', undefined],
      ['null', null],
      ['a string', 'rows'],
      ['an object', { values: FLOW_ROWS }],
      ['a number', 10],
    ])('rejects lines.data when %s at /lines/data', (_label, data) => {
      expect(validateSpec(basemapLinesSpec(validFeatureLines({ data }))).errors).toEqual([
        expect.objectContaining({
          path: '/lines/data',
          code: 'INVALID_TYPE',
          message: expect.stringMatching(/^Spec error: lines\.data must be an array/),
          suggestion: expect.any(String),
        }),
      ]);
    });
  });

  describe('rule 3: start and end placement channels', () => {
    it('reports data, start, and end errors for an empty lines object', () => {
      expect(validateSpec(basemapLinesSpec({})).errors).toEqual([
        expect.objectContaining({
          path: '/lines/data',
          code: 'INVALID_TYPE',
          message: expect.stringMatching(/^Spec error: lines\.data must be an array/),
        }),
        expect.objectContaining({
          path: '/lines/feature',
          code: 'MISSING_FIELD',
          message: expect.stringMatching(/^Spec error: .*feature.*longitude.*latitude/),
          suggestion: expect.stringMatching(/feature.*longitude.*latitude/),
        }),
        expect.objectContaining({
          path: '/lines/feature2',
          code: 'MISSING_FIELD',
          message: expect.stringMatching(/^Spec error: .*feature2.*longitude2.*latitude2/),
          suggestion: expect.stringMatching(/feature2.*longitude2.*latitude2/),
        }),
      ]);
    });

    it('rejects a start with neither feature nor coordinates', () => {
      expect(
        validateSpec(
          basemapLinesSpec({
            data: FLOW_ROWS,
            feature2: { field: 'to', type: 'nominal' },
          }),
        ).errors,
      ).toEqual([
        expect.objectContaining({
          path: '/lines/feature',
          code: 'MISSING_FIELD',
          message: expect.stringMatching(/^Spec error: .*feature.*longitude.*latitude/),
          suggestion: expect.stringMatching(/feature.*longitude.*latitude/),
        }),
      ]);
    });

    it('rejects an end with neither feature2 nor coordinates', () => {
      expect(
        validateSpec(
          basemapLinesSpec({
            data: FLOW_ROWS,
            feature: { field: 'from', type: 'nominal' },
          }),
        ).errors,
      ).toEqual([
        expect.objectContaining({
          path: '/lines/feature2',
          code: 'MISSING_FIELD',
          message: expect.stringMatching(/^Spec error: .*feature2.*longitude2.*latitude2/),
          suggestion: expect.stringMatching(/feature2.*longitude2.*latitude2/),
        }),
      ]);
    });

    it.each([
      [
        'start feature with both longitude and latitude',
        validFeatureLines({
          longitude: { field: 'lon', type: 'quantitative' },
          latitude: { field: 'lat', type: 'quantitative' },
        }),
        '/lines/feature',
        /feature.*cannot be combined.*longitude.*latitude/,
      ],
      [
        'start feature with longitude only',
        validFeatureLines({ longitude: { field: 'lon', type: 'quantitative' } }),
        '/lines/feature',
        /feature.*cannot be combined.*longitude.*latitude/,
      ],
      [
        'start feature with latitude only',
        validFeatureLines({ latitude: { field: 'lat', type: 'quantitative' } }),
        '/lines/feature',
        /feature.*cannot be combined.*longitude.*latitude/,
      ],
      [
        'end feature2 with both longitude2 and latitude2',
        validFeatureLines({
          longitude2: { field: 'lon2', type: 'quantitative' },
          latitude2: { field: 'lat2', type: 'quantitative' },
        }),
        '/lines/feature2',
        /feature2.*cannot be combined.*longitude2.*latitude2/,
      ],
      [
        'end feature2 with longitude2 only',
        validFeatureLines({ longitude2: { field: 'lon2', type: 'quantitative' } }),
        '/lines/feature2',
        /feature2.*cannot be combined.*longitude2.*latitude2/,
      ],
      [
        'end feature2 with latitude2 only',
        validFeatureLines({ latitude2: { field: 'lat2', type: 'quantitative' } }),
        '/lines/feature2',
        /feature2.*cannot be combined.*longitude2.*latitude2/,
      ],
    ])('rejects %s', (_label, lines, path, pattern) => {
      expect(validateSpec(basemapLinesSpec(lines)).errors).toEqual([
        expect.objectContaining({
          path,
          code: 'INVALID_VALUE',
          message: expect.stringMatching(pattern),
        }),
      ]);
    });

    it.each([
      [
        'start longitude without latitude',
        {
          data: FLOW_ROWS,
          longitude: { field: 'lon', type: 'quantitative' },
          feature2: { field: 'to', type: 'nominal' },
        },
        '/lines/latitude',
        /latitude.*longitude/,
      ],
      [
        'start latitude without longitude',
        {
          data: FLOW_ROWS,
          latitude: { field: 'lat', type: 'quantitative' },
          feature2: { field: 'to', type: 'nominal' },
        },
        '/lines/longitude',
        /longitude.*latitude/,
      ],
      [
        'end longitude2 without latitude2',
        {
          data: FLOW_ROWS,
          feature: { field: 'from', type: 'nominal' },
          longitude2: { field: 'lon2', type: 'quantitative' },
        },
        '/lines/latitude2',
        /latitude2.*longitude2/,
      ],
      [
        'end latitude2 without longitude2',
        {
          data: FLOW_ROWS,
          feature: { field: 'from', type: 'nominal' },
          latitude2: { field: 'lat2', type: 'quantitative' },
        },
        '/lines/longitude2',
        /longitude2.*latitude2/,
      ],
    ])('rejects %s', (_label, lines, path, pattern) => {
      expect(validateSpec(basemapLinesSpec(lines)).errors).toEqual([
        expect.objectContaining({
          path,
          code: 'MISSING_FIELD',
          message: expect.stringMatching(pattern),
        }),
      ]);
    });
  });

  describe('rule 4: channel objects require a non-empty string field', () => {
    it.each([
      [
        'feature',
        validFeatureLines({ feature: { type: 'nominal' } }),
        '/lines/feature/field',
        'MISSING_FIELD',
      ],
      [
        'feature2',
        validFeatureLines({ feature2: { field: '', type: 'nominal' } }),
        '/lines/feature2/field',
        'INVALID_VALUE',
      ],
      [
        'longitude',
        validCoordLines({ longitude: { field: '   ', type: 'quantitative' } }),
        '/lines/longitude/field',
        'INVALID_VALUE',
      ],
      [
        'latitude',
        validCoordLines({ latitude: { field: 42, type: 'quantitative' } }),
        '/lines/latitude/field',
        'INVALID_TYPE',
      ],
      [
        'longitude2',
        validCoordLines({ longitude2: 'lon2' }),
        '/lines/longitude2/field',
        'INVALID_TYPE',
      ],
      ['latitude2', validCoordLines({ latitude2: null }), '/lines/latitude2/field', 'INVALID_TYPE'],
      [
        'size',
        validFeatureLines({ size: { type: 'quantitative' } }),
        '/lines/size/field',
        'MISSING_FIELD',
      ],
      [
        'key',
        validFeatureLines({ key: { field: '', type: 'nominal' } }),
        '/lines/key/field',
        'INVALID_VALUE',
      ],
    ])('rejects malformed %s channel at %s', (_label, lines, path, code) => {
      expect(validateSpec(basemapLinesSpec(lines)).errors).toEqual([
        expect.objectContaining({
          path,
          code,
          message: expect.stringMatching(/^Spec error: .*field/),
        }),
      ]);
    });

    it('rejects a tooltip given as a bare string, malformed object, or malformed array entry', () => {
      expect(
        validateSpec(basemapLinesSpec(validFeatureLines({ tooltip: 'volume' }))).errors,
      ).toEqual([
        expect.objectContaining({
          path: '/lines/tooltip/field',
          code: 'INVALID_TYPE',
          message: expect.stringMatching(/^Spec error: lines\.tooltip.*field/),
        }),
      ]);

      expect(
        validateSpec(basemapLinesSpec(validFeatureLines({ tooltip: { type: 'nominal' } }))).errors,
      ).toEqual([
        expect.objectContaining({
          path: '/lines/tooltip/field',
          code: 'MISSING_FIELD',
          message: expect.stringMatching(/^Spec error: lines\.tooltip.*field/),
        }),
      ]);

      expect(
        validateSpec(
          basemapLinesSpec(
            validFeatureLines({ tooltip: [{ field: 'from', type: 'nominal' }, 'volume'] }),
          ),
        ).errors,
      ).toEqual([
        expect.objectContaining({
          path: '/lines/tooltip/1/field',
          code: 'INVALID_TYPE',
          message: expect.stringMatching(/^Spec error: lines\.tooltip\[1\].*field/),
        }),
      ]);

      expect(
        validateSpec(
          basemapLinesSpec(
            validFeatureLines({
              tooltip: [
                { field: 'from', type: 'nominal' },
                { field: '', type: 'nominal' },
              ],
            }),
          ),
        ).errors,
      ).toEqual([
        expect.objectContaining({
          path: '/lines/tooltip/1/field',
          code: 'INVALID_VALUE',
          message: expect.stringMatching(/^Spec error: lines\.tooltip\[1\].*field/),
        }),
      ]);
    });
  });

  describe('rule 5: did-you-mean column existence checks', () => {
    it.each([
      [
        'feature',
        validFeatureLines({ feature: { field: 'frm', type: 'nominal' } }),
        '/lines/feature/field',
        'from',
      ],
      [
        'feature2',
        validFeatureLines({ feature2: { field: 'too', type: 'nominal' } }),
        '/lines/feature2/field',
        'to',
      ],
      [
        'longitude',
        validCoordLines({ longitude: { field: 'lonn', type: 'quantitative' } }),
        '/lines/longitude/field',
        'lon',
      ],
      [
        'latitude',
        validCoordLines({ latitude: { field: 'latt', type: 'quantitative' } }),
        '/lines/latitude/field',
        'lat',
      ],
      [
        'longitude2',
        validCoordLines({ longitude2: { field: 'lon22', type: 'quantitative' } }),
        '/lines/longitude2/field',
        'lon2',
      ],
      [
        'latitude2',
        validCoordLines({ latitude2: { field: 'lat22', type: 'quantitative' } }),
        '/lines/latitude2/field',
        'lat2',
      ],
      [
        'size',
        validFeatureLines({ size: { field: 'volum', type: 'quantitative' } }),
        '/lines/size/field',
        'volume',
      ],
      [
        'key',
        validFeatureLines({ key: { field: 'idd', type: 'nominal' } }),
        '/lines/key/field',
        'id',
      ],
      [
        'field color',
        validFeatureLines({ color: { field: 'coridor', type: 'nominal' } }),
        '/lines/color/field',
        'corridor',
      ],
      [
        'single tooltip',
        validFeatureLines({ tooltip: { field: 'volum', type: 'quantitative' } }),
        '/lines/tooltip/field',
        'volume',
      ],
      [
        'tooltip array entry',
        validFeatureLines({
          tooltip: [
            { field: 'from', type: 'nominal' },
            { field: 'volum', type: 'quantitative' },
          ],
        }),
        '/lines/tooltip/1/field',
        'volume',
      ],
    ])('suggests nearest column for misspelled %s', (_label, lines, path, expected) => {
      expect(validateSpec(basemapLinesSpec(lines)).errors).toEqual([
        expect.objectContaining({
          path,
          code: 'DATA_FIELD_MISSING',
          message: expect.stringMatching(
            /^Spec error: .*does not exist in lines\.data.*Available columns:/,
          ),
          suggestion: expect.stringContaining(`Did you mean "${expected}"?`),
        }),
      ]);
    });

    it('omits did-you-mean when no column is close and handles non-object rows without throwing', () => {
      const unrelated = validateSpec(
        basemapLinesSpec(validFeatureLines({ size: { field: 'zzzzzzzz', type: 'quantitative' } })),
      ).errors;
      expect(unrelated).toEqual([
        expect.objectContaining({
          path: '/lines/size/field',
          code: 'DATA_FIELD_MISSING',
          message: expect.stringMatching(/^Spec error: .*Available columns:/),
          suggestion: expect.stringContaining('volume'),
        }),
      ]);
      expect(unrelated[0].suggestion).not.toContain('Did you mean');

      const withNullRow = validateSpec(
        basemapLinesSpec({
          data: [null, { from: 'Alpha', to: 'Beta' }],
          feature: { field: 'from', type: 'nominal' },
          feature2: { field: 'to', type: 'nominal' },
        }),
      );
      // A row must be an object; the null row is reported without stopping the other checks.
      expect(withNullRow.errors).toEqual([
        {
          code: 'INVALID_TYPE',
          path: '/lines/data/0',
          message: 'Expected object at /lines/data/0, got null',
          suggestion: 'Provide object here.',
        },
      ]);

      const allNullRows = validateSpec(
        basemapLinesSpec({
          data: [null],
          feature: { field: 'from', type: 'nominal' },
          feature2: { field: 'to', type: 'nominal' },
        }),
      );
      expect(allNullRows.errors).toEqual([
        expect.objectContaining({ path: '/lines/feature/field', code: 'DATA_FIELD_MISSING' }),
        expect.objectContaining({ path: '/lines/feature2/field', code: 'DATA_FIELD_MISSING' }),
        expect.objectContaining({ path: '/lines/data/0', code: 'INVALID_TYPE' }),
      ]);
    });
  });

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
