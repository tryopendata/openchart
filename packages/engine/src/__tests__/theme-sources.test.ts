/**
 * Every headless entry point resolves option and host themes through one checked path: an
 * invalid non-spec leaf falls back to the next lower source and is reported once per accepted
 * operation with the viewport it laid out. These cases use the leaf the core scaffold check
 * already rejects (a non-numeric `fonts.sizes.title`) and a malformed host snapshot.
 */
import type {
  CompileOptions,
  DesignDiagnostic,
  GeoMapLinesLayer,
  GeoMapSpec,
  ThemeConfig,
  TileMapSpec,
} from '@opendata-ai/openchart-core';
import { adaptTheme, mergeThemeConfig, resolveTheme } from '@opendata-ai/openchart-core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import fixtures from '../../../../scripts/verification/inputs.json';
import {
  compileBarList,
  compileChart,
  compileGeoMap,
  compileGraph,
  compileLayer,
  compileSankey,
  compileTable,
  compileTileMap,
  layoutRace,
  prepareRace,
  raceFrameAt,
  raceGeometryAt,
} from '../compile';
import { validateSpec } from '../compiler/validate';
import { bubbleSpec } from '../playback/__tests__/chart-fixtures';
import { compileChartPlayback } from '../playback/chart-playback';
import { compileGeoMapPlayback, compileTileMapPlayback } from '../playback/map-playback';
import { rates, sequence } from '../sequence/__tests__/rates';
import { prepareSequence } from '../sequence/prepare';

type Spec = Record<string, unknown>;
type Viewport = DesignDiagnostic['viewport'];

const fixture = (id: string): Spec => {
  const row = fixtures.find((candidate) => candidate.id === id);
  if (!row) throw new Error(`missing fixture ${id}`);
  return row.spec as Spec;
};

const VIEWPORT = { width: 680, height: 420 };
const HOST = { '--oc-title-size': 32 };
const BAD_OPTION: ThemeConfig = {
  fonts: { sizes: { title: 'big' as unknown as number } },
  colors: { text: '#204060' },
};
const CONTROL_OPTION: ThemeConfig = { colors: { text: '#204060' } };
const ISSUE = {
  code: 'theme.invalid-override',
  severity: 'warning',
  status: 'failed',
  origin: 'author',
  path: '/options/theme/fonts/sizes/title',
};

const lines: GeoMapLinesLayer = {
  longitude: { field: 'x', type: 'quantitative' },
  latitude: { field: 'y', type: 'quantitative' },
  longitude2: { field: 'endX', type: 'quantitative' },
  latitude2: { field: 'endY', type: 'quantitative' },
  data: [{ x: 10, y: 10, endX: 85, endY: 10 }],
  curve: 'straight',
};
const district = (id: string, top: number, bottom: number): GeoJSON.Feature => ({
  type: 'Feature',
  id,
  properties: {},
  geometry: {
    type: 'Polygon',
    coordinates: [
      [
        [0, top],
        [0, bottom],
        [100, bottom],
        [100, top],
        [0, top],
      ],
    ],
  },
});
const linedMap = (time: boolean): GeoMapSpec => ({
  type: 'map',
  geo: {
    projection: 'identity',
    features: {
      type: 'FeatureCollection',
      features: [district('north', 0, 51), district('south', 51, 100)],
    },
  },
  data: [2020, 2021].flatMap((year, index) =>
    ['north', 'south'].map((id) => ({ id, year, value: index + 1 })),
  ),
  encoding: {
    key: { field: 'id', type: 'nominal' },
    color: { field: 'value', type: 'quantitative' },
    ...(time ? { time: { field: 'year', type: 'quantitative' } } : {}),
  },
  lines,
  chrome: { title: 'Routes' },
});
const tilePlayback: TileMapSpec = {
  type: 'tilemap',
  data: [
    { code: 'CA', month: '2020-01-01', rate: 2 },
    { code: 'CA', month: '2020-02-01', rate: 10 },
    { code: 'TX', month: '2020-01-01', rate: 4 },
  ],
  encoding: {
    state: { field: 'code', type: 'nominal' },
    value: { field: 'rate', type: 'quantitative' },
    time: { field: 'month', type: 'temporal' },
  },
  chrome: { title: 'Rates' },
};

interface Operation {
  name: string;
  spec: Spec;
  /** Run the accepted operation and return what it laid out plus its viewport. */
  run(spec: Spec, options: CompileOptions): { output: { theme: unknown }; viewport: Viewport };
}

const dims = (layout: { dimensions: Viewport }) => layout.dimensions;
const size = (layout: { width: number; height: number }) => ({
  width: layout.width,
  height: layout.height,
});
const as = <T>(spec: Spec) => spec as unknown as T;

const OPERATIONS: Operation[] = [
  {
    name: 'chart',
    spec: fixture('comparison/bar-basic'),
    run: (spec, options) => {
      const output = compileChart(spec, options);
      return { output, viewport: dims(output) };
    },
  },
  {
    name: 'faceted chart',
    spec: fixture('composition/facet-shared'),
    run: (spec, options) => {
      const output = compileChart(spec, options);
      return { output, viewport: dims(output) };
    },
  },
  {
    name: 'layer',
    spec: fixture('composition/layer-bars-rule'),
    run: (spec, options) => {
      const output = compileLayer(as(spec), options);
      return { output, viewport: dims(output) };
    },
  },
  {
    name: 'time chart',
    spec: { ...bubbleSpec(), chrome: { title: 'Wealth and health' } },
    run: (spec, options) => {
      const output = compileChart(spec, options);
      return { output, viewport: dims(output) };
    },
  },
  {
    name: 'chart playback',
    spec: { ...bubbleSpec(), chrome: { title: 'Wealth and health' } },
    run: (spec, options) => {
      const output = compileChartPlayback(as(spec), options).base;
      return { output, viewport: dims(output) };
    },
  },
  {
    name: 'table',
    spec: fixture('tables/basic'),
    run: (spec, options) => {
      const output = compileTable(spec, options);
      return { output, viewport: { width: options.width, height: options.height } };
    },
  },
  {
    name: 'graph',
    spec: fixture('flow/graph-basic'),
    run: (spec, options) => {
      const output = compileGraph(spec, options);
      return { output, viewport: { width: options.width, height: options.height } };
    },
  },
  {
    name: 'sankey',
    spec: fixture('flow/sankey-basic'),
    run: (spec, options) => {
      const output = compileSankey(spec, options);
      return { output, viewport: dims(output) };
    },
  },
  {
    name: 'tile map',
    spec: fixture('maps/tile-basic'),
    run: (spec, options) => {
      const output = compileTileMap(spec, options);
      return { output, viewport: size(output) };
    },
  },
  {
    name: 'tile map playback',
    spec: as(tilePlayback),
    run: (spec, options) => {
      const output = compileTileMapPlayback(spec, options).base;
      return { output, viewport: size(output) };
    },
  },
  {
    name: 'geo map',
    spec: fixture('maps/choropleth-basic'),
    run: (spec, options) => {
      const output = compileGeoMap(spec, options);
      return { output, viewport: size(output) };
    },
  },
  {
    name: 'geo map with lines',
    spec: as(linedMap(false)),
    run: (spec, options) => {
      const output = compileGeoMap(spec, options);
      return { output, viewport: size(output) };
    },
  },
  {
    name: 'geo map playback',
    spec: as(linedMap(true)),
    run: (spec, options) => {
      const output = compileGeoMapPlayback(spec, options).base;
      return { output, viewport: size(output) };
    },
  },
  {
    name: 'bar list',
    spec: fixture('comparison/barlist-groups'),
    run: (spec, options) => {
      const output = compileBarList(spec, options);
      return { output, viewport: size(output) };
    },
  },
  {
    name: 'race',
    spec: fixture('change-over-time/race'),
    run: (spec, options) => {
      const output = layoutRace(prepareRace(spec, {}), options);
      return { output, viewport: size(output) };
    },
  },
  {
    name: 'sequence',
    spec: { ...rates(), chrome: { title: 'Rates' } },
    run: (spec, options) => {
      const result = prepareSequence(spec, sequence(), options);
      if (!result.ok) throw new Error(result.diagnostics[0].message);
      const output = result.value.base.layout;
      return { output, viewport: dims(output) };
    },
  },
];

function themeIssues(diagnostics: DesignDiagnostic[]) {
  return diagnostics.filter(({ code }) => code === ISSUE.code);
}

/** Paths of numbers that are not finite, ignoring the theme (compared separately). */
function nonFinite(value: unknown, path = '', found: string[] = []): string[] {
  if (typeof value === 'number' && !Number.isFinite(value)) found.push(path);
  else if (value && typeof value === 'object')
    for (const [key, child] of Object.entries(value))
      if (!(path === '' && key === 'theme')) nonFinite(child, `${path}/${key}`, found);
  return found;
}

/** Everything a renderer reads except the resolved theme object itself. */
function withoutTheme(output: { theme: unknown }): string {
  return JSON.stringify({ ...output, theme: undefined });
}

describe.each(OPERATIONS)('$name theme sources', ({ spec, run }) => {
  it('falls back from an invalid option leaf to the host and reports it once with its viewport', () => {
    const diagnostics: DesignDiagnostic[] = [];
    const options = { ...VIEWPORT, theme: BAD_OPTION, hostTheme: HOST };
    const before = structuredClone({ spec, options });

    const { output, viewport } = run(spec, {
      ...options,
      onDiagnostic: (diagnostic) => diagnostics.push(diagnostic),
    });
    const control = run(spec, { ...VIEWPORT, theme: CONTROL_OPTION, hostTheme: HOST }).output;

    const issues = themeIssues(diagnostics);
    expect(issues).toEqual([{ ...ISSUE, viewport, message: expect.stringMatching(/\S/) }]);
    expect(viewport.width).toBeGreaterThan(0);
    expect(viewport.height).toBeGreaterThan(0);
    const theme = (output as { theme: ReturnType<typeof resolveTheme> }).theme;
    expect(theme.chrome.title.fontSize).toBe(32);
    expect(theme.colors.text).toBe('#204060');
    expect(withoutTheme(output)).toBe(withoutTheme(control));
    expect(nonFinite(output)).toEqual(nonFinite(control));
    expect({ spec, options }).toEqual(before);
  });

  it('keeps a valid spec size above the host when the option leaf is dropped, in dark mode', () => {
    const diagnostics: DesignDiagnostic[] = [];
    const authored = { ...spec, theme: { fonts: { sizes: { title: 28 } } } };
    const { output } = run(authored, {
      ...VIEWPORT,
      darkMode: true,
      theme: BAD_OPTION,
      hostTheme: HOST,
      onDiagnostic: (diagnostic) => diagnostics.push(diagnostic),
    });
    const theme = (output as { theme: ReturnType<typeof resolveTheme> }).theme;
    expect(theme.chrome.title.fontSize).toBe(28);
    expect(theme.isDark).toBe(true);
    expect(themeIssues(diagnostics).map(({ path }) => path)).toEqual([ISSUE.path]);
  });

  it('layers built-ins, host, spec and option from low to high priority', () => {
    const authored = { ...spec, theme: { fonts: { sizes: { title: 28 } } } };
    const title = (options: CompileOptions, input = authored) =>
      (run(input, options).output as { theme: ReturnType<typeof resolveTheme> }).theme.chrome.title
        .fontSize;
    expect(title({ ...VIEWPORT, hostTheme: HOST }, spec)).toBe(32);
    expect(title({ ...VIEWPORT, hostTheme: HOST })).toBe(28);
    expect(
      title({ ...VIEWPORT, hostTheme: HOST, theme: { fonts: { sizes: { title: 33 } } } }),
    ).toBe(33);
  });

  it('reports a malformed host snapshot at its own source and uses the built-in default', () => {
    const diagnostics: DesignDiagnostic[] = [];
    const { output } = run(spec, {
      ...VIEWPORT,
      hostTheme: ['32px'] as unknown as CompileOptions['hostTheme'],
      onDiagnostic: (diagnostic) => diagnostics.push(diagnostic),
    });
    const plain = run(spec, VIEWPORT).output;
    expect(themeIssues(diagnostics).map(({ path }) => path)).toEqual(['/hostTheme']);
    expect(withoutTheme(output)).toBe(withoutTheme(plain));
  });
});

describe('theme warning sinks', () => {
  const bar = fixture('comparison/bar-basic');

  afterEach(() => vi.restoreAllMocks());

  it('sends the warning to onWarn, with its path, only without a structured listener', () => {
    const warnings: string[] = [];
    compileChart(bar, { ...VIEWPORT, theme: BAD_OPTION, onWarn: (w) => warnings.push(w) });
    expect(warnings.filter((w) => w.includes('/options/theme/'))).toEqual([
      expect.stringContaining('/options/theme/fonts/sizes/title'),
    ]);

    const both: string[] = [];
    const diagnostics: DesignDiagnostic[] = [];
    compileChart(bar, {
      ...VIEWPORT,
      theme: BAD_OPTION,
      onWarn: (w) => both.push(w),
      onDiagnostic: (d) => diagnostics.push(d),
    });
    expect(both.filter((w) => w.includes('/options/theme/'))).toEqual([]);
    expect(themeIssues(diagnostics)).toHaveLength(1);
  });

  it('ignores malformed sinks and still returns the same fallback and valid siblings', () => {
    const warnings: string[] = [];
    const theme = compileChart(bar, { ...VIEWPORT, theme: CONTROL_OPTION }).theme;
    for (const sinks of [
      { onDiagnostic: false, onWarn: 'warn' },
      { onDiagnostic: 'log', onWarn: (message: string) => warnings.push(message) },
    ]) {
      const result = compileChart(bar, {
        ...VIEWPORT,
        theme: BAD_OPTION,
        ...sinks,
      } as unknown as CompileOptions);
      expect(result.theme).toEqual(theme);
    }
    expect(warnings).toEqual([expect.stringContaining('/options/theme/fonts/sizes/title')]);
  });

  it('writes nothing to the console without a sink', () => {
    const calls = (['warn', 'error', 'log', 'info'] as const).map((method) =>
      vi.spyOn(console, method).mockImplementation(() => {}),
    );
    const layout = compileChart(bar, { ...VIEWPORT, theme: BAD_OPTION, hostTheme: HOST });
    expect(layout.theme.chrome.title.fontSize).toBe(32);
    for (const call of calls) expect(call).not.toHaveBeenCalled();
  });
});

describe('rejected operations', () => {
  it('report no theme fallback when the spec fails', () => {
    const diagnostics: DesignDiagnostic[] = [];
    const onDiagnostic = (diagnostic: DesignDiagnostic) => diagnostics.push(diagnostic);
    expect(() =>
      compileChart({ mark: 'bar', data: 'rows' }, { ...VIEWPORT, theme: BAD_OPTION, onDiagnostic }),
    ).toThrow(/Invalid spec/);
    expect(
      prepareSequence(rates(), { version: 99 }, { ...VIEWPORT, theme: BAD_OPTION, onDiagnostic })
        .ok,
    ).toBe(false);
    expect(themeIssues(diagnostics)).toEqual([]);
  });
});

describe('authored themes', () => {
  it('reject a nested layer leaf at its own authored path, once', () => {
    const layer = fixture('composition/layer-bars-rule') as { layer: Spec[] };
    const spec = {
      ...layer,
      layer: layer.layer.map((leaf, index) =>
        index === 1 ? { ...leaf, theme: { fonts: { sizes: { title: 'big' } } } } : leaf,
      ),
    };
    const errors = validateSpec(spec).errors.filter(({ path }) => path.includes('/theme'));
    expect(errors).toEqual([
      expect.objectContaining({ code: 'INVALID_VALUE', path: '/layer/1/theme/fonts/sizes/title' }),
    ]);
    expect(() => compileLayer(as(spec), VIEWPORT)).toThrow('/layer/1/theme/fonts/sizes/title');
  });
});

describe('mode resolution', () => {
  const theme: ThemeConfig = { colors: { categorical: ['#aa3300', '#0033aa', '#118833'] } };
  const dark = { ...VIEWPORT, darkMode: true, theme };

  it.each([
    ['graph', fixture('flow/graph-basic'), (spec: Spec) => compileGraph(spec, dark)],
    ['tile map', fixture('maps/tile-basic'), (spec: Spec) => compileTileMap(spec, dark)],
    ['bar list', fixture('comparison/barlist-groups'), (spec: Spec) => compileBarList(spec, dark)],
    [
      'race',
      fixture('change-over-time/race'),
      (spec: Spec) => layoutRace(prepareRace(spec, { theme }), dark),
    ],
  ])('adapts the %s theme for dark mode exactly once', (_, spec, compile) => {
    const expected = adaptTheme(
      resolveTheme(mergeThemeConfig(spec.theme as ThemeConfig | undefined, theme)),
    );
    expect(compile(spec).theme).toEqual(expected);
  });
});

describe('race colors', () => {
  const race = fixture('change-over-time/race');
  const palette = ['#aa3300', '#0033aa', '#118833'];
  const theme: ThemeConfig = { colors: { categorical: palette } };

  it('assigns prepared frame colors from the option palette', () => {
    const model = prepareRace(race, { theme });
    const colors = raceFrameAt(model, 0).items.map(({ color }) => color);
    expect(colors.length).toBeGreaterThan(0);
    expect(colors.every((color) => palette.includes(color))).toBe(true);
  });

  it('resolves slots against the active palette when the layout palette length changes', () => {
    const model = prepareRace(race, {});
    const layout = layoutRace(model, { ...VIEWPORT, theme });
    const frame = raceFrameAt(model, 0);
    expect(layout.colors.every((color) => palette.includes(color))).toBe(true);
    const geometry = JSON.stringify(raceGeometryAt(model, layout, 0));
    for (const color of new Set(frame.items.map(({ color }) => color)))
      if (!palette.includes(color)) expect(geometry).not.toContain(`"${color}"`);
  });
});
