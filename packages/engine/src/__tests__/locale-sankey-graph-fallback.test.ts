import { expect, it } from 'vitest';
import { compileGeoMap, compileSankey, prepareRace } from '../compile';
import { buildEdgeTooltip, compileGraph } from '../graphs/compile-graph';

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

it('keeps raw map and sankey table precision with localized decimal symbols', () => {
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
      data: [{ id: 'a', value: 1234.56789 }],
      encoding: {
        key: { field: 'id', type: 'nominal' },
        color: { field: 'value', type: 'quantitative', format: ',.1f' },
      },
    },
    { width: 680, height: 400 },
  );
  expect(geo.a11y.dataTableFallback).toEqual([['a', '1234,56789']]);
  const sankey = compileSankey(
    {
      type: 'sankey',
      locale: 'de-DE',
      data: [{ from: 'A', to: 'B', value: 1234.56789 }],
      encoding: {
        source: { field: 'from', type: 'nominal' },
        target: { field: 'to', type: 'nominal' },
        value: { field: 'value', type: 'quantitative', format: ',.1f' },
      },
    },
    { width: 680, height: 400 },
  );
  expect(sankey.a11y.dataTableFallback).toEqual([['A', 'B', '1234,56789']]);
});

it.each([
  'xx-XX',
  '',
])('warns exactly once for unsupported locale %s in each compilation kind', async (locale) => {
  const { compileTileMap } = await import('../compile');
  const message = `locale "${locale}" is not supported; using en-US. Supported: en-US, en-GB, de-DE, fr-FR, es-ES, pt-BR, pt-PT, it-IT, nl-NL`;
  const warnings: string[][] = [[], [], [], [], []];
  const options = (index: number) => ({
    width: 680,
    height: 400,
    onWarn: (warning: string) => warnings[index].push(warning),
  });
  compileGeoMap(
    {
      type: 'map',
      locale,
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
    },
    options(0),
  );
  prepareRace(
    {
      type: 'race',
      mark: 'bar',
      locale,
      data: [
        { date: '2024-03-01', name: 'A', value: 1 },
        { date: '2024-04-01', name: 'A', value: 2 },
      ],
      encoding: {
        time: { field: 'date', type: 'temporal' },
        key: { field: 'name' },
        value: { field: 'value' },
      },
      race: { top: 1 },
    },
    { onWarn: (warning) => warnings[1].push(warning.message) },
  );
  compileSankey(
    {
      type: 'sankey',
      locale,
      data: [{ from: 'A', to: 'B', value: 1 }],
      encoding: {
        source: { field: 'from', type: 'nominal' },
        target: { field: 'to', type: 'nominal' },
        value: { field: 'value', type: 'quantitative' },
      },
    },
    options(2),
  );
  compileGraph(
    {
      type: 'graph',
      locale,
      nodes: [{ id: 'a' }, { id: 'b' }],
      edges: [{ source: 'a', target: 'b' }],
    },
    options(3),
  );
  compileTileMap(
    {
      type: 'tilemap',
      locale,
      data: [{ code: 'CA', value: 1 }],
      encoding: {
        state: { field: 'code', type: 'nominal' },
        value: { field: 'value', type: 'quantitative' },
      },
    },
    options(4),
  );
  expect(warnings).toEqual([[message], [message], [message], [message], [message]]);
});
