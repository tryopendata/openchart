/**
 * Map overlay channels written in the chart form: nested in `points.encoding` or `lines.encoding`,
 * or coordinates in the map's own `encoding`. Each is one error at the authored pointer, and the
 * channels its suggestion lists paste into a map that draws what the author described.
 */
import { readFileSync } from 'node:fs';
import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { compileGeoMap } from '../../compile';
import { validateSpec } from '../validate';
import { basemapLinesSpec, FLOW_ROWS, REGIONS } from './lines-validation.test-support';

type Spec = Record<string, unknown>;

const quantitative = (field: string) => ({ field, type: 'quantitative' });
const nominal = (field: string) => ({ field, type: 'nominal' });

const start = { longitude: quantitative('lon'), latitude: quantitative('lat') };
const end = { longitude2: quantitative('lon2'), latitude2: quantitative('lat2') };
const size = quantitative('volume');

const START =
  '"longitude": {"field":"lon","type":"quantitative"}, "latitude": {"field":"lat","type":"quantitative"}';
const END =
  '"longitude2": {"field":"lon2","type":"quantitative"}, "latitude2": {"field":"lat2","type":"quantitative"}';
const SIZE = '"size": {"field":"volume","type":"quantitative"}';

const basemap: Spec = { ...basemapLinesSpec(undefined) };
delete basemap.lines;
const withPoints = (points: Spec): Spec => ({ ...basemap, points: { data: FLOW_ROWS, ...points } });
const withLines = (lines: Spec): Spec => ({ ...basemap, lines: { data: FLOW_ROWS, ...lines } });
/** A map with its rows in `data` and its channels in `encoding`, like a chart. */
const chartForm = (encoding: Spec): Spec => ({ ...basemap, data: FLOW_ROWS, encoding });

/** Every error as path, message and suggestion. Validation leaves the spec as authored. */
function reported(spec: Spec) {
  const before = JSON.stringify(spec);
  const { errors } = validateSpec(spec);
  expect(JSON.stringify(spec)).toBe(before);
  return errors.map(({ path, message, suggestion }) => [path, message, suggestion]);
}

/** The object members a suggestion ends with, parsed as the author would paste them. */
function pasted(spec: Spec, path: string, lead: string): Spec {
  const suggestion =
    validateSpec(spec).errors.find((error) => error.path === path)?.suggestion ?? '';
  expect(suggestion).toContain(lead);
  return JSON.parse(`{${suggestion.slice(suggestion.indexOf(lead) + lead.length)}}`);
}

const layoutOf = (spec: Spec) =>
  compileGeoMap(spec as unknown as GeoMapSpec, { width: 600, height: 400 });

describe('channels nested in an overlay encoding', () => {
  it('reports points.encoding once and lists its channels for points', () => {
    expect(reported(withPoints({ encoding: { ...start, size } }))).toEqual([
      [
        '/points/encoding',
        'Spec error: points has no "encoding" object. Its channels sit directly on points, beside points.data',
        `Delete points.encoding and set on points: ${START}, ${SIZE}`,
      ],
    ]);
  });

  it('reports lines.encoding once with both ends and the settings written beside them', () => {
    expect(reported(withLines({ encoding: { ...start, ...end, size, arrow: true } }))).toEqual([
      [
        '/lines/encoding',
        'Spec error: lines has no "encoding" object. Its channels sit directly on lines, beside lines.data',
        `Delete lines.encoding and set on lines: ${START}, ${END}, ${SIZE}, "arrow": true`,
      ],
    ]);
  });

  it.each([
    ['points', withPoints, { ...start, size, key: nominal('id'), shape: 'square', opacity: 0.5 }],
    ['points', withPoints, { feature: nominal('from'), color: { value: '#c0392b' } }],
    ['lines', withLines, { ...start, ...end, size, color: nominal('corridor'), curve: 'straight' }],
    ['lines', withLines, { feature: nominal('from'), ...end, arrow: true, bundle: true }],
  ] as const)('draws the flat %s map once its suggestion is pasted (%#)', (layer, map, channels) => {
    const paste = pasted(map({ encoding: channels }), `/${layer}/encoding`, `set on ${layer}: `);
    expect(paste).toEqual(channels);
    const fixed = map(paste);
    expect(validateSpec(fixed).errors).toEqual([]);
    const { pointMarks, lineMarks } = layoutOf(fixed);
    expect((layer === 'points' ? pointMarks : lineMarks)?.length).toBe(2);
  });

  it.each([
    [
      'nested in the layer',
      withPoints({ encoding: { longitude: { field: 'lon' }, latitude: start.latitude } }),
      '/points/encoding/longitude',
    ],
    [
      "in the map's own encoding",
      {
        ...withPoints({}),
        data: [],
        encoding: { longitude: { field: 'lon' }, latitude: start.latitude },
      },
      '/encoding/longitude',
    ],
  ])('reports a missing type beside a channel %s', (_place, spec, channel) => {
    expect(reported(spec)).toContainEqual([
      `${channel}/type`,
      `Missing required field "type" at ${channel}`,
      'Add "type".',
    ]);
  });

  it('keeps the flat channels and lists only the nested ones', () => {
    expect(
      reported(withPoints({ longitude: start.longitude, encoding: { latitude: start.latitude } })),
    ).toEqual([
      [
        '/points/encoding',
        expect.any(String),
        'Delete points.encoding and set on points: "latitude": {"field":"lat","type":"quantitative"}',
      ],
    ]);
  });

  it('asks which value to keep when a nested channel contradicts a flat one', () => {
    expect(
      reported(withPoints({ ...start, encoding: { longitude: quantitative('lon2'), size } })),
    ).toEqual([
      [
        '/points/encoding',
        expect.any(String),
        `Choose a value for each channel points also sets. Delete points.encoding and set on points: ${SIZE}`,
      ],
      [
        '/points/encoding/longitude',
        'Spec error: points.encoding.longitude is {"field":"lon2","type":"quantitative"}, but points.longitude is {"field":"lon","type":"quantitative"}',
        'Keep one. For the points.longitude value, delete points.encoding.longitude. For the other, delete points.encoding.longitude and set on points: "longitude": {"field":"lon2","type":"quantitative"}',
      ],
    ]);
  });

  it('asks for only a deletion when the nested channel repeats the flat one in another key order', () => {
    expect(
      reported(
        withPoints({ ...start, encoding: { latitude: { type: 'quantitative', field: 'lat' } } }),
      ),
    ).toEqual([['/points/encoding', expect.any(String), 'Delete points.encoding.']]);
  });

  it('reports a nested place that contradicts a flat one beside the paste', () => {
    expect(reported(withLines({ ...start, feature2: nominal('to'), encoding: end }))).toEqual([
      ['/lines/encoding', expect.any(String), `Delete lines.encoding and set on lines: ${END}`],
      [
        '/lines/feature2',
        'Spec error: lines.feature2 cannot be combined with longitude2 or latitude2',
        'Use lines.feature2 alone, or provide both lines.longitude2 and lines.latitude2.',
      ],
    ]);
  });

  it('moves rows nested with the channels without printing them', () => {
    const { data: _data, ...points } = withPoints({}).points as Spec;
    const spec = { ...basemap, points: { ...points, encoding: { data: FLOW_ROWS, ...start } } };
    expect(reported(spec).map(([path, , suggestion]) => [path, suggestion])).toEqual([
      [
        '/points/encoding',
        `Move points.encoding.data to points.data. Delete points.encoding and set on points: ${START}`,
      ],
      ['/points/data', 'Add "data".'],
    ]);
  });

  it('pastes over a null channel and leaves out a place that is not an object', () => {
    const [replaced, ...others] = reported(withPoints({ longitude: null, encoding: start }));
    expect(replaced[2]).toBe(`Delete points.encoding and set on points: ${START}`);
    expect(others.map(([path]) => path)).toEqual(['/points/longitude']);
    const [nested, ...rest] = reported(withPoints({ encoding: { longitude: 'lon', size } }));
    expect(nested[2]).toBe(`Delete points.encoding and set on points: ${SIZE}`);
    expect(rest.map(([path]) => path)).toContain('/points/encoding/longitude');
  });

  it('reports a channel that cannot be printed', () => {
    const toJSON = () => {
      throw new Error('not printable');
    };
    const { errors } = validateSpec(withPoints({ encoding: { ...start, color: { toJSON } } }));
    expect(errors[0].suggestion).toBe(`Delete points.encoding and set on points: ${START}`);
  });

  it('names chart channels that points does not take and the coordinates still missing', () => {
    expect(
      reported(withPoints({ encoding: { x: start.longitude, y: start.latitude, size } })).map(
        ([path, , suggestion]) => [path, suggestion],
      ),
    ).toEqual([
      [
        '/points/encoding',
        `Drop x, y: points has no such channel. Delete points.encoding and set on points: ${SIZE}`,
      ],
      ['/points/longitude', expect.stringContaining('Add points.longitude')],
      ['/points/latitude', expect.stringContaining('Add points.latitude')],
    ]);
  });

  it('reports mistakes inside a nested channel where the author wrote them', () => {
    const { errors } = validateSpec(
      withLines({ encoding: { ...start, ...end, size: quantitative('volum') } }),
    );
    expect(errors.map(({ path, code }) => [path, code])).toEqual([
      ['/lines/encoding', 'INVALID_VALUE'],
      ['/lines/encoding/size/field', 'DATA_FIELD_MISSING'],
    ]);
  });

  it.each([
    [withPoints({ encoding: { longitude: start.longitude } }), '/points/latitude'],
    [withLines({ encoding: { longitude: start.longitude, ...end } }), '/lines/latitude'],
    [withLines({ encoding: { ...start, latitude2: end.latitude2 } }), '/lines/longitude2'],
  ])('still reports the missing half of a nested pair (%#)', (spec, path) => {
    const { errors } = validateSpec(spec);
    expect(errors.map((error) => [error.path, error.code])).toEqual([
      [expect.stringMatching(/^\/(points|lines)\/encoding$/), 'INVALID_VALUE'],
      [path, 'MISSING_FIELD'],
    ]);
  });
});

describe('overlay coordinates in the map encoding', () => {
  const only = (name: string, layer: string) =>
    `Spec error: encoding.${name} belongs on ${layer}. The map's own encoding only describes regions`;

  it('offers a points layer built from coordinates, size and color written like a chart', () => {
    const color = nominal('corridor');
    const spec = chartForm({ ...start, size, color });
    const suggestion = `Delete encoding.longitude, encoding.latitude, encoding.size, encoding.color, put the rows holding these fields in points.data, and add to the map: "points": {"data":[],"longitude":{"field":"lon","type":"quantitative"},"latitude":{"field":"lat","type":"quantitative"},"size":{"field":"volume","type":"quantitative"},"color":{"field":"corridor","type":"nominal"}}`;
    expect(reported(spec)).toEqual([
      ['/encoding/longitude', only('longitude', 'points'), suggestion],
      ['/encoding/latitude', only('latitude', 'points'), suggestion],
      ['/encoding/size', only('size', 'points'), suggestion],
    ]);

    const paste = pasted(spec, '/encoding/latitude', 'add to the map: ') as { points: Spec };
    const fixed = { ...basemap, points: { ...paste.points, data: FLOW_ROWS } };
    expect(layoutOf(fixed).pointMarks).toEqual(
      layoutOf(withPoints({ ...start, size, color })).pointMarks,
    );
  });

  it('offers a lines layer when either end coordinate is present', () => {
    const spec = chartForm({ ...start, ...end });
    expect(reported(spec).map(([path, message]) => [path, message])).toEqual(
      ['longitude', 'latitude', 'longitude2', 'latitude2'].map((name) => [
        `/encoding/${name}`,
        only(name, 'lines'),
      ]),
    );
    expect(pasted(spec, '/encoding/longitude2', 'add to the map: ')).toEqual({
      lines: { data: [], ...start, ...end },
    });
  });

  it('offers a lines layer when a region ends the flow', () => {
    const spec = chartForm({ ...start, feature2: nominal('to') });
    expect(reported(spec).map(([path, message]) => [path, message])).toEqual(
      ['longitude', 'latitude', 'feature2'].map((name) => [
        `/encoding/${name}`,
        only(name, 'lines'),
      ]),
    );
  });

  it('moves the shared channels of a map without region rows', () => {
    const spec = {
      ...withPoints({}),
      data: [],
      encoding: { key: nominal('id'), color: nominal('corridor'), ...start },
    };
    expect(pasted(spec, '/encoding/longitude', 'set on points: ')).toEqual({
      key: nominal('id'),
      color: nominal('corridor'),
      ...start,
    });
  });

  it('leaves labels in place without region rows, because they can name a basemap property', () => {
    const spec = {
      ...withPoints({}),
      data: [],
      encoding: { color: nominal('corridor'), text: nominal('name'), ...start },
    };
    const lead = 'Delete encoding.longitude, encoding.latitude, encoding.color and set on points: ';
    expect(pasted(spec, '/encoding/longitude', lead)).toEqual({
      ...start,
      color: nominal('corridor'),
    });
    expect(validateSpec(spec).errors[0].suggestion).toContain(
      'Move encoding.text too if meant for points.',
    );
  });

  it('leaves encoding.shape to its own error', () => {
    const paths = reported(chartForm({ ...start, shape: nominal('corridor') })).map(([p]) => p);
    expect(paths.sort()).toEqual(['/encoding/latitude', '/encoding/longitude', '/encoding/shape']);
  });

  it('gives a coordinate to the layer without a region of its own', () => {
    const spec = {
      ...withLines({ feature: nominal('from'), ...end }),
      points: { data: FLOW_ROWS, size },
      encoding: start,
    };
    expect(reported(spec).map(([path, message]) => [path, message])).toEqual(
      ['longitude', 'latitude'].map((name) => [`/encoding/${name}`, only(name, 'points')]),
    );
  });

  it('does not call either layer incomplete when a coordinate could belong to both', () => {
    const spec = {
      ...withLines({ feature2: nominal('to') }),
      points: { data: FLOW_ROWS, size },
      encoding: start,
    };
    expect(reported(spec).map(([path]) => path)).toEqual([
      '/encoding/longitude',
      '/encoding/latitude',
    ]);
  });

  it('points at the rows the author wrote when they are not a list', () => {
    const spec = { ...basemap, data: 'rows', encoding: start };
    const paths = reported(spec).map(([path]) => path);
    expect(paths).toContain('/data');
    expect(paths).not.toContain('/points/data');
  });

  it('completes the layer that lacks the coordinate', () => {
    const lines = { data: FLOW_ROWS, ...start, ...end };
    const points = { data: FLOW_ROWS, size };
    const suggestion = `Delete encoding.longitude, encoding.latitude and set on points: ${START}`;
    expect(reported({ ...basemap, encoding: start, points, lines })).toEqual([
      ['/encoding/longitude', only('longitude', 'points'), suggestion],
      ['/encoding/latitude', only('latitude', 'points'), suggestion],
    ]);
  });

  it('leaves region channels in place when the map has a region key', () => {
    const encoding = { key: nominal('from'), color: size, ...start };
    expect(reported(chartForm(encoding)).map(([path, , suggestion]) => [path, suggestion])).toEqual(
      ['longitude', 'latitude'].map((name) => [
        `/encoding/${name}`,
        `Move encoding.key, encoding.color too if meant for points. Delete encoding.longitude, encoding.latitude, put the rows holding these fields in points.data, and add to the map: "points": {"data":[],"longitude":{"field":"lon","type":"quantitative"},"latitude":{"field":"lat","type":"quantitative"}}`,
      ]),
    );
  });

  it('names both layers when either could take the coordinate', () => {
    const spec = {
      ...withLines({ ...start, ...end }),
      points: { data: FLOW_ROWS, ...start },
      encoding: { longitude: quantitative('lon2') },
    };
    expect(reported(spec)).toEqual([
      [
        '/encoding/longitude',
        "Spec error: encoding.longitude could belong to points or lines. The map's own encoding only describes regions",
        'Delete encoding.longitude and set on the layer it places, points or lines: "longitude": {"field":"lon2","type":"quantitative"}',
      ],
    ]);
  });

  it('separates a repeated coordinate from one that contradicts its layer', () => {
    const spec = {
      ...withPoints(start),
      encoding: { longitude: start.longitude, latitude: quantitative('lat2') },
    };
    expect(reported(spec)).toEqual([
      [
        '/encoding/longitude',
        "Spec error: encoding.longitude repeats points.longitude. The map's own encoding only describes regions",
        'Delete encoding.longitude.',
      ],
      [
        '/encoding/latitude',
        'Spec error: encoding.latitude is {"field":"lat2","type":"quantitative"}, but points.latitude is {"field":"lat","type":"quantitative"}',
        'Keep one. For the points.latitude value, delete encoding.latitude. For the other, delete encoding.latitude and set on points: "latitude": {"field":"lat2","type":"quantitative"}',
      ],
    ]);
  });

  it('points a missing flow end at lines and bad rows at the data the author wrote', () => {
    const { errors } = validateSpec(chartForm({ ...start, longitude2: quantitative('lonn2') }));
    expect(errors.map(({ path, code }) => [path, code])).toEqual([
      ['/encoding/longitude', 'INVALID_VALUE'],
      ['/encoding/latitude', 'INVALID_VALUE'],
      ['/encoding/longitude2', 'INVALID_VALUE'],
      ['/lines/latitude2', 'MISSING_FIELD'],
      ['/encoding/longitude2/field', 'DATA_FIELD_MISSING'],
    ]);
  });
});

it('throws the same errors from compileGeoMap as validateSpec returns', () => {
  const spec = withPoints({ encoding: start });
  expect(() => layoutOf(spec)).toThrow(
    /^Invalid spec:\n\/points\/encoding: Spec error: points has no "encoding" object\. [^\n]*$/,
  );
});

it('keeps the ordinary report for an encoding that is not an object', () => {
  const { errors } = validateSpec({
    ...basemap,
    geo: { features: REGIONS },
    points: { data: [], ...start, encoding: 'lon' },
  });
  expect(errors.map(({ path, message }) => [path, message])).toEqual([
    ['/points/encoding', 'Unknown field "encoding" at /points'],
  ]);
});

it('corrects the chart form in docs/maps.md into a map with labeled points', () => {
  const guide = readFileSync(new URL('../../../../../docs/maps.md', import.meta.url), 'utf8');
  const section = guide.slice(
    guide.indexOf('### Moving from a chart encoding'),
    guide.indexOf('### Why the layers stay flat'),
  );
  const cities = [{ id: 'a', city: 'Aville', population: 9, lon: 7, lat: 2 }];
  const [invalid, corrected] = [...section.matchAll(/```ts\n([\s\S]*?)```/g)].map(([, code]) =>
    new Function('usStates', 'cities', `return (${code})`)(REGIONS, cities),
  );
  const [error, ...others] = validateSpec(invalid).errors;
  expect([error.path, others]).toEqual(['/points/encoding', []]);
  const { data: _data, ...channels } = corrected.points;
  expect(pasted(invalid, '/points/encoding', 'set on points: ')).toEqual(channels);
  const geo = { features: REGIONS, projection: 'mercator' };
  expect(layoutOf({ ...corrected, geo }).pointMarks?.map(({ key }) => key)).toEqual(['a']);
});
