import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { expect, it } from 'vitest';
import { compileGeoMap } from '../compile';
import { buildGeoReaderIndex } from '../geo/reader-index';
import { compileGeoMapPlayback } from '../playback/map-playback';

it('formats geographic legend ticks', () => {
  const color = {
    field: 'value',
    type: 'quantitative',
    format: ',.1f',
    scale: { type: 'threshold', domain: [1234.5] },
  };
  const geo = compileGeoMap(
    {
      type: 'map',
      locale: 'de-DE',
      geo: {
        projection: 'identity',
        features: {
          type: 'Topology',
          objects: {
            regions: {
              type: 'GeometryCollection',
              geometries: [{ type: 'Polygon', id: 'a', arcs: [[0]] }],
            },
          },
          arcs: [
            [
              [0, 0],
              [10, 0],
              [0, 10],
              [-10, 0],
              [0, -10],
            ],
          ],
        },
      },
      data: [{ id: 'a', value: 1234.5 }],
      encoding: { key: { field: 'id', type: 'nominal' }, color },
    },
    { width: 680, height: 400 },
  );
  expect(geo.continuousLegend?.ticks.map((tick) => tick.label)).toEqual(['1.234,5']);
});

it('formats each geographic playback frame and tooltip', () => {
  const spec = {
    type: 'map',
    locale: 'de-DE',
    geo: {
      projection: 'identity',
      features: {
        type: 'Topology',
        objects: {
          regions: {
            type: 'GeometryCollection',
            geometries: [{ type: 'Polygon', id: 'a', properties: { name: 'A' }, arcs: [[0]] }],
          },
        },
        arcs: [
          [
            [0, 0],
            [10, 0],
            [0, 10],
            [-10, 0],
            [0, -10],
          ],
        ],
      },
    },
    data: [
      { id: 'a', date: '2024-03-01', value: 1234.5 },
      { id: 'a', date: '2024-04-01', value: 2345.6 },
    ],
    encoding: {
      key: { field: 'id', type: 'nominal' },
      time: { field: 'date', type: 'temporal', format: '%B' },
      color: { field: 'value', type: 'quantitative', format: ',.1f' },
    },
  };
  const playback = compileGeoMapPlayback(spec, { width: 680, height: 400 });
  expect(playback.periodLabels).toEqual(['März', 'April']);
  expect([0, 1].map((t) => playback.tooltipAt('a', t))).toEqual([
    { title: 'A, März', fields: [{ label: 'value', value: '1.234,5', role: 'value' }] },
    { title: 'A, April', fields: [{ label: 'value', value: '2.345,6', role: 'value' }] },
  ]);
});

it.each([
  null,
  NaN,
  undefined,
])('keeps missing geographic values as No data under de-DE: %s', (missing) => {
  const layout = compileGeoMap(
    {
      type: 'map',
      locale: 'de-DE',
      geo: {
        projection: 'identity',
        features: {
          type: 'Topology',
          objects: {
            regions: {
              type: 'GeometryCollection',
              geometries: [{ type: 'Polygon', id: 'a', arcs: [[0]] }],
            },
          },
          arcs: [
            [
              [0, 0],
              [10, 0],
              [0, 10],
              [-10, 0],
              [0, -10],
            ],
          ],
        },
      },
      data: [{ id: 'a', value: missing }],
      encoding: {
        key: { field: 'id', type: 'nominal' },
        color: { field: 'value', type: 'quantitative', format: ',.1f' },
      },
    },
    { width: 680, height: 400 },
  );
  expect(
    [...layout.tooltipDescriptors.values()].map((tip) =>
      tip.fields.map(({ label, value }) => [label, value]),
    ),
  ).toEqual([
    [
      ['Region', 'a'],
      ['value', 'No data'],
    ],
  ]);
  expect(layout.a11y.dataTableFallback).toEqual([
    ['a', missing === null || missing === undefined ? '' : 'NaN'],
  ]);
});

it('formats point tooltip fields at every map playback period', () => {
  const playback = compileGeoMapPlayback(
    {
      type: 'map',
      locale: 'de-DE',
      geo: {
        projection: 'identity',
        features: {
          type: 'Topology',
          objects: {
            regions: {
              type: 'GeometryCollection',
              geometries: [{ type: 'Polygon', id: 'a', arcs: [[0]] }],
            },
          },
          arcs: [
            [
              [0, 0],
              [10, 0],
              [0, 10],
              [-10, 0],
              [0, -10],
            ],
          ],
        },
      },
      data: [{ id: 'a', value: 1 }],
      encoding: {
        key: { field: 'id', type: 'nominal' },
        color: { field: 'value', type: 'quantitative' },
      },
      points: {
        data: [
          { name: 'P', x: 5, y: 5, date: '2024-03-01', size: 1234.5 },
          { name: 'P', x: 5, y: 5, date: '2024-04-01', size: 2345.6 },
        ],
        key: { field: 'name', type: 'nominal' },
        longitude: { field: 'x', type: 'quantitative' },
        latitude: { field: 'y', type: 'quantitative' },
        time: { field: 'date', type: 'temporal', format: '%B' },
        size: { field: 'size', type: 'quantitative', format: ',.1f' },
      },
    },
    { width: 680, height: 400 },
  );
  expect([0, 1].map((t) => playback.tooltipAt('point:P', t))).toEqual([
    {
      title: 'P, März',
      fields: [
        { label: 'name', value: 'P', role: 'series', source: { field: 'name', channel: 'key' } },
        {
          label: 'size',
          value: '1.234,5',
          role: 'value',
          source: { field: 'size', channel: 'size' },
        },
      ],
    },
    {
      title: 'P, April',
      fields: [
        { label: 'name', value: 'P', role: 'series', source: { field: 'name', channel: 'key' } },
        {
          label: 'size',
          value: '2.345,6',
          role: 'value',
          source: { field: 'size', channel: 'size' },
        },
      ],
    },
  ]);
});

it('formats geographic labels, reader fields and accessible rows', () => {
  const spec = {
    type: 'map',
    locale: 'de-DE',
    geo: {
      projection: 'identity',
      features: {
        type: 'Topology',
        objects: {
          regions: {
            type: 'GeometryCollection',
            geometries: [{ type: 'Polygon', id: 'a', arcs: [[0]] }],
          },
        },
        arcs: [
          [
            [0, 0],
            [10, 0],
            [0, 10],
            [-10, 0],
            [0, -10],
          ],
        ],
      },
    },
    data: [{ id: 'a', value: 1234.5, date: '2024-03-01' }],
    encoding: {
      key: { field: 'id', type: 'nominal' },
      color: { field: 'value', type: 'quantitative', format: ',.1f' },
      text: { field: 'date', type: 'temporal', format: '%B' },
      tooltip: [{ field: 'value', type: 'quantitative', format: ',.1f' }],
    },
  } satisfies GeoMapSpec;
  const layout = compileGeoMap(spec, { width: 680, height: 400 });
  expect(layout.labels?.candidates.map((candidate) => candidate.text)).toEqual(['März']);
  expect(layout.a11y.dataTableFallback).toEqual([['a', '1234,5']]);
  expect(
    buildGeoReaderIndex(spec, layout).records.map((record) => [record.valueLabel, record.fields]),
  ).toEqual([['1.234,5', [{ label: 'value', value: '1.234,5' }]]]);
});

it("uses each tooltip channel's own format for regions and points in every locale", () => {
  const base = {
    type: 'map',
    geo: {
      projection: 'identity',
      features: {
        type: 'Topology',
        objects: {
          regions: {
            type: 'GeometryCollection',
            geometries: [{ type: 'Polygon', id: 'a', arcs: [[0]] }],
          },
        },
        arcs: [
          [
            [0, 0],
            [10, 0],
            [0, 10],
            [-10, 0],
            [0, -10],
          ],
        ],
      },
    },
    data: [{ id: 'a', value: 1234.5678, rate: 0.4567 }],
    encoding: {
      key: { field: 'id', type: 'nominal' },
      color: { field: 'value', type: 'quantitative', format: ',.0f' },
      tooltip: [{ field: 'rate', type: 'quantitative', format: '.1%' }],
    },
    points: {
      data: [{ name: 'P', x: 5, y: 5, pop: 1234.5678, rate: 0.4567 }],
      key: { field: 'name', type: 'nominal' },
      longitude: { field: 'x', type: 'quantitative' },
      latitude: { field: 'y', type: 'quantitative' },
      color: { field: 'pop', type: 'quantitative' },
      tooltip: [{ field: 'rate', type: 'quantitative', format: '.1%' }],
    },
  };
  const read = (locale?: string) => {
    const layout = compileGeoMap({ ...base, locale }, { width: 680, height: 400 });
    return {
      tips: [...layout.tooltipDescriptors.entries()],
      rows: layout.a11y.dataTableFallback,
    };
  };
  const tips = (value: string) => [
    [
      'a',
      {
        fields: [
          { label: 'Region', value: 'a', role: 'series', source: { field: 'id', channel: 'geo' } },
          {
            label: 'rate',
            role: 'value',
            source: { field: 'rate', channel: 'tooltip' },
            value,
          },
        ],
      },
    ],
    [
      'point:P',
      {
        fields: [
          { label: 'rate', role: 'value', source: { field: 'rate', channel: 'tooltip' }, value },
        ],
      },
    ],
  ];
  const english = {
    tips: tips('45.7%'),
    rows: [
      ['a', '1234.5678'],
      ['P', '1234.5678'],
    ],
  };
  expect(read()).toEqual(english);
  expect(read('en-US')).toEqual(english);
  expect(read('de-DE')).toEqual({
    tips: tips('45,7 %'),
    rows: [
      ['a', '1234,5678'],
      ['P', '1234,5678'],
    ],
  });
});

it('uses locale for every tile playback value and automatic empty-format period', async () => {
  const { compileTileMapPlayback } = await import('../playback/map-playback');
  const playback = compileTileMapPlayback(
    {
      type: 'tilemap',
      locale: 'de-DE',
      data: [
        { code: 'CA', date: '2024-03-01', value: 1234.5 },
        { code: 'CA', date: '2024-04-01', value: 2345.6 },
      ],
      encoding: {
        state: { field: 'code', type: 'nominal' },
        value: { field: 'value', type: 'quantitative', format: ',.1f' },
        time: { field: 'date', type: 'temporal', format: '' },
      },
    },
    { width: 680, height: 400 },
  );
  expect(playback.periodLabels).toEqual(['März 2024', 'Apr. 2024']);
  expect(playback.base.a11y.altText).toBe(
    'Tile map of US states showing values from 1,234.5 to 2,345.6',
  );
  expect(
    [0, 1].map((t) =>
      playback.tooltipAt('CA', t)?.fields.map(({ label, value }) => [label, value]),
    ),
  ).toEqual([[['value', '1.234,5']], [['value', '2.345,6']]]);
});

it('retains raw reader-field precision for both English and German locales', () => {
  const spec = {
    type: 'map',
    geo: {
      projection: 'identity',
      features: {
        type: 'Topology',
        objects: {
          regions: {
            type: 'GeometryCollection',
            geometries: [{ type: 'Polygon', id: 'a', arcs: [[0]] }],
          },
        },
        arcs: [
          [
            [0, 0],
            [10, 0],
            [0, 10],
            [-10, 0],
            [0, -10],
          ],
        ],
      },
    },
    data: [{ id: 'a', value: 1234.56789 }],
    encoding: {
      key: { field: 'id', type: 'nominal' },
      color: { field: 'value', type: 'quantitative' },
      tooltip: [{ field: 'value', type: 'quantitative' }],
    },
  } satisfies GeoMapSpec;
  const fields = (locale?: string) => {
    const layout = compileGeoMap({ ...spec, locale }, { width: 680, height: 400 });
    return buildGeoReaderIndex({ ...spec, locale }, layout).records.map((record) => record.fields);
  };
  expect(fields()).toEqual([[{ label: 'value', value: '1234.56789' }]]);
  expect(fields('en-US')).toEqual([[{ label: 'value', value: '1234.56789' }]]);
  expect(fields('de-DE')).toEqual([[{ label: 'value', value: '1234,56789' }]]);
});

it('uses automatic labels for empty temporal formats on geo map playback', () => {
  const playback = compileGeoMapPlayback(
    {
      type: 'map',
      locale: 'de-DE',
      geo: {
        projection: 'identity',
        features: {
          type: 'Topology',
          objects: {
            regions: {
              type: 'GeometryCollection',
              geometries: [{ type: 'Polygon', id: 'a', arcs: [[0]] }],
            },
          },
          arcs: [
            [
              [0, 0],
              [10, 0],
              [0, 10],
              [-10, 0],
              [0, -10],
            ],
          ],
        },
      },
      data: [
        { id: 'a', date: '2024-03-01', value: 1 },
        { id: 'a', date: '2024-04-01', value: 2 },
      ],
      encoding: {
        key: { field: 'id', type: 'nominal' },
        color: { field: 'value', type: 'quantitative' },
        time: { field: 'date', type: 'temporal', format: '' },
      },
      playback: { period: { format: '' } },
    },
    { width: 680, height: 400 },
  );
  expect(playback.periodLabels).toEqual(['März 2024', 'Apr. 2024']);
  expect([0, 1].map((t) => playback.tooltipAt('a', t)?.title)).toEqual([
    'a, März 2024',
    'a, Apr. 2024',
  ]);
});

it('preserves numeric strings in map table rows while localizing their decimal symbol', () => {
  const spec = {
    type: 'map',
    geo: {
      projection: 'identity',
      features: {
        type: 'Topology',
        objects: {
          regions: {
            type: 'GeometryCollection',
            geometries: [{ type: 'Polygon', id: 'a', arcs: [[0]] }],
          },
        },
        arcs: [
          [
            [0, 0],
            [10, 0],
            [0, 10],
            [-10, 0],
            [0, -10],
          ],
        ],
      },
    },
    data: [{ id: 'a', value: '001234.567890' }],
    encoding: {
      key: { field: 'id', type: 'nominal' },
      color: { field: 'value', type: 'quantitative' },
    },
  };
  expect(compileGeoMap(spec, { width: 680, height: 400 }).a11y.dataTableFallback).toEqual([
    ['a', '001234.567890'],
  ]);
  expect(
    compileGeoMap({ ...spec, locale: 'de-DE' }, { width: 680, height: 400 }).a11y.dataTableFallback,
  ).toEqual([['a', '001234,567890']]);
});
