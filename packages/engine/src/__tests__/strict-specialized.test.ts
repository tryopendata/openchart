/**
 * The specialized compilers (graph, sankey, tile map, geo map, bar list, race, table) and
 * map playback check raw input against their family's published grammar once, before any
 * sugar, override merge or frame derivation can move or drop an authored key.
 */
import type { CompileOptions } from '@opendata-ai/openchart-core';
import { afterEach, describe, expect, it } from 'vitest';
import fixtures from '../../../../scripts/verification/inputs.json';
import { BARLIST_KIND } from '../barlist/compile-barlist';
import type { AuthoredCheck } from '../compiler/authored/contract';
import { GEO_MAP_KIND } from '../geo/compile-geo-map';
import { GRAPH_KIND } from '../graphs/compile-graph';
import {
  compileBarList,
  compileGeoMap,
  compileGeoMapPlayback,
  compileGraph,
  compileSankey,
  compileTable,
  compileTileMap,
  compileTileMapPlayback,
  prepareRace,
} from '../index';
import { SANKEY_KIND } from '../sankey/compile-sankey';
import { TILE_MAP_KIND } from '../tilemap/compile-tilemap';

type Spec = Record<string, unknown>;

const viewport: CompileOptions = { width: 680, height: 400 };
const family = (spec: Spec) => (spec.type as string | undefined) ?? 'chart';
const fixture = (kind: string): Spec =>
  structuredClone((fixtures as Array<{ spec: Spec }>).find(({ spec }) => family(spec) === kind)!)
    .spec;

/** The lines of the "Invalid spec" error a compile throws, or the full message otherwise. */
function rejection(compile: () => unknown): string[] {
  try {
    compile();
  } catch (error) {
    const [heading, ...lines] = (error as Error).message.split('\n');
    expect(error).not.toBeInstanceOf(TypeError);
    return heading === 'Invalid spec:' ? lines : [heading, ...lines];
  }
  throw new Error('Expected the compile to reject this spec.');
}

/** A geo map whose choropleth plays over two years. */
function playingGeoMap(): Spec {
  const map = fixture('map');
  const rows = map.data as Spec[];
  return {
    ...map,
    data: [2020, 2021].flatMap((year) => rows.map((row) => ({ ...row, year }))),
    encoding: {
      ...(map.encoding as Spec),
      time: { field: 'year', type: 'quantitative' },
    },
  };
}

/** A tile map whose states recolor over two years. */
function playingTileMap(): Spec {
  return {
    type: 'tilemap',
    data: [2020, 2021].flatMap((year) => [
      { state: 'CA', year, rate: year - 2015 },
      { state: 'TX', year, rate: year - 2016 },
    ]),
    encoding: {
      state: { field: 'state', type: 'nominal' },
      value: { field: 'rate', type: 'quantitative' },
      time: { field: 'year', type: 'quantitative' },
    },
  };
}

const withChromeTypo = (spec: Spec) => ({
  ...spec,
  chrome: { ...(spec.chrome as Spec), subtitel: 'Missing credit' },
});

const routes: Array<[string, () => Spec, (spec: Spec) => unknown]> = [
  ['compileGraph', () => fixture('graph'), (spec) => compileGraph(spec, viewport)],
  ['compileSankey', () => fixture('sankey'), (spec) => compileSankey(spec, viewport)],
  ['compileTileMap', () => fixture('tilemap'), (spec) => compileTileMap(spec, viewport)],
  ['compileGeoMap', () => fixture('map'), (spec) => compileGeoMap(spec, viewport)],
  ['compileBarList', () => fixture('barlist'), (spec) => compileBarList(spec, viewport)],
  ['prepareRace', () => fixture('race'), (spec) => prepareRace(spec, {})],
  ['compileTable', () => fixture('table'), (spec) => compileTable(spec, viewport)],
  ['compileGeoMap at a playhead', playingGeoMap, (spec) => compileGeoMap(spec, viewport)],
  ['compileGeoMapPlayback', playingGeoMap, (spec) => compileGeoMapPlayback(spec, viewport)],
  ['compileTileMap at a playhead', playingTileMap, (spec) => compileTileMap(spec, viewport)],
  ['compileTileMapPlayback', playingTileMap, (spec) => compileTileMapPlayback(spec, viewport)],
];

describe.each(routes)('%s', (_name, valid, compile) => {
  it('reports a cyclic chrome option without recursing through the value', () => {
    const chrome: Spec = {};
    chrome.subtitle = chrome;
    expect(rejection(() => compile({ ...valid(), chrome }))).toEqual([
      '/chrome/subtitle/text: Missing required field "text" at /chrome/subtitle',
      'Circular reference at /chrome/subtitle',
    ]);
  });

  it('rejects a misspelled chrome field at its authored pointer and leaves the input as is', () => {
    const invalid = withChromeTypo(valid());
    const before = structuredClone(invalid);
    expect(rejection(() => compile(invalid))).toEqual([
      '/chrome/subtitel: Unknown field "subtitel" at /chrome',
    ]);
    expect(invalid).toEqual(before);
  });

  // Sugar expansion stops at the first removed field, so a check after it would lose the typo.
  it('reports a removed field together with the grammar errors on other fields', () => {
    const invalid = { ...withChromeTypo(valid()), darkMode: true };
    expect(rejection(() => compile(invalid))).toEqual([
      '/darkMode was removed in v9. Set darkMode on the mount option. Run migrateSpecV8 on older documents before compiling.',
      '/chrome/subtitel: Unknown field "subtitel" at /chrome',
    ]);
  });

  it('compiles the valid document without changing it', () => {
    const spec = valid();
    const before = structuredClone(spec);
    expect(() => compile(spec)).not.toThrow();
    expect(spec).toEqual(before);
  });
});

describe('ordering against rewrites and other diagnostics', () => {
  it.each([360, 1280])('checks a sankey override block where it was authored at %ipx', (width) => {
    const spec = { ...fixture('sankey'), overrides: { compact: { chrome: { subtitel: 'x' } } } };
    expect(rejection(() => compileSankey(spec, { width, height: 640 }))).toEqual([
      '/overrides/compact/chrome/subtitel: Unknown field "subtitel" at /overrides/compact/chrome',
    ]);
  });

  it('reports the kind’s targeted diagnostics first, then grammar errors on other fields', () => {
    const sankey = { ...withChromeTypo(fixture('sankey')), overrides: { phone: {} } };
    expect(rejection(() => compileSankey(sankey, viewport))).toEqual([
      '/overrides/phone: Spec error: sankey overrides has unknown breakpoint "phone"',
      '/chrome/subtitel: Unknown field "subtitel" at /chrome',
    ]);
    const graph = { ...withChromeTypo(fixture('graph')), dimensions: 4 };
    expect(rejection(() => compileGraph(graph, viewport))).toEqual([
      '/dimensions: Spec error: graph "dimensions" must be 2 or 3, received 4.',
      '/chrome/subtitel: Unknown field "subtitel" at /chrome',
    ]);
  });

  it('keeps a removed field’s migration guidance', () => {
    const barlist = { ...fixture('barlist'), valueFormat: '$,.0f' };
    expect(rejection(() => compileBarList(barlist, viewport))).toEqual([
      '/valueFormat was removed in v9. Use encoding.value.format. Run migrateSpecV8 on older documents before compiling.',
    ]);
  });

  it('names the right compiler for another kind before checking its fields', () => {
    expect(rejection(() => compileSankey(withChromeTypo(fixture('graph')), viewport))).toEqual([
      'compileSankey received a non-sankey spec. Use compileChart, compileTable, or compileGraph instead.',
    ]);
    expect(rejection(() => compileTileMap(null, viewport))).toEqual([
      'Spec error: spec must be a non-null object',
    ]);
  });
});

describe('malformed configuration and open payloads', () => {
  it.each<[string, () => unknown, string[]]>([
    [
      'a nested misspelling in a graph layout',
      () =>
        compileGraph(
          { ...fixture('graph'), layout: { type: 'force', chargeStrenth: -120 } },
          viewport,
        ),
      ['/layout/chargeStrenth: Unknown field "chargeStrenth" at /layout'],
    ],
    [
      'a null graph edge',
      () => compileGraph({ ...fixture('graph'), edges: [null] }, viewport),
      ['/edges/0: Spec error: edges[0] must be an object'],
    ],
    [
      'a misspelled bar list channel option',
      () => {
        const spec = fixture('barlist');
        const encoding = spec.encoding as Record<string, Spec>;
        return compileBarList(
          { ...spec, encoding: { ...encoding, value: { ...encoding.value, formt: '.1f' } } },
          viewport,
        );
      },
      ['/encoding/value/formt: Unknown field "formt" at /encoding/value'],
    ],
    [
      'a null tile map chrome',
      () => compileTileMap({ ...fixture('tilemap'), chrome: null }, viewport),
      ['/chrome: Chrome must be an object of text elements.'],
    ],
    [
      'a misspelled projection parameter',
      () => {
        const spec = fixture('map');
        const geo = { ...(spec.geo as Spec), projection: { type: 'mercator', rotat: [10, 0] } };
        return compileGeoMap({ ...spec, geo }, viewport);
      },
      ['/geo/projection/rotat: Unknown field "rotat" at /geo/projection'],
    ],
    [
      'a race option of the wrong type',
      () => prepareRace({ ...fixture('race'), race: { top: '5' } }, {}),
      ['/race/top: Spec error: race.top must be an integer of at least 1'],
    ],
  ])('rejects %s', (_case, compile, errors) => {
    expect(rejection(compile)).toEqual(errors);
  });

  it('accepts data columns, node metadata and topology properties named like options', () => {
    const optionLike = { chrome: 'news', mark: 1, 'typo~/key': 0 };
    const graph = fixture('graph');
    const nodes = (graph.nodes as Spec[]).map((node) => ({ ...node, ...optionLike }));
    const sankey = fixture('sankey');
    const flows = (sankey.data as Spec[]).map((row) => ({ ...row, ...optionLike }));
    const map = fixture('map');
    const regions = (map.data as Spec[]).map((row) => ({ ...row, ...optionLike }));
    const topology = structuredClone((map.geo as Spec).features) as {
      objects: Record<string, { geometries: Array<{ properties?: Spec }> }>;
    };
    for (const geometry of Object.values(topology.objects)[0].geometries)
      geometry.properties = { ...geometry.properties, ...optionLike };
    const specs = [
      () => compileGraph({ ...graph, nodes }, viewport).nodes.length,
      () => compileSankey({ ...sankey, data: flows }, viewport).nodes.length,
      () =>
        compileGeoMap(
          { ...map, data: regions, geo: { ...(map.geo as Spec), features: topology } },
          viewport,
        ).features.length,
    ];
    for (const size of specs) expect(size()).toBeGreaterThan(0);
  });
});

describe('one structural pass over the authored document', () => {
  const kinds = [GEO_MAP_KIND, TILE_MAP_KIND, SANKEY_KIND, GRAPH_KIND, BARLIST_KIND];
  const originals = new Map(kinds.map((kind) => [kind, kind.check]));
  let checked: unknown[] = [];

  function countChecks(kind: { check: AuthoredCheck }) {
    const check = originals.get(kind as (typeof kinds)[number])!;
    kind.check = (input) => {
      checked.push(input);
      return check(input);
    };
  }

  afterEach(() => {
    for (const [kind, check] of originals) kind.check = check;
    checked = [];
  });

  // Playback frames derive from checked input, so only the document the caller passed is
  // checked. lines-legend.test.ts covers the second fit a map's size key can need.
  it.each<[string, { check: AuthoredCheck }, () => Spec, (spec: Spec) => unknown]>([
    [
      'a geo map playback',
      GEO_MAP_KIND,
      playingGeoMap,
      (spec) => compileGeoMapPlayback(spec, viewport),
    ],
    [
      'a geo map at a playhead',
      GEO_MAP_KIND,
      playingGeoMap,
      (spec) => compileGeoMap(spec, viewport),
    ],
    [
      'a tile map playback',
      TILE_MAP_KIND,
      playingTileMap,
      (spec) => compileTileMapPlayback(spec, viewport),
    ],
    [
      'a tile map at a playhead',
      TILE_MAP_KIND,
      playingTileMap,
      (spec) => compileTileMap(spec, viewport),
    ],
    [
      'a static tile map',
      TILE_MAP_KIND,
      () => fixture('tilemap'),
      (spec) => compileTileMap(spec, viewport),
    ],
    [
      'a sankey with an active override',
      SANKEY_KIND,
      () => ({ ...fixture('sankey'), overrides: { compact: { nodePadding: 4 } } }),
      (spec) => compileSankey(spec, { width: 360, height: 640 }),
    ],
    ['a graph', GRAPH_KIND, () => fixture('graph'), (spec) => compileGraph(spec, viewport)],
    [
      'a bar list',
      BARLIST_KIND,
      () => fixture('barlist'),
      (spec) => compileBarList(spec, viewport),
    ],
  ])('checks %s once, on the authored document', (_case, kind, valid, compile) => {
    countChecks(kind);
    const spec = valid();
    compile(spec);
    expect(checked).toEqual([spec]);
    expect(checked[0]).toBe(spec);
  });
});
