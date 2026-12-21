/** v8 styling that migration keeps through authored fields, including the typography and sequential palette. */
import {
  adaptTheme,
  type ChartSpec,
  type GeoMapSpec,
  type RectMark,
  resolveTheme,
  type ThemeConfig,
} from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { compileBarList, compileChart, compileGeoMap } from '../../compile';
import { migrateSpecV8 } from '../v8';

const rows = [
  { name: 'Alpha', value: 42 },
  { name: 'Beta', value: 31 },
  { name: 'Gamma', value: 18 },
];
// An automatic labeled single-series ranking, which v10 sets as a 14px value column with square ends.
const ranking = {
  mark: 'bar',
  data: rows,
  encoding: {
    x: { field: 'value', type: 'quantitative' },
    y: { field: 'name', type: 'nominal' },
  },
} as unknown as ChartSpec;
// A simple column chart, which v10 sets at 13px when every label box clears.
const columns = {
  mark: 'bar',
  data: rows,
  encoding: {
    x: { field: 'name', type: 'nominal' },
    y: { field: 'value', type: 'quantitative', scale: { domain: [0, 60] } },
  },
} as unknown as ChartSpec;

const valueLabels = (spec: ChartSpec) =>
  compileChart(spec, { width: 600, height: 400 })
    .marks.filter((mark): mark is RectMark => mark.type === 'rect')
    .map((mark) => ({
      size: mark.label?.style.fontSize,
      radius: mark.cornerRadius,
      x: mark.label && Math.round(mark.label.x),
    }));

describe('adaptive bar and column values', () => {
  it('keeps v8 value sizes and rounded ends where v10 would choose a column or larger type', () => {
    expect(valueLabels(ranking).map(({ size, radius }) => [size, radius])).toEqual([
      [14, 0],
      [14, 0],
      [14, 0],
    ]);
    const migrated = migrateSpecV8(ranking);
    expect(migrated.repairs).toContainEqual(
      expect.objectContaining({
        path: '/labels',
        from: undefined,
        to: { placement: 'adaptive' },
      }),
    );
    const v8Bars = valueLabels(migrated.spec);
    expect(v8Bars.map(({ size, radius }) => [size, radius])).toEqual([
      [11, 2],
      [11, 2],
      [11, 2],
    ]);
    // Adaptive labels sit at their own bar ends instead of one shared column.
    expect(new Set(v8Bars.map(({ x }) => x)).size).toBe(3);

    expect(valueLabels(columns).map(({ size }) => size)).toEqual([13, 13, 13]);
    expect(valueLabels(migrateSpecV8(columns).spec).map(({ size }) => size)).toEqual([10, 10, 10]);
  });

  it('merges authored and inherited label settings, and leaves opt-outs and placements alone', () => {
    const authored = { ...ranking, labels: { format: '.1f', density: 'all' } } as ChartSpec;
    expect(migrateSpecV8(authored).spec.labels).toEqual({
      format: '.1f',
      density: 'all',
      placement: 'adaptive',
    });
    for (const labels of [false, { density: 'none' }, { placement: 'column' }] as const) {
      const spec = { ...ranking, labels } as ChartSpec;
      expect(migrateSpecV8(spec).spec.labels).toEqual(labels);
    }
    const layer = { layer: [ranking], labels: { prefix: '$' } };
    expect(migrateSpecV8(layer).spec.layer[0].labels).toEqual({
      prefix: '$',
      placement: 'adaptive',
    });
  });

  it('keeps faceted bars on the omitted placement, which v10 does not change', () => {
    const faceted = {
      ...ranking,
      data: rows.flatMap((row) => [
        { ...row, panel: 'A' },
        { ...row, panel: 'B' },
      ]),
      encoding: { ...ranking.encoding, row: { field: 'panel', type: 'nominal' } },
    } as ChartSpec;
    expect(migrateSpecV8(faceted).spec).not.toHaveProperty('labels');
  });

  it('keeps the v8 value size in every column panel without moving the panels', () => {
    const spec = {
      ...columns,
      data: ['North', 'South'].flatMap((panel) => rows.map((row) => ({ ...row, panel }))),
      encoding: { ...columns.encoding, facet: { field: 'panel', type: 'nominal', columns: 2 } },
    } as ChartSpec;
    const panels = (input: ChartSpec) =>
      compileChart(input, { width: 800, height: 460 }).facet!.panels;
    const migrated = migrateSpecV8(spec).spec;
    expect(valueLabels(spec).map(({ size }) => size)).toEqual([13, 13, 13, 13, 13, 13]);
    expect(valueLabels(migrated).map(({ size }) => size)).toEqual([10, 10, 10, 10, 10, 10]);
    const areas = (input: ChartSpec) => panels(input).map((panel) => panel.area);
    const omitted = { ...migrated };
    delete omitted.labels;
    expect(areas(migrated)).toEqual(areas(omitted));
    expect(migrateSpecV8(migrated)).toEqual({ spec: migrated, repairs: [] });
  });

  it('is idempotent and never touches the caller spec', () => {
    const input = structuredClone(ranking);
    const once = migrateSpecV8(input).spec;
    expect(input).toEqual(ranking);
    expect(migrateSpecV8(once)).toEqual({ spec: once, repairs: [] });
  });
});

const map = {
  type: 'map',
  data: [{ id: 'a', value: 3 }],
  geo: {
    features: {
      type: 'Topology',
      objects: {
        places: {
          type: 'GeometryCollection',
          geometries: [
            { type: 'Polygon', id: 'a', properties: {}, arcs: [[0]] },
            { type: 'Polygon', id: 'b', properties: {}, arcs: [[1]] },
          ],
        },
      },
      arcs: [
        [
          [0, 0],
          [0, 5],
          [5, 5],
          [5, 0],
          [0, 0],
        ],
        [
          [5, 0],
          [5, 5],
          [10, 5],
          [10, 0],
          [5, 0],
        ],
      ],
    },
    projection: 'identity',
  },
  encoding: {
    key: { field: 'id', type: 'nominal' },
    color: { field: 'value', type: 'quantitative' },
  },
} as unknown as GeoMapSpec;

const hatch = (spec: GeoMapSpec, darkMode: boolean) => {
  const layout = compileGeoMap(spec, { width: 600, height: 400, darkMode });
  const missing = layout.features.find((feature) => feature.pattern);
  return { line: missing?.pattern?.line, neutral: layout.theme.colors.neutral[300] };
};

describe('map no-data hatch', () => {
  it.each([false, true])('keeps the v8 neutral 300 hatch with darkMode %s', (darkMode) => {
    const current = hatch(map, darkMode);
    const migrated = hatch(migrateSpecV8(map).spec, darkMode);
    // v8 hatched with the resolved theme's own neutral 300; v10 darkens it to 3:1.
    expect(migrated.line).toBe(migrated.neutral);
    if (!darkMode) {
      expect(migrated.line).toBe('#c9c9c9');
      expect(current.line).not.toBe(migrated.line);
    }
  });

  it('derives both halves from an authored theme and keeps an authored hatch', () => {
    const theme = { colors: { background: '#fdf6e3' } } satisfies ThemeConfig;
    const resolved = resolveTheme(theme);
    const migrated = migrateSpecV8({ ...map, theme }).spec;
    expect(migrated.theme?.colors).toMatchObject({
      mapNoDataHatch: {
        light: resolved.colors.neutral[300],
        dark: adaptTheme(resolved).colors.neutral[300],
      },
    });
    const authored = { ...map, theme: { colors: { mapNoDataHatch: '#123456' } } } as GeoMapSpec;
    expect(hatch(migrateSpecV8(authored).spec, false).line).toBe('#123456');
  });
});

describe('released typography and sequential colors', () => {
  it.each([false, true])('keeps the v8 roles with darkMode %s', (darkMode) => {
    const spec = migrateSpecV8(columns).spec;
    const { fonts, chrome, colors } = compileChart(spec, {
      width: 600,
      height: 400,
      darkMode,
    }).theme;
    expect(fonts.family).toMatch(/^"Inter Variable", Inter,/);
    expect(chrome.title.fontFamily ?? fonts.family).toBe(fonts.family);
    expect(chrome.title.fontWeight).toBe(600);
    expect(chrome.eyebrow.color).toBe('#06b6d4');
    expect(colors.sequential.blue).toEqual([
      '#deebf7',
      '#c6dbef',
      '#9ecae1',
      '#6baed6',
      '#3182bd',
      '#08519c',
    ]);
  });
  it('retains authored roles and lets callers opt into current styling', () => {
    const theme = {
      fonts: { family: 'Georgia' },
      chrome: { title: { fontWeight: 800 }, eyebrow: { color: '#443322' } },
      colors: { sequential: { blue: ['#ddd', '#111'] } },
    };
    expect(migrateSpecV8({ ...columns, theme }).spec.theme).toMatchObject(theme);
    const current = migrateSpecV8(columns, { styling: 'v9' }).spec;
    expect(current).not.toHaveProperty('theme');
    expect(compileChart(current, { width: 600, height: 400 }).theme.chrome.title).toMatchObject({
      fontFamily: expect.stringContaining('Schibsted'),
      fontWeight: 700,
    });
  });
});

describe('reference line migration', () => {
  it.each([
    ['#127341', '#127341', '#127341'],
    [{ light: '#883366', dark: '#aabbcc' }, '#883366', '#aabbcc'],
  ] as const)('preserves the shared rule ink %j for both line and name', (annotationRule, light, dark) => {
    const { spec } = migrateSpecV8({
      ...columns,
      theme: { colors: { annotationRule } },
      annotations: [{ type: 'refline' as const, y: 20, label: 'Threshold' }],
    });
    for (const darkMode of [false, true]) {
      const [line] = compileChart(spec, { width: 600, height: 400, darkMode }).annotations;
      const ink = darkMode ? dark : light;
      expect(line).toMatchObject({
        stroke: ink,
        strokeDasharray: '4 3',
        strokeWidth: 1,
        label: { text: 'Threshold', style: { fill: ink } },
      });
    }
  });

  it('leaves bar list rules solid in the axis color', () => {
    const { spec } = migrateSpecV8({
      type: 'barlist' as const,
      data: rows,
      encoding: {
        label: { field: 'name', type: 'nominal' as const },
        value: { field: 'value', type: 'quantitative' as const },
      },
      annotations: [{ type: 'refline' as const, x: 20 }],
    });
    const layout = compileBarList(spec, { width: 600, height: 400 });
    expect(layout.referenceLines).toEqual([
      expect.objectContaining({
        stroke: layout.theme.colors.axis,
        strokeWidth: 1,
        strokeDasharray: undefined,
      }),
    ]);
  });
});
