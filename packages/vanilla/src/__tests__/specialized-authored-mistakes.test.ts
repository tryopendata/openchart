/**
 * Authored mistakes that older vanilla fixtures carried before the specialized
 * mounts checked their published grammar. Each row pairs one mistake with the
 * corrected spec beside it: the mistake is rejected at mount, on a live update
 * that keeps the last valid view, and in static output where the kind has one,
 * while the corrected spec renders.
 */
import type {
  BarListSpec,
  GeoMapSpec,
  GraphSpec,
  SankeySpec,
  TableSpec,
  TileMapSpec,
} from '@opendata-ai/openchart-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createContainer } from '../__test-fixtures__/dom';
import { type FrameClock, installFrameClock } from '../__test-fixtures__/graph-frame-clock';
import { createBarList } from '../barlist-mount';
import { createGraph } from '../graph-mount';
import { createGeoMap } from '../map-mount';
import { createSankey } from '../sankey-mount';
import { renderStaticSVG } from '../static';
import type { StaticSpec } from '../static-render';
import { createTable } from '../table-mount';
import { createTileMap } from '../tilemap-mount';

type Spec = GraphSpec | SankeySpec | BarListSpec | GeoMapSpec | TileMapSpec | TableSpec;

interface Mounted {
  update(spec: never): void;
  destroy(): void;
}

interface MistakeCase {
  mistake: string;
  kind: string;
  valid: Spec;
  invalid: Record<string, unknown>;
  mount: (host: HTMLElement, spec: never) => Mounted;
  /** Every line the rejection reports, exactly, after the `Invalid spec:` heading. */
  diagnostics: string[];
  hasStaticOutput: boolean;
}

const chrome = { title: 'Last valid headline' };

const graph: GraphSpec = {
  type: 'graph',
  animation: false,
  nodes: [
    { id: 'a', label: 'Alpha' },
    { id: 'b', label: 'Beta' },
  ],
  edges: [{ source: 'a', target: 'b' }],
  layout: { type: 'force', warmup: false },
  chrome,
};

const sankey: SankeySpec = {
  type: 'sankey',
  animation: false,
  data: [{ from: 'Coal', to: 'Power', amount: 4 }],
  encoding: {
    source: { field: 'from', type: 'nominal' },
    target: { field: 'to', type: 'nominal' },
    value: { field: 'amount', type: 'quantitative' },
  },
  chrome,
};

const barlist: BarListSpec = {
  type: 'barlist',
  animation: false,
  data: [
    { name: 'Alpha', count: 8, group: 'First' },
    { name: 'Beta', count: 4, group: 'Second' },
  ],
  encoding: {
    label: { field: 'name', type: 'nominal' },
    value: { field: 'count', type: 'quantitative' },
    group: { field: 'group', type: 'nominal' },
  },
  chrome,
};

const geoMap: GeoMapSpec = {
  type: 'map',
  animation: false,
  geo: {
    projection: 'identity',
    features: {
      type: 'Topology',
      objects: {
        regions: {
          type: 'GeometryCollection',
          geometries: [{ type: 'Polygon', id: 'a', properties: { name: 'Alpha' }, arcs: [[0]] }],
        },
      },
      arcs: [
        [
          [0, 0],
          [40, 0],
          [40, 40],
          [0, 40],
          [0, 0],
        ],
      ],
    },
  },
  data: [{ id: 'a', rate: 2 }],
  encoding: {
    key: { field: 'id', type: 'nominal' },
    color: { field: 'rate', type: 'quantitative' },
  },
  chrome,
};

const pointsLayer = {
  data: [{ id: 'p1', x: 5, y: 5 }],
  key: { field: 'id', type: 'nominal' as const },
  longitude: { field: 'x', type: 'quantitative' as const },
  latitude: { field: 'y', type: 'quantitative' as const },
};

const tileMap: TileMapSpec = {
  type: 'tilemap',
  animation: false,
  data: [
    { state: 'CA', rate: 4 },
    { state: 'TX', rate: 8 },
  ],
  encoding: {
    state: { field: 'state', type: 'nominal' },
    value: { field: 'rate', type: 'quantitative' },
  },
  chrome,
};

const table: TableSpec = {
  type: 'table',
  animation: false,
  data: [{ route: 'Seven', trips: 1200, trend: [12.34, 1234.56] }],
  columns: [{ key: 'route' }, { key: 'trips' }, { key: 'trend', sparkline: { type: 'line' } }],
  search: true,
  totalRow: { label: 'All trips' },
  chrome,
};

const mountGraph = (host: HTMLElement, spec: GraphSpec) =>
  createGraph(host, spec, { autoResize: false });
const mountSankey = (host: HTMLElement, spec: SankeySpec) =>
  createSankey(host, spec, { autoResize: false });
const mountBarList = (host: HTMLElement, spec: BarListSpec) =>
  createBarList(host, spec, { autoResize: false });
const mountGeoMap = (host: HTMLElement, spec: GeoMapSpec) =>
  createGeoMap(host, spec, { autoResize: false });
const mountTileMap = (host: HTMLElement, spec: TileMapSpec) =>
  createTileMap(host, spec, { autoResize: false });
const mountTable = (host: HTMLElement, spec: TableSpec) =>
  createTable(host, spec, { autoResize: false });

const cases: MistakeCase[] = [
  {
    mistake: 'a layout without its algorithm type',
    kind: 'graph',
    valid: graph,
    invalid: { ...graph, layout: { warmup: false } },
    mount: mountGraph as MistakeCase['mount'],
    diagnostics: ['/layout/type: Missing required field "type" at /layout'],
    hasStaticOutput: false,
  },
  {
    mistake: 'flow channels without field types',
    kind: 'sankey',
    valid: sankey,
    invalid: {
      ...sankey,
      encoding: { source: { field: 'from' }, target: { field: 'to' }, value: { field: 'amount' } },
    },
    mount: mountSankey as MistakeCase['mount'],
    diagnostics: [
      '/encoding/source/type: Missing required field "type" at /encoding/source',
      '/encoding/target/type: Missing required field "type" at /encoding/target',
      '/encoding/value/type: Missing required field "type" at /encoding/value',
    ],
    hasStaticOutput: false,
  },
  {
    mistake: 'label, value and group channels without field types',
    kind: 'bar list',
    valid: barlist,
    invalid: {
      ...barlist,
      encoding: { label: { field: 'name' }, value: { field: 'count' }, group: { field: 'group' } },
    },
    mount: mountBarList as MistakeCase['mount'],
    diagnostics: [
      '/encoding/label/type: Missing required field "type" at /encoding/label',
      '/encoding/value/type: Missing required field "type" at /encoding/value',
      '/encoding/group/type: Missing required field "type" at /encoding/group',
    ],
    hasStaticOutput: true,
  },
  {
    mistake: 'a region key channel without a field type',
    kind: 'geo map',
    valid: geoMap,
    invalid: { ...geoMap, encoding: { ...geoMap.encoding, key: { field: 'id' } } },
    mount: mountGeoMap as MistakeCase['mount'],
    diagnostics: ['/encoding/key/type: Missing required field "type" at /encoding/key'],
    hasStaticOutput: true,
  },
  {
    mistake: 'point channels without field types',
    kind: 'geo map',
    valid: { ...geoMap, points: pointsLayer },
    invalid: {
      ...geoMap,
      points: {
        data: pointsLayer.data,
        key: { field: 'id' },
        longitude: { field: 'x' },
        latitude: { field: 'y' },
      },
    },
    mount: mountGeoMap as MistakeCase['mount'],
    diagnostics: [
      '/points/key/type: Missing required field "type" at /points/key',
      '/points/longitude/type: Missing required field "type" at /points/longitude',
      '/points/latitude/type: Missing required field "type" at /points/latitude',
    ],
    hasStaticOutput: true,
  },
  {
    mistake: 'point channels nested in an encoding',
    kind: 'geo map',
    valid: { ...geoMap, points: pointsLayer },
    invalid: {
      ...geoMap,
      points: {
        data: pointsLayer.data,
        encoding: {
          key: pointsLayer.key,
          longitude: pointsLayer.longitude,
          latitude: pointsLayer.latitude,
        },
      },
    },
    mount: mountGeoMap as MistakeCase['mount'],
    diagnostics: [
      '/points/encoding: Spec error: points has no "encoding" object. Its channels sit directly on points, beside points.data',
    ],
    hasStaticOutput: true,
  },
  {
    mistake: 'a top-level title instead of chrome.title',
    kind: 'geo map',
    valid: { ...geoMap, chrome: { title: 'Updated routes' } },
    invalid: { ...geoMap, title: 'Updated routes' },
    mount: mountGeoMap as MistakeCase['mount'],
    diagnostics: ['/title: Unknown field "title" at the top level'],
    hasStaticOutput: true,
  },
  {
    mistake: 'state and value channels without field types',
    kind: 'tile map',
    valid: tileMap,
    invalid: { ...tileMap, encoding: { state: { field: 'state' }, value: { field: 'rate' } } },
    mount: mountTileMap as MistakeCase['mount'],
    diagnostics: [
      '/encoding/state/type: Missing required field "type" at /encoding/state',
      '/encoding/value/type: Missing required field "type" at /encoding/value',
    ],
    hasStaticOutput: true,
  },
  {
    mistake: 'search as an options object',
    kind: 'table',
    valid: table,
    invalid: { ...table, search: { show: true } },
    mount: mountTable as MistakeCase['mount'],
    diagnostics: ['Expected boolean at /search, got an object'],
    hasStaticOutput: true,
  },
  {
    mistake: 'a column naming its layout cellType',
    kind: 'table',
    valid: table,
    invalid: {
      ...table,
      columns: [
        { key: 'route', cellType: 'text' },
        { key: 'trips' },
        { key: 'trend', sparkline: { type: 'line' } },
      ],
    },
    mount: mountTable as MistakeCase['mount'],
    diagnostics: ['/columns/0/cellType: Unknown field "cellType" at /columns/0'],
    hasStaticOutput: true,
  },
  {
    mistake: 'a null totals label',
    kind: 'table',
    valid: table,
    invalid: { ...table, totalRow: { label: null } },
    mount: mountTable as MistakeCase['mount'],
    diagnostics: ['Expected string at /totalRow/label, got null'],
    hasStaticOutput: true,
  },
  {
    mistake: 'a numeric totals label',
    kind: 'table',
    valid: table,
    invalid: { ...table, totalRow: { label: 42 } },
    mount: mountTable as MistakeCase['mount'],
    diagnostics: ['Expected string at /totalRow/label, got 42'],
    hasStaticOutput: true,
  },
];

/** The diagnostic lines of the `Invalid spec:` error `run` throws. */
function rejection(run: () => unknown): string[] {
  let caught: unknown;
  try {
    run();
  } catch (error) {
    caught = error;
  }
  expect(caught, 'the spec was accepted').toBeInstanceOf(Error);
  expect(caught).not.toBeInstanceOf(TypeError);
  const [heading, ...lines] = (caught as Error).message.split('\n');
  expect(heading).toBe('Invalid spec:');
  return lines;
}

let clock: FrameClock;
const teardown: Array<() => void> = [];

beforeEach(() => {
  // The graph draws on requestAnimationFrame; no frame is pumped, so happy-dom's
  // missing 2D context is never reached.
  clock = installFrameClock();
  // Mounts log a failed compile before rethrowing it.
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  for (const dispose of teardown.splice(0)) dispose();
  clock.restore();
  vi.restoreAllMocks();
});

function host(): HTMLElement {
  const element = createContainer(680, 480);
  teardown.push(() => element.remove());
  return element;
}

describe.each(cases)('$kind with $mistake', (row) => {
  it('is rejected at mount with each pointer reported once', () => {
    expect(rejection(() => row.mount(host(), row.invalid as never))).toEqual(row.diagnostics);
  });

  it('is rejected on update and the corrected view stays drawn', () => {
    const element = host();
    const mounted = row.mount(element, row.valid as never);
    teardown.unshift(() => mounted.destroy());
    const drawn = element.innerHTML;
    expect(element.textContent).toContain(row.valid.chrome?.title);

    expect(rejection(() => mounted.update(row.invalid as never))).toEqual(row.diagnostics);
    expect(element.innerHTML).toBe(drawn);
  });

  it.runIf(row.hasStaticOutput)(
    'is rejected in static output that draws the corrected spec',
    () => {
      expect(renderStaticSVG(row.valid as StaticSpec)).toContain(row.valid.chrome?.title);
      expect(rejection(() => renderStaticSVG(row.invalid as never))).toEqual(row.diagnostics);
    },
  );
});
