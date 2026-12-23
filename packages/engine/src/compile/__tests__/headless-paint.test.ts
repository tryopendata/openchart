/**
 * Headless compiles resolve authored paint against their own theme scope: registered roles
 * and `var()` fallbacks become concrete, a page-only reference stays as authored where the
 * output paints it through CSS, and a field the engine computes colors from falls back to its
 * default with one warning at its authored path.
 */
import type {
  ChartLayout,
  CompileOptions,
  DesignDiagnostic,
  Mark,
} from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { MINI_TOPO } from '../../geo/__tests__/compile-geo-map.test-support';
import {
  compileChart,
  compileGeoMap,
  compileGraph,
  compileLayer,
  compileTable,
  compileTileMap,
  compileTileMapPlayback,
  layoutRace,
  prepareRace,
  raceFrameAt,
  raceGeometryAt,
} from '../../index';
import { compileChartPlayback } from '../../playback/chart-playback';

type Spec = Record<string, unknown>;

const viewport: CompileOptions = { width: 640, height: 400 };
const LIGHT_TEXT = '#09090b';
const DARK_TEXT = '#f7f8f8';

const rows = [
  { region: 'North', sales: 40, margin: 1 },
  { region: 'South', sales: 25, margin: 4 },
  { region: 'East', sales: 32, margin: 9 },
];

function bars(extra: Spec = {}): Spec {
  return {
    mark: 'bar',
    data: rows,
    encoding: {
      x: { field: 'region', type: 'nominal' },
      y: { field: 'sales', type: 'quantitative' },
    },
    labels: { density: 'all' },
    ...extra,
  };
}

function scatter(range?: string[]): Spec {
  return {
    mark: 'point',
    data: rows,
    encoding: {
      x: { field: 'sales', type: 'quantitative' },
      y: { field: 'margin', type: 'quantitative' },
      color: { field: 'margin', type: 'quantitative', ...(range ? { scale: { range } } : {}) },
    },
  };
}

/** Compile and collect every warning channel. */
function collect<T>(compile: (options: CompileOptions) => T) {
  const diagnostics: DesignDiagnostic[] = [];
  const warnings: string[] = [];
  const result = compile({
    ...viewport,
    onDiagnostic: (diagnostic) => diagnostics.push(diagnostic),
    onWarn: (warning) => warnings.push(String(warning)),
  });
  const paint = diagnostics.filter(({ code }) => code === 'paint.unresolved');
  return { result, paint, warnings };
}

const labelFills = (layout: ChartLayout) =>
  layout.marks.map(
    (mark) => (mark as Mark & { label?: { style: { fill: string } } }).label?.style.fill,
  );
const fills = (layout: ChartLayout) =>
  layout.marks.map((mark) => (mark as Mark & { fill?: string }).fill);

describe('registered roles and fallbacks', () => {
  it('resolves a role reference against the compile scope in each mode and host', () => {
    const spec = bars({ labels: { density: 'all', color: 'var(--oc-text)' } });
    const before = structuredClone(spec);

    expect(new Set(labelFills(compileChart(spec, viewport)))).toEqual(new Set([LIGHT_TEXT]));
    expect(new Set(labelFills(compileChart(spec, { ...viewport, darkMode: true })))).toEqual(
      new Set([DARK_TEXT]),
    );
    const hosted = compileChart(spec, { ...viewport, hostTheme: { '--oc-text': '#102030' } });
    expect(new Set(labelFills(hosted))).toEqual(new Set(['#102030']));
    expect(spec).toEqual(before);
  });

  it('follows an authored theme role and a var() fallback without a page', () => {
    const spec = bars({
      theme: { colors: { text: '#224466' } },
      labels: { density: 'all', color: 'var(--oc-text)' },
      encoding: {
        x: { field: 'region', type: 'nominal' },
        y: { field: 'sales', type: 'quantitative' },
        color: { value: 'var(--brand, #aa3300)' },
      },
    });
    const layout = compileChart(spec, viewport);
    expect(new Set(labelFills(layout))).toEqual(new Set(['#224466']));
    expect(new Set(fills(layout))).toEqual(new Set(['#aa3300']));
  });

  it('resolves leaves of a layer against the layer scope', () => {
    const layer = {
      data: rows,
      encoding: { x: { field: 'region', type: 'nominal' } },
      layer: [
        {
          mark: 'bar',
          encoding: {
            y: { field: 'sales', type: 'quantitative' },
            color: { value: 'var(--oc-series-2)' },
          },
        },
        { mark: 'point', encoding: { y: { field: 'margin', type: 'quantitative' } } },
      ],
    };
    const series2 = compileChart(bars(), viewport).theme.colors.categorical[1];
    const layout = compileLayer(layer as never, viewport);
    expect(layout.marks.filter((mark) => mark.type === 'rect').map((mark) => mark.fill)).toEqual([
      series2,
      series2,
      series2,
    ]);
  });
});

describe('references only a page can resolve', () => {
  it('keeps them as authored where SVG paints them, without a warning', () => {
    const spec = bars({
      encoding: {
        x: { field: 'region', type: 'nominal' },
        y: { field: 'sales', type: 'quantitative' },
        color: { value: 'var(--brand)' },
      },
    });
    const { result, paint, warnings } = collect((options) => compileChart(spec, options));
    expect(new Set(fills(result))).toEqual(new Set(['var(--brand)']));
    expect(paint).toEqual([]);
    expect(warnings.filter((warning) => warning.includes('paint'))).toEqual([]);
  });

  it('keeps a nominal scale range, whose colors are painted as given', () => {
    const spec = bars({
      encoding: {
        x: { field: 'region', type: 'nominal' },
        y: { field: 'sales', type: 'quantitative' },
        color: { field: 'region', type: 'nominal', scale: { range: ['var(--brand)', '#123456'] } },
      },
    });
    const { result, paint } = collect((options) => compileChart(spec, options));
    expect(fills(result)).toContain('var(--brand)');
    expect(paint).toEqual([]);
  });

  it.each([
    'oklch(50% 0 0)',
    'color-mix(in srgb, var(--oc-text), red)',
    'rgb(0 0 0 / .6)',
  ])('reports %s and uses the default interpolated scale when CSS computation is unavailable', (expression) => {
    const { result, paint } = collect((options) =>
      compileChart(scatter(['#ffffff', expression]), options),
    );
    expect(fills(result)).toEqual(fills(compileChart(scatter(), viewport)));
    expect(paint.map(({ code, path }) => [code, path])).toEqual([
      ['paint.unresolved', '/encoding/color/scale/range/1'],
    ]);
  });

  it('falls back on an interpolated range and reports the field once', () => {
    const { result, paint } = collect((options) =>
      compileChart(scatter(['#ffffff', 'var(--brand)']), options),
    );
    expect(fills(result)).toEqual(fills(compileChart(scatter(), viewport)));
    expect(paint).toEqual([
      expect.objectContaining({
        path: '/encoding/color/scale/range/1',
        severity: 'warning',
        status: 'failed',
        origin: 'author',
        viewport: { width: 640, height: 400 },
      }),
    ]);
    expect(paint[0].message).toMatch(
      /"var\(--brand\)".*\/encoding\/color\/scale\/range falls back/,
    );
    expect(paint[0].message).toMatch(/var\(--brand, #1b7fa3\)/);
  });

  it('writes one warning line without a structured listener', () => {
    const warnings: string[] = [];
    compileChart(scatter(['currentColor', '#000000']), {
      ...viewport,
      onWarn: (warning) => warnings.push(String(warning)),
    });
    expect(warnings.filter((warning) => warning.startsWith('Ignored paint'))).toEqual([
      expect.stringContaining('/encoding/color/scale/range/0'),
    ]);
  });

  it('falls back on an option theme ramp and reports its option path', () => {
    const ramp = ['#f7fbff', 'var(--brand)', '#08306b'];
    const theme = { colors: { sequential: { blue: ramp } } };
    const { result, paint } = collect((options) => compileChart(scatter(), { ...options, theme }));
    expect(fills(result)).toEqual(fills(compileChart(scatter(), viewport)));
    expect(paint.map(({ path }) => path)).toEqual(['/options/theme/colors/sequential/blue/1']);
    expect(theme.colors.sequential.blue).toBe(ramp);
  });

  it('reports a playback chart once and paints every frame from the default ramp', () => {
    const range = ['#ffffff', 'var(--brand)'];
    // Each region keeps its margin, and so its color, while its sales move between periods.
    const spec = {
      ...scatter(range),
      data: [2020, 2021, 2022].flatMap((year, period) =>
        rows.map((row) => ({ ...row, year, sales: row.sales + period * 5 })),
      ),
      encoding: {
        ...(scatter(range).encoding as Spec),
        key: { field: 'region' },
        time: { field: 'year', type: 'quantitative' },
      },
    };
    const before = structuredClone(spec);
    const path = '/encoding/color/scale/range/1';
    const message =
      '"var(--brand)" needs a browser to compute this color, so /encoding/color/scale/range ' +
      'falls back to its default. Use a concrete color, a fallback such as var(--brand, #1b7fa3), ' +
      'or a theme role such as var(--oc-text).';
    const report = [
      {
        code: 'paint.unresolved',
        path,
        message,
        severity: 'warning',
        status: 'failed',
        origin: 'author',
        viewport: { width: 640, height: 400 },
      },
    ];
    const ramp = new Map(
      compileChart(scatter(), viewport)
        .marks.filter((mark) => mark.type === 'point')
        .map((mark) => [mark.data.region, (mark as Mark & { fill?: string }).fill]),
    );
    const expected = ['East', 'North', 'South'].map((key) => ({
      key,
      presence: 1,
      fill: ramp.get(key),
    }));
    expect(new Set(expected.map(({ fill }) => fill)).size).toBe(3);
    expect(expected.every(({ fill }) => /^rgb\(\d+, \d+, \d+\)$/.test(fill ?? ''))).toBe(true);

    const playback = collect((options) => compileChartPlayback(spec as never, options));
    for (const t of [0, 0.5, 2]) {
      const frame = playback.result.marksAt(t).map(({ key, presence, mark }) => ({
        key,
        presence,
        fill: (mark as Mark & { fill?: string }).fill,
      }));
      expect(frame, `frame at t=${t}`).toEqual(expected);
    }
    expect(playback.paint).toEqual(report);
    expect(collect((options) => compileChart(spec, options)).paint).toEqual(report);

    const warnings: string[] = [];
    compileChartPlayback(spec as never, {
      ...viewport,
      onWarn: (warning) => warnings.push(String(warning)),
    }).marksAt(1.5);
    expect(warnings.filter((warning) => warning.includes('paint'))).toEqual([
      `Ignored paint at ${path}: ${message}`,
    ]);
    expect(spec).toEqual(before);
  });
});

describe('specialized families', () => {
  const graph = (encoding: Spec, extra: Spec = {}): Spec => ({
    type: 'graph',
    nodes: [
      { id: 'a', team: 'x' },
      { id: 'b', team: 'y' },
    ],
    edges: [{ source: 'a', target: 'b' }],
    encoding,
    ...extra,
  });

  it('gives a canvas graph only concrete colors', () => {
    const plain = compileGraph(graph({ nodeColor: { field: 'team', type: 'nominal' } }), viewport);
    const { result, paint } = collect((options) =>
      compileGraph(
        graph(
          {
            nodeColor: {
              field: 'team',
              type: 'nominal',
              scale: { range: ['var(--brand)', '#123456'] },
            },
          },
          { nodeOverrides: { b: { stroke: 'currentColor', fill: 'var(--oc-series-3)' } } },
        ),
        options,
      ),
    );
    const series3 = plain.theme.colors.categorical[2];
    expect(result.nodes.map(({ fill }) => fill)).toEqual([plain.nodes[0].fill, series3]);
    expect(result.nodes[1].stroke).toBe(plain.nodes[1].stroke);
    expect(paint.map(({ path }) => path).sort()).toEqual([
      '/encoding/nodeColor/scale/range/0',
      '/nodeOverrides/b/stroke',
    ]);
  });

  it('still rejects an invalid graph spec that holds an unresolved color', () => {
    const spec = graph(
      { nodeColor: { field: 'team', type: 'nominal', scale: { range: ['var(--brand)'] } } },
      { layout: { type: 'spiral' } },
    );
    expect(() => compileGraph(spec, viewport)).toThrow(/^Invalid spec:\n.*\/layout\/type/);
  });

  it('computes a table heatmap from its default ramp', () => {
    const table = (palette?: string[]) => ({
      type: 'table',
      data: rows,
      columns: [{ key: 'region' }, { key: 'sales', heatmap: palette ? { palette } : {} }],
    });
    const { result, paint } = collect((options) =>
      compileTable(table(['var(--brand)', '#ffffff']), options),
    );
    expect(result.rows).toEqual(compileTable(table(), viewport).rows);
    expect(paint.map(({ path }) => path)).toEqual(['/columns/1/heatmap/palette/0']);
  });

  it('resolves tile map playback once for every frame', () => {
    const spec = {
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
      theme: { colors: { sequential: { blue: ['var(--oc-bg)', 'var(--deep)'] } } },
    };
    const plain = compileTileMapPlayback({ ...spec, theme: undefined }, viewport);
    const { result, paint } = collect((options) => compileTileMapPlayback(spec, options));
    expect(paint.map(({ path }) => path)).toEqual(['/theme/colors/sequential/blue/1']);
    expect(result.fillsAt(0.5)).toEqual(plain.fillsAt(0.5));
  });

  it.each([
    {
      family: 'tile map',
      compile: compileTileMap,
      kind: { type: 'tilemap' },
      channels: { state: { field: 'code', type: 'nominal' } },
      value: 'value',
    },
    {
      family: 'geo map',
      compile: compileGeoMap,
      kind: { type: 'map', geo: { features: MINI_TOPO, idField: 'name', projection: 'mercator' } },
      channels: { key: { field: 'state', type: 'nominal' } },
      value: 'color',
    },
  ])('reports an unresolved ramp once when a timed $family compiles one frame', (map) => {
    const spec = {
      ...map.kind,
      data: [2020, 2021].flatMap((year) => [
        { state: 'California', code: 'CA', year, rate: year - 2015 },
        { state: 'Texas', code: 'TX', year, rate: year - 2016 },
      ]),
      encoding: {
        ...map.channels,
        [map.value]: { field: 'rate', type: 'quantitative' },
        time: { field: 'year', type: 'quantitative' },
      },
      theme: { colors: { sequential: { blue: ['var(--brand)', '#003366'] } } },
    };
    const { paint } = collect((options) => map.compile(spec, { ...options, playbackT: 0 }));
    expect(paint.map(({ path }) => path)).toEqual(['/theme/colors/sequential/blue/0']);
  });

  describe('race palettes', () => {
    // North leads East and South in both periods, so they take the first three slots in order.
    const race = (extra: Spec = {}): Spec => ({
      type: 'race',
      mark: 'bar',
      data: [2020, 2021].flatMap((year) =>
        rows.map((row) => ({ ...row, year, sales: row.sales + year })),
      ),
      encoding: { key: { field: 'region' }, value: { field: 'sales' }, time: { field: 'year' } },
      race: { top: 3 },
      ...extra,
    });
    // An authored fallback, a theme role, and a mode pair whose dark side has its own fallback.
    const categorical = [
      'var(--brand, #aa3300)',
      'var(--oc-text)',
      { light: '#010101', dark: 'var(--brand, #00aa33)' },
    ];
    const HOST = { '--oc-text': '#102030' };
    type Scope = Pick<CompileOptions, 'theme' | 'hostTheme' | 'darkMode'>;
    const SCOPES: [string, Scope, Record<string, string>][] = [
      ['light', {}, { North: '#aa3300', East: LIGHT_TEXT, South: '#010101' }],
      ['dark', { darkMode: true }, { North: '#aa3300', East: DARK_TEXT, South: '#00aa33' }],
      ['hosted', { hostTheme: HOST }, { North: '#aa3300', East: '#102030', South: '#010101' }],
      [
        'hosted dark',
        { hostTheme: HOST, darkMode: true },
        { North: '#aa3300', East: '#102030', South: '#00aa33' },
      ],
    ];

    /** Key to color of the direct frame and of the drawn rows, with every warning channel. */
    function paint(spec: Spec, prepare: Scope, layout: Scope) {
      const warnings: string[] = [];
      const diagnostics: DesignDiagnostic[] = [];
      const model = prepareRace(spec, { ...prepare, onWarn: (w) => warnings.push(w.message) });
      const drawn = raceGeometryAt(
        model,
        layoutRace(model, {
          ...viewport,
          ...layout,
          onWarn: (w) => warnings.push(String(w)),
          onDiagnostic: (d) => diagnostics.push(d),
        }),
        0.5,
      );
      if (drawn.mark !== 'bar') throw new Error('Expected bar geometry');
      const byKey = (items: readonly { key: string; color: string }[]) =>
        Object.fromEntries(items.map(({ key, color }) => [key, color]));
      return {
        frame: byKey(raceFrameAt(model, 0).items),
        drawn: byKey(drawn.rows),
        warnings,
        diagnostics,
      };
    }

    it.each(SCOPES)('resolves a spec palette in the %s scope', (_, scope, expected) => {
      const spec = race({ theme: { colors: { categorical } } });
      const before = structuredClone(spec);
      expect(paint(spec, scope, scope)).toEqual({
        frame: expected,
        drawn: expected,
        warnings: [],
        diagnostics: [],
      });
      expect(spec).toEqual(before);
    });

    it.each(SCOPES)('resolves an option palette in the %s scope', (_, scope, expected) => {
      const theme = { colors: { categorical } };
      const options = { ...scope, theme };
      expect(paint(race(), options, options)).toEqual({
        frame: expected,
        drawn: expected,
        warnings: [],
        diagnostics: [],
      });
      expect(theme.colors.categorical).toBe(categorical);
    });

    it('resolves a constant role per scope and keeps a page-only reference as authored', () => {
      const constant = (value: string) =>
        race({ encoding: { ...(race().encoding as Spec), color: { value } } });
      const each = (color: string) => ({ North: color, East: color, South: color });
      for (const [, scope, expected] of SCOPES) {
        expect(paint(constant('var(--oc-text)'), scope, scope)).toEqual({
          frame: each(expected.East),
          drawn: each(expected.East),
          warnings: [],
          diagnostics: [],
        });
      }
      expect(paint(constant('var(--brand)'), {}, {})).toEqual({
        frame: each('var(--brand)'),
        drawn: each('var(--brand)'),
        warnings: [],
        diagnostics: [],
      });
    });
  });
});
