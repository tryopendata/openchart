/**
 * Diagnostics name what the author wrote. Row errors inside a `data: { values }` wrapper point at
 * the wrapped rows, once each, wherever the wrapper sits in a layer tree, and a map channel's
 * field is reported missing only when it is absent. Every public entry point agrees.
 */
import { describe, expect, it } from 'vitest';
import { prepareChartSpec } from '../../compile/prepare';
import {
  compileChart,
  compileChartPlayback,
  compileGeoMap,
  compileLayer,
  validateSpec,
} from '../../index';
import { compile } from '../index';
import type { ValidationError } from '../types';

const size = { width: 600, height: 400 };
const rows = [
  { month: 'Jan', sales: 10 },
  { month: 'Feb', sales: 12 },
];
const encoding = {
  x: { field: 'month', type: 'nominal' },
  y: { field: 'sales', type: 'quantitative' },
};
const leaf = { mark: 'bar', encoding };

const FORMS =
  'Provide the rows inline as data: [...] or data: { values: [...] }, e.g. data: [{ x: 1, y: 2 }].';
const notARow = 'Spec error: each item in "data" must be a plain object';
const empty = 'Spec error: "data" must be a non-empty array';

type Reported = [path: string, code: ValidationError['code'], message: string];

function reported(spec: unknown): Reported[] {
  return validateSpec(spec).errors.map(({ path, code, message }) => [path, code, message]);
}

/**
 * The message each chart entry point throws, or 'accepted'. Playback rejects any valid chart
 * without encoding.time, so it only joins the comparison for invalid input.
 */
function thrownBy(spec: Record<string, unknown>, playback = true): [string, string][] {
  const entries: [string, () => unknown][] = [
    ['compile', () => compile(spec as never)],
    ['compileChart', () => compileChart(spec as never, size)],
    ['prepareChartSpec', () => prepareChartSpec(spec, size)],
  ];
  if (playback)
    entries.push(['compileChartPlayback', () => compileChartPlayback(spec as never, size)]);
  if (Array.isArray(spec.layer))
    entries.push(['compileLayer', () => compileLayer(spec as never, size)]);
  return entries.map(([name, run]) => {
    try {
      run();
      return [name, 'accepted'];
    } catch (error) {
      expect(error).not.toBeInstanceOf(TypeError);
      return [name, (error as Error).message];
    }
  });
}

function invalidSpecMessage(errors: readonly ValidationError[]): string {
  const lines = errors.map((e) =>
    e.message.includes(e.path) ? e.message : `${e.path}: ${e.message}`,
  );
  return ['Invalid spec:', ...lines].join('\n');
}

const chartCases: [string, Record<string, unknown>, Reported[]][] = [
  [
    'primitive rows in a chart wrapper',
    { ...leaf, data: { values: [5, 6] } },
    [
      ['/data/values/0', 'INVALID_TYPE', notARow],
      ['/data/values/1', 'INVALID_TYPE', 'Expected object at /data/values/1, got 6'],
    ],
  ],
  [
    'primitive rows in a layer parent wrapper inherited by two leaves',
    { data: { values: [5] }, encoding, layer: [{ mark: 'bar' }, { mark: 'point' }] },
    [['/data/values/0', 'INVALID_TYPE', notARow]],
  ],
  [
    'primitive rows in a leaf wrapper',
    { layer: [{ ...leaf, data: { values: [5] } }] },
    [['/layer/0/data/values/0', 'INVALID_TYPE', notARow]],
  ],
  [
    'primitive rows in a nested layer wrapper',
    { layer: [{ data: { values: [5] }, layer: [leaf] }] },
    [['/layer/0/data/values/0', 'INVALID_TYPE', notARow]],
  ],
  [
    'an empty chart wrapper',
    { ...leaf, data: { values: [] } },
    [['/data/values', 'EMPTY_DATA', empty]],
  ],
  [
    'an empty wrapper inherited by two leaves',
    { data: { values: [] }, layer: [leaf, { ...leaf, mark: 'point' }] },
    [['/data/values', 'EMPTY_DATA', empty]],
  ],
  [
    'a wrapper whose rows are a string',
    { ...leaf, data: { values: 'invalid' } },
    [['/data/values', 'INVALID_TYPE', 'Spec error: "data.values" must be an array']],
  ],
  [
    'a wrapper with a misspelled values key',
    { ...leaf, data: { value: [] } },
    [
      [
        '/data/values',
        'MISSING_FIELD',
        'Spec error: a "data" object must hold its rows in "values"',
      ],
      ['/data/value', 'INVALID_VALUE', 'Unknown field "value" at /data'],
    ],
  ],
  [
    'a misspelled wrapper inherited by a leaf',
    { data: { value: [] }, layer: [leaf] },
    [
      [
        '/data/values',
        'MISSING_FIELD',
        'Spec error: a "data" object must hold its rows in "values"',
      ],
      ['/data/value', 'INVALID_VALUE', 'Unknown field "value" at /data'],
    ],
  ],
  [
    'the remote url form',
    { ...leaf, data: { url: 'rows.csv' } },
    [
      [
        '/data/url',
        'INVALID_VALUE',
        'Spec error: data.url is not supported (openchart does not fetch remote data)',
      ],
      ['/data/values', 'MISSING_FIELD', 'Missing required field "values" at /data'],
    ],
  ],
  ['absent data', leaf, [['/data', 'MISSING_FIELD', 'Spec error: chart requires "data"']]],
  [
    'a missing column in an encoding two leaves inherit',
    {
      data: rows,
      encoding: { ...encoding, y: { field: 'sale', type: 'quantitative' } },
      layer: [{ mark: 'bar' }, { mark: 'point' }],
    },
    [
      [
        '/encoding/y/field',
        'DATA_FIELD_MISSING',
        'Spec error: encoding.y.field "sale" does not exist in data. Available columns: month, sales',
      ],
    ],
  ],
  [
    'a missing column with wrapped rows',
    {
      ...leaf,
      data: { values: rows },
      encoding: { ...encoding, x: { field: 'mnth', type: 'nominal' } },
    },
    [
      [
        '/encoding/x/field',
        'DATA_FIELD_MISSING',
        'Spec error: encoding.x.field "mnth" does not exist in data. Available columns: month, sales',
      ],
    ],
  ],
];

describe('wrapped chart data diagnostics', () => {
  for (const [name, spec, expected] of chartCases) {
    it(`reports ${name} at the authored pointers, once each, from every entry point`, () => {
      const before = structuredClone(spec);
      expect(reported(spec)).toEqual(expected);
      const message = invalidSpecMessage(validateSpec(spec).errors);
      const outcomes = thrownBy(spec);
      expect(outcomes).toEqual(outcomes.map(([entry]) => [entry, message]));
      expect(spec).toEqual(before);
    });
  }

  it('guides every malformed data value to both row forms', () => {
    for (const data of [undefined, null, 'rows', { value: [] }, { values: 'rows' }]) {
      const errors = validateSpec({ ...leaf, data }).errors;
      expect(errors[0]?.suggestion, JSON.stringify(data)).toBe(FORMS);
    }
  });

  it('accepts wrapped rows at every level', () => {
    for (const spec of [
      { ...leaf, data: { values: rows } },
      { data: { values: rows }, layer: [leaf] },
      { layer: [{ data: { values: rows }, layer: [leaf] }] },
    ]) {
      expect(reported(spec)).toEqual([]);
      const outcomes = thrownBy(spec, false);
      expect(outcomes).toEqual(outcomes.map(([entry]) => [entry, 'accepted']));
    }
  });
});

const square = {
  type: 'Feature',
  id: 'A',
  properties: { name: 'A' },
  geometry: {
    type: 'Polygon',
    coordinates: [
      [
        [0, 0],
        [0, 10],
        [10, 10],
        [10, 0],
        [0, 0],
      ],
    ],
  },
};
const features = { type: 'FeatureCollection', features: [square] };

function choropleth(encodingPatch: Record<string, unknown>): Record<string, unknown> {
  return {
    type: 'map',
    geo: { features },
    data: [{ id: 'A', value: 3 }],
    encoding: {
      key: { field: 'id', type: 'nominal' },
      color: { field: 'value', type: 'quantitative' },
      ...encodingPatch,
    },
  };
}

function symbols(pointsPatch: Record<string, unknown>): Record<string, unknown> {
  return {
    type: 'map',
    geo: { features },
    data: [],
    encoding: {},
    points: {
      data: [{ lon: 5, lat: 5, kind: 'a', size: 2, id: 'p' }],
      longitude: { field: 'lon', type: 'quantitative' },
      latitude: { field: 'lat', type: 'quantitative' },
      ...pointsPatch,
    },
  };
}

const quantitative = (field: unknown) => ({ field, type: 'quantitative' });
const nominal = (field: unknown) => ({ field, type: 'nominal' });

const mapCases: [string, Record<string, unknown>, string, ValidationError['code']][] = [
  [
    'a numeric line field',
    {
      ...choropleth({}),
      lines: { data: [{ from: 'A', to: 'A' }], feature: nominal(16), feature2: nominal('to') },
    },
    '/lines/feature/field',
    'INVALID_TYPE',
  ],
  [
    'a null point color field',
    symbols({ color: nominal(null) }),
    '/points/color/field',
    'INVALID_TYPE',
  ],
  [
    'a blank fixed color',
    symbols({ color: { value: '' } }),
    '/points/color/value',
    'INVALID_VALUE',
  ],
  [
    'a numeric region time field',
    choropleth({ time: quantitative(13) }),
    '/encoding/time/field',
    'INVALID_TYPE',
  ],
  [
    'a null point time field',
    symbols({ key: nominal('id'), time: quantitative(null) }),
    '/points/time/field',
    'INVALID_TYPE',
  ],
  [
    'a numeric point key during playback',
    symbols({ key: nominal(12), time: quantitative('size') }),
    '/points/key/field',
    'INVALID_TYPE',
  ],
  [
    'a numeric region key during playback',
    choropleth({ key: nominal(12), time: quantitative('value') }),
    '/encoding/key/field',
    'INVALID_TYPE',
  ],
  [
    'a numeric longitude field',
    symbols({ longitude: quantitative(12) }),
    '/points/longitude/field',
    'INVALID_TYPE',
  ],
  [
    'a null latitude field',
    symbols({ latitude: quantitative(null) }),
    '/points/latitude/field',
    'INVALID_TYPE',
  ],
  [
    'an empty latitude field',
    symbols({ latitude: quantitative('') }),
    '/points/latitude/field',
    'INVALID_VALUE',
  ],
  [
    'an absent longitude field',
    symbols({ longitude: { type: 'quantitative' } }),
    '/points/longitude/field',
    'MISSING_FIELD',
  ],
  [
    'a numeric point size field',
    symbols({ size: quantitative(12) }),
    '/points/size/field',
    'INVALID_TYPE',
  ],
  ['a numeric point key field', symbols({ key: nominal(12) }), '/points/key/field', 'INVALID_TYPE'],
  [
    'a numeric point shape field',
    symbols({ shape: nominal(12) }),
    '/points/shape/field',
    'INVALID_TYPE',
  ],
  [
    'a numeric point feature field',
    symbols({ longitude: undefined, latitude: undefined, feature: nominal(12) }),
    '/points/feature/field',
    'INVALID_TYPE',
  ],
  [
    'a numeric region key field',
    choropleth({ key: nominal(12) }),
    '/encoding/key/field',
    'INVALID_TYPE',
  ],
  [
    'a numeric region color field',
    choropleth({ color: quantitative(12) }),
    '/encoding/color/field',
    'INVALID_TYPE',
  ],
  [
    'an empty region color field',
    choropleth({ color: quantitative('') }),
    '/encoding/color/field',
    'INVALID_VALUE',
  ],
  ['an absent region key', choropleth({ key: undefined }), '/encoding/key', 'MISSING_FIELD'],
];

describe('map field diagnostics', () => {
  it('compiles both bases', () => {
    for (const spec of [choropleth({}), symbols({})]) {
      expect(validateSpec(spec).errors).toEqual([]);
      expect(() => compileGeoMap(spec, size)).not.toThrow();
    }
  });

  for (const [name, spec, path, code] of mapCases) {
    it(`reports ${name} as ${code} at ${path}`, () => {
      const errors = validateSpec(spec).errors;
      expect(errors.map((error) => [error.path, error.code])).toEqual([[path, code]]);
      expect(() => compileGeoMap(spec, size)).toThrow(invalidSpecMessage(errors));
    });
  }
});
