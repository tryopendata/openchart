import { describe, expect, it } from 'vitest';
import {
  compileBarList,
  compileGeoMap,
  compileGraph,
  compileSankey,
  compileTable,
  compileTileMap,
  type NormalizedBarListSpec,
  type NormalizedGeoMapSpec,
  type NormalizedSankeySpec,
  type NormalizedTileMapSpec,
  prepareRace,
} from '../../index';
import { compile, type NormalizedGraphSpec, type NormalizedTableSpec } from '../index';

const options = { width: 600, height: 400 };
const sankey = {
  type: 'sankey',
  data: [
    { from: 'A', to: 'C', amount: 10 },
    { from: 'B', to: 'C', amount: 20 },
  ],
  encoding: {
    source: { field: 'from', type: 'nominal' },
    target: { field: 'to', type: 'nominal' },
    value: { field: 'amount', type: 'quantitative' },
  },
};
const table = {
  type: 'table',
  data: [{ name: 'Alice', age: 30, score: 88.5 }],
  columns: [{ key: 'name' }, { key: 'age' }, { key: 'score' }],
};
const graph = {
  type: 'graph',
  nodes: [
    { id: 'a', group: 'X', value: 10, name: 'Alice' },
    { id: 'b', group: 'X', value: 20, name: 'Bob' },
  ],
  edges: [{ source: 'a', target: 'b', weight: 1 }],
  seedNode: 'c',
  annotations: [
    { id: 'alice', type: 'text', x: 0, y: 0, text: 'Alice' },
    { type: 'text', x: 1, y: 1, text: 'Bob' },
  ],
};
const tilemap = { type: 'tilemap', data: { CA: 5.4, TX: 4.1, NY: 4.5, FL: 3.3, IL: 4.6 } };
const map = {
  type: 'map',
  geo: {
    features: {
      type: 'Topology',
      objects: {
        states: {
          type: 'GeometryCollection',
          geometries: [
            { type: 'Polygon', id: '06', properties: { name: 'California' }, arcs: [[0]] },
          ],
        },
      },
      arcs: [
        [
          [-122, 37],
          [4, -3],
          [-3, 2],
          [-1, 1],
        ],
      ],
    },
    projection: 'mercator',
  },
  data: [{ fips: '06', value: 10 }],
  encoding: {
    key: { field: 'fips', type: 'nominal' },
    color: { field: 'value', type: 'quantitative' },
  },
};
const barlist = {
  type: 'barlist',
  data: [
    { label: 'Alpha', count: 100 },
    { label: 'Beta', count: 75 },
  ],
  encoding: {
    label: { field: 'label', type: 'nominal' },
    value: { field: 'count', type: 'quantitative' },
  },
};
const race = {
  type: 'race',
  data: [
    { year: 2023, country: 'France', gdp: 3052 },
    { year: 2024, country: 'France', gdp: 3160 },
  ],
  encoding: {
    time: { field: 'year', type: 'temporal' },
    key: { field: 'country' },
    value: { field: 'gdp' },
  },
  mark: 'bar',
  race: { top: 1, controls: false },
};

function genericError(spec: unknown): Error {
  try {
    compile(spec);
  } catch (error) {
    if (error instanceof Error) return error;
    throw error;
  }
  throw new Error('Expected the generic compiler to reject the fixture');
}

/** What a typed entry point produced for an accepted spec, and what it reported to onWarn. */
interface Accepted {
  output: unknown;
  warnings: string[];
}

function collectWarnings(compileWith: (onWarn: (message: string) => void) => unknown): Accepted {
  const warnings: string[] = [];
  const output = compileWith((message) => warnings.push(message));
  return { output, warnings };
}

type Normalized = ReturnType<typeof compile>['spec'];

const cases: {
  name: string;
  run: (spec: unknown) => unknown;
  /** A spec the kind's normalizer rewrites or warns about. */
  accepted: { type: string };
  /** Run the typed entry point, reading the normalized values its output shows. */
  accept: (spec: unknown) => Accepted;
  /** The same values, read from the generic compiler's normalized spec. */
  normalized: (spec: Normalized) => unknown;
  wrongType: string;
  invalid: Record<string, unknown>;
}[] = [
  {
    name: 'compileSankey',
    run: (spec) => compileSankey(spec, options),
    accepted: sankey,
    accept: (spec) =>
      collectWarnings((onWarn) => {
        const layout = compileSankey(spec, { ...options, onWarn });
        return [...new Set(layout.nodes.map((node) => node.width))];
      }),
    normalized: (spec) => [(spec as NormalizedSankeySpec).nodeWidth],
    wrongType:
      'compileSankey received a non-sankey spec. Use compileChart, compileTable, or compileGraph instead.',
    invalid: {
      'empty data': { ...sankey, data: [] },
      'missing source': {
        ...sankey,
        encoding: { target: sankey.encoding.target, value: sankey.encoding.value },
      },
      'missing value with invalid chrome and animation': {
        ...sankey,
        encoding: { source: sankey.encoding.source, target: sankey.encoding.target },
        chrome: { title: 7 },
        animation: { enter: { duration: -1 } },
      },
    },
  },
  {
    name: 'compileTable',
    run: (spec) => compileTable(spec, options),
    accepted: { ...table, totalRow: true },
    accept: (spec) =>
      collectWarnings((onWarn) => {
        const layout = compileTable(spec, { ...options, onWarn });
        const { density, striped, stickyFirstColumn, totalRow } = layout;
        return { density, striped, stickyFirstColumn, totalRow: totalRow?.label };
      }),
    normalized: (spec) => {
      const { density, striped, stickyFirstColumn, totalRow } = spec as NormalizedTableSpec;
      return { density, striped, stickyFirstColumn, totalRow: totalRow?.label };
    },
    wrongType: 'compileTable received a non-table spec. Use compileChart instead.',
    invalid: {
      'empty data': { ...table, data: [] },
      'unknown column': { ...table, columns: [{ key: 'missing' }] },
      'removed density option': { ...table, compact: true, density: 'condensed' },
    },
  },
  {
    name: 'compileGraph',
    run: (spec) => compileGraph(spec, options),
    accepted: graph,
    accept: (spec) =>
      collectWarnings((onWarn) => compileGraph(spec, { ...options, onWarn }).seedNodeIds),
    normalized: (spec) => {
      const { seedNode } = spec as NormalizedGraphSpec;
      return seedNode ? [seedNode.id] : [];
    },
    wrongType: 'compileGraph received a non-graph spec. Use compileChart or compileTable instead.',
    invalid: {
      'empty nodes': { ...graph, nodes: [] },
      'unknown edge endpoint': { ...graph, edges: [{ source: 'a', target: 'missing' }] },
      'invalid graph animation and inapplicable mark option': {
        ...graph,
        animation: { enter: { stagger: 'yes' } },
        mark: { type: 'bar', innerRadius: 5 },
      },
    },
  },
  {
    name: 'compileTileMap',
    run: (spec) => compileTileMap(spec, options),
    accepted: { type: 'tilemap', data: { CA: 5.4, TX: 'high' } },
    accept: (spec) =>
      collectWarnings((onWarn) =>
        compileTileMap(spec, { ...options, onWarn })
          .tiles.filter((tile) => tile.hasData)
          .map((tile) => tile.stateCode)
          .sort(),
      ),
    normalized: (spec) =>
      (spec as NormalizedTileMapSpec).data.map((row) => String(row.state)).sort(),
    wrongType:
      'compileTileMap received a non-tilemap spec. Use compileChart, compileTable, compileGraph, or compileSankey instead.',
    invalid: {
      'empty record map': { ...tilemap, data: {} },
      'tabular data without encoding': { ...tilemap, data: [{ state: 'CA', value: 5.4 }] },
      'empty tabular data': { ...tilemap, data: [] },
    },
  },
  {
    name: 'compileGeoMap',
    run: (spec) => compileGeoMap(spec, options),
    accepted: { ...map, chrome: { title: 'Unemployment', source: 'BLS' } },
    accept: (spec) =>
      collectWarnings((onWarn) => {
        const { chrome } = compileGeoMap(spec, { ...options, onWarn });
        return [chrome.title?.text, chrome.source?.text];
      }),
    normalized: (spec) => {
      const { chrome } = spec as NormalizedGeoMapSpec;
      return [chrome.title?.text, chrome.source?.text];
    },
    wrongType:
      'compileGeoMap received a non-map spec. Use compileChart, compileTileMap, compileSankey, or compileBarList instead.',
    invalid: {
      'missing features': { ...map, geo: { features: null } },
      'missing key encoding': { ...map, encoding: { color: map.encoding.color } },
      'missing color encoding': { ...map, encoding: { key: map.encoding.key } },
    },
  },
  {
    name: 'compileBarList',
    run: (spec) => compileBarList(spec, options),
    accepted: barlist,
    accept: (spec) =>
      collectWarnings((onWarn) => {
        const layout = compileBarList(spec, { ...options, onWarn });
        return [...new Set(layout.rows.map((row) => row.bar?.height))];
      }),
    normalized: (spec) => [(spec as NormalizedBarListSpec).barHeight],
    wrongType:
      'compileBarList received a non-barlist spec. Use compileChart, compileTable, compileGraph, compileSankey, or compileTileMap instead.',
    invalid: {
      'empty data': { ...barlist, data: [] },
      'missing value encoding': { ...barlist, encoding: { label: barlist.encoding.label } },
      'unknown value field': {
        ...barlist,
        encoding: { ...barlist.encoding, value: { ...barlist.encoding.value, field: 'missing' } },
      },
    },
  },
  {
    name: 'prepareRace',
    run: (spec) => prepareRace(spec, {}),
    accepted: race,
    accept: (spec) =>
      collectWarnings(
        (onWarn) => prepareRace(spec, { onWarn: (warning) => onWarn(warning.message) }).spec,
      ),
    normalized: (spec) => spec,
    wrongType:
      'prepareRace received a non-race spec. Set type to "race" or use the matching compiler.',
    invalid: {
      'null color channel': { ...race, encoding: { ...race.encoding, color: null } },
      'null data row': { ...race, data: [null, ...race.data] },
      'unsupported time type': {
        ...race,
        encoding: { ...race.encoding, time: { ...race.encoding.time, type: 'nominal' } },
      },
    },
  },
];

describe.each(cases)('$name', ({ run, accepted, accept, normalized, wrongType, invalid }) => {
  it('accepts the spec with the normalization and warnings of the generic compiler', () => {
    const generic = compile(accepted);
    expect(accept(accepted)).toEqual({
      output: normalized(generic.spec),
      warnings: generic.warnings,
    });
  });

  it.each(Object.entries(invalid))('matches the generic compiler for %s', (_name, spec) => {
    expect(() => run(spec)).toThrow(genericError(spec));
  });

  it.each([
    [{}, 'MISSING_FIELD'],
    [{ type: 7 }, 'INVALID_TYPE'],
    [{ type: 'typo' }, 'INVALID_VALUE'],
  ] as const)('reports a structured discriminator error for %j', (spec, code) => {
    expect(() => run(spec)).toThrow(
      expect.objectContaining({
        code: 'INVALID_SPEC',
        message: wrongType,
        errors: [
          {
            path: '/type',
            code,
            message: wrongType,
            suggestion: `Set type to "${accepted.type}".`,
          },
        ],
      }),
    );
  });

  it('rejects an invalid spec of another type before validating that type', () => {
    const other =
      accepted.type === 'table'
        ? { type: 'graph', nodes: [] }
        : { type: 'table', data: [], compact: true, encoding: { time: { field: 'year' } } };
    expect(() => compile(other)).toThrow(/^Invalid spec:\n/);
    expect(() => run(other)).toThrow(new Error(wrongType));
  });
});

it('rejects a stray mark on a Sankey at the same path as the generic compiler', () => {
  const invalid = { ...sankey, mark: 'bar' };
  expect(() => compileSankey(invalid, options)).toThrow(genericError(invalid));
  expect(() => compileSankey(invalid, options)).toThrow('/mark: Unknown field "mark"');
});

it('expands tile map valueFormat that the generic compiler accepts as authored', () => {
  const canonical = {
    type: 'tilemap',
    data: [
      { state: 'CA', rate: 5.44 },
      { state: 'TX', rate: 4.12 },
    ],
    encoding: {
      state: { field: 'state', type: 'nominal' },
      value: { field: 'rate', type: 'quantitative', format: '.1f' },
    },
  };
  const sugar = {
    ...canonical,
    encoding: { ...canonical.encoding, value: { field: 'rate', type: 'quantitative' } },
    valueFormat: '.1f',
  };
  expect(compile(sugar).warnings).toEqual([]);

  const expanded = collectWarnings((onWarn) => compileTileMap(sugar, { ...options, onWarn }).tiles);
  const tiles = compileTileMap(canonical, options).tiles;
  expect(expanded).toEqual({
    output: tiles,
    warnings: ['[openchart] valueFormat is deprecated; use encoding.value.format.'],
  });
  expect(
    tiles
      .filter((tile) => tile.hasData)
      .map((tile) => tile.formattedValue)
      .sort(),
  ).toEqual(['4.1', '5.4']);
});
