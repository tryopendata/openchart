/// <reference types="vite/client" />
import type { ChartSpec, VizSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import {
  compileBarList,
  compileChart,
  compileGeoMap,
  compileGraph,
  compileLayer,
  compileSankey,
  compileTable,
  compileTileMap,
} from '../../../packages/engine/src/compile';
import { validateSpec } from '../../../packages/engine/src/compiler/validate';
import { migrateSpecV8 } from '../../../packages/engine/src/migration/v8';
import { migrateSpecV9 } from '../../../packages/engine/src/migration/v9';
import { layoutRace } from '../../../packages/engine/src/race/layout';
import { prepareRace } from '../../../packages/engine/src/race/prepare';

const modules = import.meta.glob('../**/*.{stories,layouts}.tsx', { eager: true }) as Record<
  string,
  { __authoredValues: Record<string, unknown> }
>;
const fixtures: Array<{ name: string; spec: VizSpec }> = [];
const seen = new Set<object>();
function collect(value: unknown, name: string) {
  if (!value || typeof value !== 'object' || seen.has(value)) return;
  seen.add(value);
  const record = value as Record<string, unknown>;
  if (
    Array.isArray(record.layer) ||
    ((record.data || record.type === 'graph' || record.type === 'map') &&
      ((record.mark && record.encoding) ||
        ['table', 'graph', 'sankey', 'map', 'barlist', 'tilemap', 'race'].includes(
          String(record.type),
        )))
  ) {
    fixtures.push({ name, spec: value as VizSpec });
    return;
  }
  for (const [key, child] of Object.entries(record)) collect(child, `${name}.${key}`);
}
for (const [file, module] of Object.entries(modules)) collect(module.__authoredValues, file);

function compile(spec: VizSpec, width: number) {
  const options = { width, height: 400, onWarn: () => {} };
  if ('layer' in spec) return compileLayer(spec, options);
  if ('type' in spec && spec.type === 'race') {
    return layoutRace(prepareRace(spec, { onWarn: () => {} }), options);
  }
  if ('mark' in spec) return compileChart(spec, options);
  switch (spec.type) {
    case 'table':
      return compileTable(spec, options);
    case 'graph':
      return compileGraph(spec, options);
    case 'sankey':
      return compileSankey(spec, options);
    case 'map':
      return compileGeoMap(spec, options);
    case 'barlist':
      return compileBarList(spec, options);
    case 'tilemap':
      return compileTileMap(spec, options);
  }
}

describe('authored example v8 migration compatibility', () => {
  it('discovers examples across the gallery and testing stories', () => {
    expect(fixtures.length).toBeGreaterThan(100);
    // Every spec kind is collected from both folders, layouts files included,
    // along with specs nested inside authored containers.
    const kind = (spec: VizSpec): string => {
      if ('layer' in spec) return 'layer';
      const type = (spec as { type?: string }).type;
      return type && type !== 'chart' ? type : 'mark';
    };
    const folders: Record<string, Set<string>> = {};
    for (const { name, spec } of fixtures)
      (folders[kind(spec)] ??= new Set()).add(name.split('/')[1]);
    for (const [specKind, found] of Object.entries(folders))
      expect([...found].filter((folder) => folder !== 'charts').sort(), specKind).toEqual([
        'gallery',
        'testing',
      ]);
    expect(Object.keys(folders).sort()).toEqual([
      'barlist',
      'graph',
      'layer',
      'map',
      'mark',
      'race',
      'sankey',
      'table',
      'tilemap',
    ]);
    const names = fixtures.map(({ name }) => name);
    expect(names).toEqual(
      expect.arrayContaining([
        '../gallery/dashboards.layouts.tsx.saasAccountsSpec',
        '../gallery/motion-compare.stories.tsx.dashboard.0',
      ]),
    );
  });
  for (const { name, spec } of fixtures) {
    it(name, () => {
      const before = JSON.stringify(spec);
      const { spec: migrated } = migrateSpecV8(spec);
      expect(migrateSpecV8(migrated)).toEqual({ spec: migrated, repairs: [] });
      expect(JSON.stringify(spec)).toBe(before);
      for (const width of [390, 1280]) {
        // v9 deliberately retunes placement. Migration preserves authored styles,
        // not pixel geometry; every collected legacy example must still compile.
        const result = compile(migrated, width);
        expect(result).toBeDefined();
        expect(JSON.stringify(result)).toBe(JSON.stringify(compile(migrated, width)));
      }
    });
  }
});

describe('v9 distribution credits', () => {
  for (const key of ['histogramSpec', 'densitySpec']) {
    it(key, () => {
      const current = modules['../gallery/charts-scatter-distribution.stories.tsx']
        .__authoredValues[key] as ChartSpec;
      const { chrome, ...fields } = current;
      expect(chrome).toEqual({ source: 'Illustrative data' });
      const original = { ...fields, source: 'Illustrative data' };
      const report = migrateSpecV9(original);
      expect(report.spec).toEqual(current);
      expect(report.errors).toEqual([]);
      expect(report.valid).toBe(true);
      expect(report.repairs.map(({ path }) => path).sort()).toEqual([
        '/chrome',
        '/chrome/source',
        '/source',
      ]);
      const chart = compileChart(report.spec, { width: 680, height: 420 });
      expect(chart.chrome.source?.text).toBe(original.source);
      expect(validateSpec(original).errors.map(({ path }) => path)).toEqual(['/source']);
    });
  }
});
