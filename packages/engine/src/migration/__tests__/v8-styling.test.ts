/** v8 styling that migration keeps through authored fields, and what default promotion can still move. */
import {
  adaptTheme,
  type ChartSpec,
  type GeoMapSpec,
  type RectMark,
  type ResolvedTheme,
  resolveTheme,
  type ThemeConfig,
} from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
// Review-only candidate for the pending v10 defaults (Schibsted 700 title, 15px subtitle,
// 13px ticks, palette A). Importing it keeps this list in step with the candidate.
import { publicationTheme } from '../../../../../scripts/verification/live/publication.mjs';
import { compileChart, compileGeoMap } from '../../compile';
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
    y: { field: 'value', type: 'quantitative' },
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

/** Flatten resolved leaves so two themes can be compared by path. */
function leaves(value: unknown, prefix = ''): Record<string, unknown> {
  if (value === null || typeof value !== 'object') return { [prefix]: value };
  return Object.assign(
    {},
    ...Object.entries(value).map(([key, child]) =>
      leaves(child, prefix ? `${prefix}.${key}` : key),
    ),
  );
}

/**
 * Resolved leaves that migrated v8 specs still take from the library defaults.
 * Each currently equals its released v8 value only because the default has not
 * moved; promoting the candidate changes it unless migration or the upgrade
 * recipe pins it first. Leaves migration already pins (sizes, gaps, the stroke
 * and fill palettes) are absent, so they hold through promotion.
 */
const UNPINNED_FOR_PROMOTION = [
  'chrome.eyebrow.color',
  'chrome.title.fontFamily',
  'chrome.title.fontWeight',
  'colors.sequential.blue.0',
  'colors.sequential.blue.1',
  'colors.sequential.blue.2',
  'colors.sequential.blue.3',
  'colors.sequential.blue.4',
  'colors.sequential.blue.5',
];

describe('pending default promotion', () => {
  const promoted = (mode: boolean) =>
    resolveTheme(publicationTheme(mode) as ThemeConfig) as unknown as Parameters<
      typeof resolveTheme
    >[1];
  const theme = (spec: unknown, base?: Parameters<typeof resolveTheme>[1]): ResolvedTheme =>
    resolveTheme((spec as { theme?: ThemeConfig }).theme, base);

  it.each([
    ['bar', ranking],
    ['map', map],
  ] as const)('names every v8 %s value a promotion would still move', (_, spec) => {
    const migrated = migrateSpecV8(spec).spec;
    const today = leaves(theme(migrated));
    const after = leaves(theme(migrated, promoted(false)));
    const moved = Object.keys({ ...today, ...after })
      .filter((path) => !path.startsWith('_') && today[path] !== after[path])
      .sort();
    expect(moved).toEqual(UNPINNED_FOR_PROMOTION);
  });
});
