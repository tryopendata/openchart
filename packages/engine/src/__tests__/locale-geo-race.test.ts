import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { expect, it } from 'vitest';
import { compileGeoMap, compileSankey, prepareRace, raceFrameAt } from '../compile';
import { buildGeoReaderIndex } from '../geo/reader-index';
import { buildEdgeTooltip, compileGraph } from '../graphs/compile-graph';
import { compileGeoMapPlayback } from '../playback/map-playback';
import { raceA11y } from '../race/a11y';

it('formats sankey node values with the resolved locale', () => {
  const layout = compileSankey(
    {
      type: 'sankey',
      locale: 'de-DE',
      data: [{ from: 'A', to: 'B', amount: 1234.5 }],
      encoding: {
        source: { field: 'from', type: 'nominal' },
        target: { field: 'to', type: 'nominal' },
        value: { field: 'amount', type: 'quantitative', format: ',.1f' },
      },
    },
    { width: 900, height: 500 },
  );
  expect(layout.nodes.map((node) => node.valueLabel?.text)).toEqual(['1.234,5', '1.234,5']);
});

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

it('formats every race period and value with its locale', () => {
  const model = prepareRace(
    {
      type: 'race',
      mark: 'bar',
      locale: 'de-DE',
      data: [
        { date: '2024-03-01', name: 'A', value: 1234.5 },
        { date: '2024-04-01', name: 'A', value: 2345.6 },
      ],
      encoding: {
        time: { field: 'date', type: 'temporal', format: '%B' },
        key: { field: 'name' },
        value: { field: 'value', format: ',.1f' },
      },
    },
    {},
  );
  expect(model.periodLabels).toEqual(['März', 'April']);
  expect(Array.from(model.matrix.values[0], model.formatValue)).toEqual(['1.234,5', '2.345,6']);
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

it('formats both graph node and edge tooltip values', () => {
  const graph = compileGraph(
    {
      type: 'graph',
      locale: 'de-DE',
      nodes: [
        { id: 'a', amount: 1234.5 },
        { id: 'b', amount: 1234.5 },
      ],
      edges: [{ source: 'a', target: 'b', amount: 1234.5 }],
    },
    { width: 680, height: 400 },
  );
  expect([...graph.tooltipDescriptors.values()].map((tip) => tip.fields)).toEqual([
    [{ label: 'amount', value: '1,2k' }],
    [{ label: 'amount', value: '1,2k' }],
  ]);
  expect(buildEdgeTooltip(graph.edges[0], graph.theme.locale)).toEqual({
    title: 'a → b',
    fields: [{ label: 'amount', value: '1,2k' }],
  });
});

it('formats all race frames and preserves English alt text', () => {
  const spec = {
    type: 'race',
    mark: 'bar',
    data: [
      { date: '2024-03-01', name: 'A', value: 1234.5 },
      { date: '2024-04-01', name: 'A', value: 2345.6 },
    ],
    encoding: {
      time: { field: 'date', type: 'temporal', format: '%B' },
      key: { field: 'name' },
      value: { field: 'value', format: ',.1f' },
    },
    race: { top: 1 },
  };
  const model = prepareRace({ ...spec, locale: 'de-DE' }, {});
  expect(raceA11y(model).altText).toBe('March to April. A leads in March. A leads in April.');
  expect(raceA11y(model).dataTableFallback).toEqual([
    ['Period', 'Rank 1'],
    ['März', 'A (1.234,5)'],
    ['April', 'A (2.345,6)'],
  ]);
  expect(
    [0, 1].map((t) => {
      const frame = raceFrameAt(model, t);
      return [frame.period.label, ...frame.items.map((item) => item.valueLabel)];
    }),
  ).toEqual([
    ['März', '1.234,5'],
    ['April', '2.345,6'],
  ]);
});

it('falls back to English for unsupported and empty locales across maps, races and sankeys', () => {
  const options = { width: 680, height: 400, onWarn: () => {} };
  const map = {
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
    data: [{ id: 'a', value: 1234.5 }],
    encoding: {
      key: { field: 'id', type: 'nominal' },
      color: {
        field: 'value',
        type: 'quantitative',
        format: ',.1f',
        scale: { type: 'threshold', domain: [1234.5] },
      },
    },
  };
  const race = {
    type: 'race',
    mark: 'bar',
    data: [
      { date: '2024-03-01', name: 'A', value: 1234.5 },
      { date: '2024-04-01', name: 'A', value: 2345.6 },
    ],
    encoding: {
      time: { field: 'date', type: 'temporal', format: '%B' },
      key: { field: 'name' },
      value: { field: 'value', format: ',.1f' },
    },
    race: { top: 1 },
  };
  const sankey = {
    type: 'sankey',
    data: [{ from: 'A', to: 'B', amount: 1234.5 }],
    encoding: {
      source: { field: 'from', type: 'nominal' },
      target: { field: 'to', type: 'nominal' },
      value: { field: 'amount', type: 'quantitative', format: ',.1f' },
    },
  };
  for (const locale of [undefined, 'en-US', 'xx-XX', '']) {
    expect(
      compileGeoMap({ ...map, locale }, options).continuousLegend?.ticks.map((tick) => tick.label),
    ).toEqual(['1,234.5']);
    const model = prepareRace({ ...race, locale }, { onWarn: () => {} });
    expect([model.periodLabels, Array.from(model.matrix.values[0], model.formatValue)]).toEqual([
      ['March', 'April'],
      ['1,234.5', '2,345.6'],
    ]);
    expect(
      compileSankey({ ...sankey, locale }, options).nodes.map((node) => node.valueLabel?.text),
    ).toEqual(['1,234.5', '1,234.5']);
  }
  const malformedTheme = JSON.parse('{"locale":42}');
  expect(
    compileGeoMap(map, { ...options, theme: malformedTheme }).continuousLegend?.ticks.map(
      (tick) => tick.label,
    ),
  ).toEqual(['1,234.5']);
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

it.each([
  null,
  NaN,
  undefined,
])('keeps absent race entries blank in the localized accessibility table: %s', (missing) => {
  const model = prepareRace(
    {
      type: 'race',
      mark: 'bar',
      locale: 'de-DE',
      data: [
        { date: '2024-03-01', name: 'A', value: 1234.5 },
        { date: '2024-03-01', name: 'B', value: 1000 },
        { date: '2024-04-01', name: 'A', value: missing },
        { date: '2024-04-01', name: 'B', value: 2345.6 },
      ],
      encoding: {
        time: { field: 'date', type: 'temporal', format: '%B' },
        key: { field: 'name' },
        value: { field: 'value', format: ',.1f' },
      },
      race: { top: 2, gaps: 'drop' },
    },
    {},
  );
  expect(raceA11y(model).dataTableFallback).toEqual([
    ['Period', 'Rank 1', 'Rank 2'],
    ['März', 'A (1.234,5)', 'B (1.000,0)'],
    ['April', 'B (2.345,6)', ''],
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
        longitude: { field: 'x' },
        latitude: { field: 'y' },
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
  expect(layout.a11y.dataTableFallback).toEqual([['a', '1.234,5']]);
  expect(
    buildGeoReaderIndex(spec, layout).records.map((record) => [record.valueLabel, record.fields]),
  ).toEqual([['1.234,5', [{ label: 'value', value: '1.234,5' }]]]);
});
