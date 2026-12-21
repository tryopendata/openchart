/// <reference types="vite/client" />
/**
 * v8 -> v9 migration parity, measured against real v8.9.1 compile output.
 *
 * Fixtures come from `bun run test:parity:capture` (scripts/capture-v8-parity.mjs):
 * every authored v8.9.1 example spec compiled by v8.9.1 at 390px and 1280px.
 * Here each spec goes through `migrateSpecV8()`, `migrateSpecV9()` and the v10 engine at the same size,
 * and both layouts are reduced by the shared `parity-signature.ts` extractor.
 *
 * Gate (RFC section 7 acceptance: "migrated v8 specs keep v8 styling; layout is
 * not promised pixel-identical"):
 * - style equals v8 except the exact additive control metadata and B1 font fixes
 *   listed below (every other flattened field compares in both directions).
 * - geometry must be identical unless a D14 layout heuristic applies. Of the D14
 *   items, only placement order, connector-crossing scoring, source-order note
 *   numbering and wrapped rich-text notes can move geometry, and all four act on
 *   text annotations (the color and refline/range size items are style, which
 *   migration materializes; token stamping is renderer-only; inferFieldType moved
 *   nothing in this corpus; the gallery `labelPlacement` rewrites only touch v9
 *   examples). So a spec without text annotations must match v8 exactly. A spec
 *   with them may move only in the categories its GEOMETRY_ALLOWLIST entry names,
 *   and the entry cites the D14 item. Entries must have text annotations and must
 *   move in every listed category, so the list cannot go stale silently.
 *
 * R14 additionally permits exact x/cx changes for composedSpecForPanel only:
 * its primary axis already used [0.8, 4], while v8 marks incorrectly used
 * [0.8, 3.9]. The approval lists every before/final pair; the numerical test
 * below requires every point and label to agree with the displayed axis.
 *
 * Integrated v10 design changes that no authored field can undo (value label
 * ink, qualifying series strokes, sankey ribbon contrast, tile maps, measured
 * category ticks) are exact pairs in migration-v8-design-changes.ts. They
 * supersede older approvals on the same path. Separate checks cover stroke
 * contrast, Sankey links, value ink and grouped labels.
 *
 * PARITY_REPORT=1 prints a summary table; PARITY_DUMP=<file> also writes every
 * fixture's v8/v9 signatures and deltas as JSON for investigation.
 */
process.env.TZ = 'UTC';

import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import type { ChartLayout } from '@opendata-ai/openchart-core';
import { adaptForLightLineStroke, contrastRatio } from '@opendata-ai/openchart-core';
import usCountiesAlbers from 'us-atlas/counties-albers-10m.json';
import usStates from 'us-atlas/states-10m.json';
import usStatesAlbers from 'us-atlas/states-albers-10m.json';
import { describe, expect, it } from 'vitest';
import worldCountries from 'world-atlas/countries-110m.json';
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
import { migrateSpecV8 } from '../../../packages/engine/src/migration/v8';
import { migrateSpecV9 } from '../../../packages/engine/src/migration/v9';
import {
  type Category,
  CORPUS_STYLE_CHANGES,
  GEOMETRY_ALLOWLIST,
  STYLE_ALLOWLIST,
} from './migration-v8-allowlists';
import {
  APPROVED_9_14_1_LAYOUT,
  APPROVED_AXIS_TITLE_LAYOUT,
  APPROVED_B3_MAP_LAYOUT,
  APPROVED_DUAL_AXIS_SHARED_PLOT,
  APPROVED_ENDPOINT_TOP_SWEEP,
  APPROVED_MAP_KEY_PLACEMENT,
  APPROVED_PRE_RFC_LAYOUT,
  APPROVED_R14_SHARED_AXIS,
  APPROVED_RFC_B1_LAYOUT,
  APPROVED_V10_CREDITS,
} from './migration-v8-approved-changes';
import { APPROVED_ARC_LAYOUT } from './migration-v8-arc-changes';
import { APPROVED_V10_ARC_LABELS } from './migration-v8-arc-labels';
import { arcLabelBreaks } from './migration-v8-arc-labels.test-support';
import { APPROVED_C7_ATTRIBUTION } from './migration-v8-attribution-changes';
import {
  APPROVED_V10_DESIGN,
  APPROVED_V10_GROUPED_VALUES,
  APPROVED_V10_SANKEY_LINKS,
  APPROVED_V10_SERIES_STROKES,
  APPROVED_V10_VALUE_LABEL_INK,
  type DesignApproval,
} from './migration-v8-design-changes';
import { APPROVED_CATEGORICAL_Y_ORDER } from './migration-v8-y-order-changes';
import {
  flatten,
  GEOMETRY_CATEGORIES,
  type Geometry,
  type Signature,
  signature,
} from './parity-signature';

interface Entry {
  name: string;
  width: number;
  spec: unknown;
  signature: Signature;
}
const capture = JSON.parse(
  gunzipSync(
    readFileSync(
      path.join(path.dirname(fileURLToPath(import.meta.url)), '__fixtures__/v8-parity.json.gz'),
    ),
  ).toString(),
) as { tag: string; commit: string; entries: Entry[]; skipped: unknown[] };

const topologies: Record<string, unknown> = {
  'us-atlas/counties-albers-10m.json': usCountiesAlbers,
  'us-atlas/states-10m.json': usStates,
  'us-atlas/states-albers-10m.json': usStatesAlbers,
  'world-atlas/countries-110m.json': worldCountries,
};
const hydrate = (value: unknown): unknown =>
  JSON.parse(JSON.stringify(value), (_key, child) =>
    child && typeof child === 'object' && typeof child.$topology === 'string'
      ? topologies[child.$topology]
      : child,
  );

// These continuous scatter fixtures compare the fitted line and every point
// against v8. Request that fit only on the comparison copy, never in migration.
const fittedScatters = new Set([
  '../gallery/charts-scatter-distribution.stories.tsx.basicScatterSpec',
  '../gallery/charts-scatter-distribution.stories.tsx.bubbleSpec',
  '../gallery/charts-scatter-distribution.stories.tsx.colorScatterSpec',
  '../gallery/charts-scatter-distribution.stories.tsx.trendScatterSpec',
  '../gallery/charts-scatter-distribution.stories.tsx.interactiveSpec',
  '../gallery/charts-scatter-distribution.stories.tsx.svgParitySpec',
  '../gallery/charts-scatter-distribution.stories.tsx.canvasParitySpec',
  '../gallery/showcase.stories.tsx.scatterSpec',
]);

// biome-ignore lint/suspicious/noExplicitAny: fixtures are untyped v8 JSON.
function compile(spec: any, { width, name }: Entry) {
  const options = { width, height: 400, onWarn: () => {} };
  if ('layer' in spec) return compileLayer(spec, options);
  if (fittedScatters.has(name)) {
    const mark = typeof spec.mark === 'string' ? { type: spec.mark } : spec.mark;
    return compileChart({ ...spec, mark: { trendline: true, ...mark } }, options);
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
  throw new Error(`Unknown spec kind for ${JSON.stringify(Object.keys(spec))}`);
}

interface StyleDiff {
  path: string;
  v8: unknown;
  v9: unknown;
}
function styleDiff(v8: Signature['style'], v9: Signature['style']): StyleDiff[] {
  // v8 selected the first sequential ramp; the new key records that same choice.
  const theme = v8.theme;
  if (!theme || typeof theme !== 'object' || !('colors' in theme))
    throw new Error('Fixture theme colors are missing');
  const colors = theme.colors;
  if (!colors || typeof colors !== 'object' || !('sequential' in colors))
    throw new Error('Fixture sequential ramps are missing');
  const sequential = colors.sequential;
  if (!sequential || typeof sequential !== 'object' || Array.isArray(sequential))
    throw new Error('Fixture sequential ramps must be a record');
  const before = { 'theme.colors.defaultSequential': Object.keys(sequential)[0], ...flatten(v8) };
  const after = flatten(v9);
  const diffs: StyleDiff[] = [];
  for (const [path, value] of Object.entries(before))
    if (!(path in after) || after[path] !== value) diffs.push({ path, v8: value, v9: after[path] });
  for (const [path, value] of Object.entries(after))
    if (!(path in before)) diffs.push({ path, v8: undefined, v9: value });
  return diffs;
}

it('derives additive ramp metadata from the fixture palette order', () => {
  const sequential = { green: ['#0f0'], blue: ['#00f'] };
  expect(
    styleDiff(
      { theme: { colors: { sequential } } },
      { theme: { colors: { sequential, defaultSequential: 'green' } } },
    ),
  ).toEqual([]);
});

interface CategoryDelta {
  /** Largest absolute px difference over numeric values present on both sides. */
  maxAbs: number;
  /** Values added, removed, or changed in kind or text (tick labels, note text). */
  structural: number;
}
function geometryDelta(v8: Geometry, v9: Geometry) {
  const out: Record<string, CategoryDelta> = {};
  for (const category of GEOMETRY_CATEGORIES) {
    const before = v8[category] ?? {};
    const after = v9[category] ?? {};
    const delta = { maxAbs: 0, structural: 0 };
    for (const path of new Set([...Object.keys(before), ...Object.keys(after)])) {
      const a = before[path];
      const b = after[path];
      if (typeof a === 'number' && typeof b === 'number')
        delta.maxAbs = Math.max(delta.maxAbs, Math.round(Math.abs(a - b) * 100) / 100);
      else if (a !== b) delta.structural++;
    }
    out[category] = delta;
  }
  return out;
}

// These are additive resolved metadata, not a license to change existing style.
const ENDPOINT_CONTROL_METADATA: Record<string, number> = {
  'theme.fonts.sizes.endpointLabel': 13,
  'theme.fonts.sizes.endpointValue': 12,
  'theme.spacing.endpointEntryGap': 6,
  'theme.spacing.endpointValueGap': 4,
  'theme.spacing.endpointColumnGap': 18,
};
const VALUE_FONT_PATH = /^marks(?:\.facet\[[^\]]+\])?\.\d+\.label\.style\.fontFamily$/;
const VALUE_FONT_REASON =
  'B1: bar/column, dot and range value labels follow the resolved theme font instead of hardcoded system-ui; pie already did so.';
function sanctionedValueFontChange(diff: StyleDiff, next: Signature | undefined): boolean {
  if (
    !next ||
    !VALUE_FONT_PATH.test(diff.path) ||
    diff.v8 !== 'system-ui, -apple-system, sans-serif'
  )
    return false;
  const fields = flatten(next.style);
  const mark = diff.path.slice(0, -'.label.style.fontFamily'.length);
  return (
    ['rect', 'point'].includes(String(fields[`${mark}.type`])) &&
    diff.v9 === fields['theme.fonts.family']
  );
}
const sanctionedEndpointPrecisionChange = (diff: StyleDiff) => {
  if (
    !/^endpointLabels\.(entries|leading)\.\d+\.value$/.test(diff.path) ||
    typeof diff.v8 !== 'string' ||
    typeof diff.v9 !== 'string'
  )
    return false;
  if (!/^[+−-]?\d+(?:\.\d+)?$/.test(diff.v8) || !/^[+−-]?\d+(?:\.\d+)?$/.test(diff.v9))
    return false;
  const trimPrecision = (value: string) =>
    value.includes('.') ? value.replace(/0+$/, '').replace(/\.$/, '') : value;
  return trimPrecision(diff.v8) === trimPrecision(diff.v9);
};
const additiveEndpointMetadata = (diff: StyleDiff) =>
  diff.v8 === undefined &&
  Object.hasOwn(ENDPOINT_CONTROL_METADATA, diff.path) &&
  diff.v9 === ENDPOINT_CONTROL_METADATA[diff.path];

const additiveV8ScaffoldingMetadata = (
  diff: StyleDiff,
  next: Signature | undefined,
  isMap: boolean,
) => {
  if (diff.v8 !== undefined || !next) return false;
  const fields = flatten(next.style);
  if (diff.path === 'theme.colors.gridlineZero') return diff.v9 === fields['theme.colors.gridline'];
  // Released v8 hatched missing regions with neutral 300; migration now names that paint.
  if (diff.path === 'theme.colors.mapNoDataHatch')
    return isMap && diff.v9 === fields['theme.colors.neutral.300'];
  return (
    (diff.path === 'theme.colors.mapInteriorBorder' &&
      diff.v9 === (isMap ? 'rgba(0,0,0,0.25)' : 'rgba(0,0,0,0.14)')) ||
    (diff.path === 'theme.colors.mapOutlineBorder' &&
      diff.v9 === (isMap ? 'rgba(0,0,0,0.55)' : 'rgba(0,0,0,0.40)'))
  );
};

/** Bar list rows gained a stable key (the label value) for update transitions. */
const additiveBarListRowKey = (diff: StyleDiff, next: Signature | undefined) => {
  if (diff.v8 !== null || typeof diff.v9 !== 'string' || !next) return false;
  const match = /^(marks\.\d+)\.key$/.exec(diff.path);
  return !!match && flatten(next.style)[`${match[1]}.type`] === 'barlist-row';
};

/** The pooled "Other" pie slice keys on its own row (#160) instead of an empty label. */
const pooledOtherSliceKey = (diff: StyleDiff, next: Signature | undefined) => {
  if (diff.v8 !== '' || diff.v9 !== 'Other' || !next) return false;
  const match = /^(marks\.\d+)\.key$/.exec(diff.path);
  return !!match && flatten(next.style)[`${match[1]}.type`] === 'arc';
};

const underPrefix = (path: string, prefix: string) =>
  path === prefix || path.startsWith(`${prefix}.`);

/** Whether any spec level (root, layer, override) authors a text annotation. */
function hasTextAnnotation(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false;
  const record = value as Record<string, unknown>;
  if (
    Array.isArray(record.annotations) &&
    record.annotations.some((annotation) => (annotation as { type?: string })?.type === 'text')
  )
    return true;
  return Object.values(record).some(hasTextAnnotation);
}

const results = capture.entries.map((entry) => {
  const v8 = migrateSpecV8(hydrate(entry.spec));
  const { spec: migrated } = migrateSpecV9(v8.spec);
  let v9: Signature | undefined;
  let error: string | undefined;
  try {
    const layout = compile(migrated, entry);
    // v8 reserved slot zero even for an empty color guide. Compare the same
    // geometry and sizes in their original slots without reviving an empty SVG key.
    v9 = signature(
      'legends' in layout &&
        'legend' in layout &&
        'entries' in layout.legend &&
        !layout.legend.entries.length &&
        !layout.legends.some((key) => key.type === 'categorical')
        ? { ...layout, legends: [layout.legend, ...layout.legends] }
        : layout,
    );
  } catch (caught) {
    error = (caught as Error).message;
  }
  return {
    ...entry,
    migrated,
    v9,
    error,
    style: v9 ? styleDiff(entry.signature.style, v9.style) : [],
    geometry: v9 ? geometryDelta(entry.signature.geometry, v9.geometry) : undefined,
  };
});
type Result = (typeof results)[number];
const keyOf = (result: Result) => `${result.name} @${result.width}`;
/** Every exact geometry approval, in no particular order: any matching pair passes. */
const sizeKeyPlacement: typeof APPROVED_C7_ATTRIBUTION = {
  '../gallery/showcase.stories.tsx.scatterSpec @1280': {
    style: {},
    reason: 'The size key shares the right gutter above the bottom-aligned color legend.',
    changes: { legend: { 'legends.1.bounds.y': [289.2, 87.2] } },
  },
};
const GEOMETRY_APPROVALS = [
  sizeKeyPlacement,
  APPROVED_ARC_LAYOUT,
  APPROVED_C7_ATTRIBUTION,
  APPROVED_CATEGORICAL_Y_ORDER,
  APPROVED_B3_MAP_LAYOUT,
  APPROVED_PRE_RFC_LAYOUT,
  APPROVED_R14_SHARED_AXIS,
  APPROVED_DUAL_AXIS_SHARED_PLOT,
  APPROVED_RFC_B1_LAYOUT,
  APPROVED_MAP_KEY_PLACEMENT,
  APPROVED_AXIS_TITLE_LAYOUT,
  APPROVED_ENDPOINT_TOP_SWEEP,
  APPROVED_9_14_1_LAYOUT,
  APPROVED_V10_CREDITS,
  ...APPROVED_V10_DESIGN.map(({ approvals }) => approvals),
];
/**
 * Exact style approvals; a later table wins on the same path. Among the v10
 * design tables the earliest wins, as in the exact before/after checks below.
 */
const STYLE_APPROVALS = [
  APPROVED_MAP_KEY_PLACEMENT,
  APPROVED_B3_MAP_LAYOUT,
  APPROVED_C7_ATTRIBUTION,
  APPROVED_CATEGORICAL_Y_ORDER,
  APPROVED_9_14_1_LAYOUT,
  APPROVED_V10_CREDITS,
  ...APPROVED_V10_DESIGN.map(({ approvals }) => approvals).reverse(),
];

/** Style differences no allowlist, corpus rule or exact approval explains. */
function unapprovedStyle(result: Result): StyleDiff[] {
  const allowed = STYLE_ALLOWLIST[result.name]?.style ?? [];
  const approvedStyle: Record<string, [unknown, unknown]> = Object.assign(
    {},
    ...STYLE_APPROVALS.map((table) => table[keyOf(result)]?.style),
  );
  return result.style.filter(
    (diff) =>
      !allowed.some((prefix) => underPrefix(diff.path, prefix)) &&
      !CORPUS_STYLE_CHANGES.some(({ pattern }) => pattern.test(diff.path)) &&
      !(diff.path === 'theme.colors.muted' && diff.v8 === undefined) &&
      // Text annotations no longer resolve an unset opacity to 1 (#173);
      // unset and 1 render identically.
      !(/^annotations\.[^.]+\.opacity$/.test(diff.path) && diff.v8 === 1 && diff.v9 == null) &&
      !additiveEndpointMetadata(diff) &&
      !additiveBarListRowKey(diff, result.v9) &&
      !pooledOtherSliceKey(diff, result.v9) &&
      !additiveV8ScaffoldingMetadata(
        diff,
        result.v9,
        (result.spec as { type?: string }).type === 'map',
      ) &&
      !sanctionedValueFontChange(diff, result.v9) &&
      !sanctionedEndpointPrecisionChange(diff) &&
      !Object.entries(approvedStyle).some(
        ([path, pair]) => path === diff.path && pair[0] === diff.v8 && pair[1] === diff.v9,
      ),
  );
}

/** Geometry paths outside allowlisted categories that no exact approval explains. */
function unapprovedGeometry(result: Result): Record<string, unknown> {
  const allowed = new Set([
    ...(GEOMETRY_ALLOWLIST[result.name]?.categories ?? []),
    ...(STYLE_ALLOWLIST[result.name]?.geometry ?? []),
  ]);
  const approved = GEOMETRY_APPROVALS.map((table) => table[keyOf(result)]);
  const unexpected: Record<string, unknown> = {};
  for (const [category, delta] of Object.entries(result.geometry ?? {})) {
    if (allowed.has(category as Category) || (!delta.maxAbs && !delta.structural)) continue;
    const before = result.signature.geometry[category];
    const after = result.v9!.geometry[category];
    for (const path of new Set([...Object.keys(before), ...Object.keys(after)])) {
      if (before[path] === after[path]) continue;
      const matches = approved.some((approval) => {
        const pair = approval?.changes[category]?.[path];
        return pair && pair[0] === before[path] && pair[1] === after[path];
      });
      if (!matches) {
        unexpected[`${category}.${path}`] = { before: before[path], after: after[path] };
      }
    }
  }
  return unexpected;
}

const moved = (result: (typeof results)[number]) =>
  Object.values(result.geometry ?? {}).some((delta) => delta.maxAbs > 0 || delta.structural > 0);

if (process.env.PARITY_REPORT) {
  const rows = GEOMETRY_CATEGORIES.map((category) => {
    const deltas = results.map((result) => result.geometry?.[category]);
    return {
      category,
      fixturesMoved: deltas.filter((delta) => delta && (delta.maxAbs > 0 || delta.structural > 0))
        .length,
      maxAbsPx: Math.max(0, ...deltas.map((delta) => delta?.maxAbs ?? 0)),
      structural: deltas.reduce((sum, delta) => sum + (delta?.structural ?? 0), 0),
    };
  });
  console.log(
    `v8 parity vs ${capture.tag} (${capture.commit.slice(0, 8)}): ${results.length} fixtures, ` +
      `${results.filter((result) => result.error).length} v9 compile errors, ` +
      `${results.filter((result) => result.style.length).length} with style mismatches, ` +
      `${results.filter(moved).length} with geometry diffs, ${capture.skipped.length} skipped at capture`,
  );
  console.table(rows);
  if (process.env.PARITY_DUMP)
    writeFileSync(process.env.PARITY_DUMP, JSON.stringify(results, null, 1));
}

describe(`v8 migration parity against ${capture.tag}`, () => {
  it('has a v8 corpus', () => {
    expect(new Date(0).getTimezoneOffset()).toBe(0);
    expect(new Set(capture.entries.map((entry) => entry.name)).size).toBeGreaterThan(200);
  });

  it('adds only released endpoint control values and narrowly scoped B1 value fonts', () => {
    expect(VALUE_FONT_REASON).toContain('B1');
    for (const result of results) {
      if (!result.v9) continue;
      const fields = flatten(result.v9.style);
      for (const [path, value] of Object.entries(ENDPOINT_CONTROL_METADATA))
        expect(fields[path]).toBe(value);
    }
    expect(
      results.some((result) =>
        result.style.some((diff) => sanctionedValueFontChange(diff, result.v9)),
      ),
    ).toBe(true);
  });

  it('allowlist only names text-annotated fixtures that move in every listed category', () => {
    const stale = Object.entries(GEOMETRY_ALLOWLIST).flatMap(([name, { categories }]) => {
      const mine = results.filter((result) => result.name === name);
      if (!mine.length) return [`${name}: no such fixture`];
      if (!hasTextAnnotation(mine[0].spec))
        return [`${name}: no text annotations, D14 cannot apply`];
      return categories
        .filter((category) =>
          mine.every(({ geometry }) => {
            const delta = geometry?.[category];
            return !delta || (delta.maxAbs === 0 && delta.structural === 0);
          }),
        )
        .map((category) => `${name}: ${category} never moves`);
    });
    expect(stale).toEqual([]);
  });

  it.each([
    '../gallery/charts-pie-donut.stories.tsx.interactiveSpec',
    '../testing/fixtures-parliament.stories.tsx.euSpec',
  ])('the two-row legend on %s fits the phone frame after migration', (name) => {
    const result = results.find((entry) => entry.name === name && entry.width === 390)!;
    const legend = result.v9!.geometry.legend;
    const left = Number(legend['legends.0.bounds.x']);
    const right = left + Number(legend['legends.0.bounds.width']);
    expect([left, right]).toEqual([16, result.width]);
    const rows = Object.entries(legend)
      .filter(([path]) => /^legends\.0\.entry\.\d+\.y$/.test(path))
      .map(([, y]) => y);
    expect(new Set(rows).size).toBe(2);
  });

  it('R14 composed GDP points and labels agree with their displayed quantitative axis', () => {
    for (const width of [390, 1280]) {
      const entry = capture.entries.find(
        (entry) =>
          entry.name === '../gallery/charts-building-blocks.stories.tsx.composedSpecForPanel' &&
          entry.width === width,
      )!;
      const migrated = migrateSpecV8(entry.spec).spec;
      const layout = compileLayer(migrated as Parameters<typeof compileLayer>[0], {
        width,
        height: 400,
        onWarn: () => {},
      });
      const ticks = layout.axes.x!.ticks;
      expect(ticks.length).toBeGreaterThanOrEqual(2);
      const first = ticks[0],
        last = ticks[ticks.length - 1];
      const position = (value: number) =>
        first.position +
        ((value - Number(first.value)) / (Number(last.value) - Number(first.value))) *
          (last.position - first.position);
      expect(layout.xInvert?.bottomData).toBe(4);
      const dataMarks = layout.marks.filter(
        (mark) => mark.type === 'point' || mark.type === 'textMark',
      );
      expect(dataMarks).toHaveLength(20);
      for (const mark of dataMarks) {
        const actual = mark.type === 'point' ? mark.cx : mark.x;
        expect(actual, `${width}: GDP ${mark.data.gdp}`).toBeCloseTo(
          position(Number(mark.data.gdp)),
          8,
        );
      }
    }
  });

  it('approved geometry exceptions match every exact before/final path value', () => {
    for (const [key, approval] of [
      ...Object.entries(APPROVED_ARC_LAYOUT),
      ...Object.entries(APPROVED_C7_ATTRIBUTION),
      ...Object.entries(APPROVED_CATEGORICAL_Y_ORDER),
      ...Object.entries(APPROVED_B3_MAP_LAYOUT),
      ...Object.entries(APPROVED_PRE_RFC_LAYOUT),
      ...Object.entries(APPROVED_R14_SHARED_AXIS),
      ...Object.entries(APPROVED_DUAL_AXIS_SHARED_PLOT),
      ...Object.entries(APPROVED_RFC_B1_LAYOUT),
      ...Object.entries(APPROVED_MAP_KEY_PLACEMENT),
      ...Object.entries(APPROVED_AXIS_TITLE_LAYOUT),
      ...Object.entries(APPROVED_ENDPOINT_TOP_SWEEP),
      ...Object.entries(APPROVED_9_14_1_LAYOUT),
      ...Object.entries(APPROVED_V10_CREDITS),
      ...APPROVED_V10_DESIGN.flatMap(({ approvals }) => Object.entries(approvals)),
    ]) {
      const result = results.find((result) => `${result.name} @${result.width}` === key)!;
      expect(result, key).toBeDefined();
      expect(approval.reason.length).toBeGreaterThan(20);
      for (const [category, paths] of Object.entries(approval.changes)) {
        for (const [path, [before, after]] of Object.entries(paths)) {
          expect(
            result.signature.geometry[category][path],
            `${key} before ${category}.${path}`,
          ).toBe(before);
          // #146/#151 arc fixes and later B3/C7 reservations can supersede an older path.
          // The new approval still guards the original v8 value and final v9 value.
          // v10 design approvals supersede every older table on the same path.
          const latestPair =
            APPROVED_V10_DESIGN.map(
              ({ approvals }) => approvals[key]?.changes[category]?.[path],
            ).find(Boolean) ??
            APPROVED_9_14_1_LAYOUT[key]?.changes[category]?.[path] ??
            APPROVED_V10_CREDITS[key]?.changes[category]?.[path] ??
            APPROVED_CATEGORICAL_Y_ORDER[key]?.changes[category]?.[path] ??
            APPROVED_ARC_LAYOUT[key]?.changes[category]?.[path] ??
            APPROVED_C7_ATTRIBUTION[key]?.changes[category]?.[path] ??
            APPROVED_B3_MAP_LAYOUT[key]?.changes[category]?.[path];
          const finalAfter = latestPair ? latestPair[1] : after;
          expect(result.v9!.geometry[category][path], `${key} after ${category}.${path}`).toBe(
            finalAfter,
          );
          expect(before).not.toBe(after);
        }
      }
    }
  });

  it('v10 design approvals follow the rule each one states', () => {
    const pairs = ({ approvals }: DesignApproval) =>
      Object.entries(approvals).flatMap(([key, approval]) => {
        const result = results.find((result) => keyOf(result) === key)!;
        const fields = flatten(result.v9!.style);
        return Object.entries(approval.style).map(([path, [v8, final]]) => ({
          key,
          path,
          v8,
          final,
          fields,
        }));
      });
    const broken: string[] = [];
    const check = (
      ok: boolean,
      { key, path, v8, final }: { key: string; path: string; v8: unknown; final: unknown },
    ) => {
      if (!ok) broken.push(`${key} ${path}: ${String(v8)} -> ${String(final)}`);
    };
    // Every corpus fixture renders on a light transparent canvas, knocked out to white.
    for (const pair of pairs(APPROVED_V10_SERIES_STROKES)) {
      const final = String(pair.final);
      check(
        adaptForLightLineStroke(final) === pair.v8 && contrastRatio(final, '#ffffff') >= 3,
        pair,
      );
    }
    for (const pair of pairs(APPROVED_V10_SANKEY_LINKS)) {
      if (pair.path.endsWith('.fillOpacity')) {
        const final = Number(pair.final);
        check(
          pair.v8 === 0.5 && final > 0.5 && final <= 1 && Math.round(final * 100) % 2 === 0,
          pair,
        );
      } else check(pair.v8 === '#c9c9c9' && pair.final === pair.fields['theme.colors.axis'], pair);
    }
    for (const pair of pairs(APPROVED_V10_VALUE_LABEL_INK)) {
      const mark = pair.path.replace(/\.label\.(style\.fill|connector\.stroke)$/, '');
      const fill = String(pair.fields[`${mark}.fill`]);
      const final = String(pair.final);
      // Outside labels sit on the figure, inside labels on their bar.
      check(contrastRatio(final, '#ffffff') >= 4.5 || contrastRatio(final, fill) >= 4.5, pair);
    }
    for (const pair of pairs(APPROVED_V10_GROUPED_VALUES)) {
      const { path, v8, final, fields } = pair;
      const mark = path.replace(/\.label\..*$/, '');
      if (path.endsWith('.fontSize'))
        check(v8 === 11 && typeof final === 'number' && final >= 9 && final < 11, pair);
      else if (path.endsWith('.lineHeight')) check(v8 === 1.2 && final === 1, pair);
      // A value moved off its bar loses the inside halo and sits on the figure.
      else if (path.endsWith('.halo')) {
        const ink = String(fields[`${mark}.label.style.fill`]);
        check(
          v8 === false &&
            final === null &&
            !['#111111', '#ffffff'].includes(ink) &&
            contrastRatio(ink, '#ffffff') >= 4.5,
          pair,
        );
      } else if (path.endsWith('.fill'))
        check(contrastRatio(String(final), '#ffffff') >= 4.5, pair);
      else check(/\.label\.connector(\.|$)/.test(path) && final == null, pair);
    }
    expect(broken).toEqual([]);
  });

  it('arc labels stay on their own side, beyond the leader circle and inside the plot', () => {
    const arcs = results.filter((result) =>
      Object.entries(flatten(result.v9?.style)).some(
        ([path, value]) => /^marks\.\d+\.type$/.test(path) && value === 'arc',
      ),
    );
    expect(arcs.map(keyOf)).toEqual(
      expect.arrayContaining(Object.keys(APPROVED_V10_ARC_LABELS.approvals)),
    );
    let lines = 0;
    const broken = arcs.flatMap((result) => {
      const checked = arcLabelBreaks(compile(result.migrated, result) as ChartLayout);
      lines += checked.lines;
      return checked.broken.map((rule) => `${keyOf(result)} ${rule}`);
    });
    expect(broken).toEqual([]);
    expect([arcs.length, lines]).toEqual([36, 140]);
  });

  it('horizontal values stay on their own row and hide only the approved values', () => {
    // Values that cannot fit their own row are hidden, never led into another
    // series. At 390px the 4.1px manyRowsSpec bars leave 4.6px rows for 9px text, so
    // a value is hidden where it would cover a neighbor or run past the plot.
    const fixtures = [
      ['charts/mobile-regression', 'manyRowsSpec', 33, [3, 4, 11, 14, 20, 22, 24, 27, 29, 30], [3]],
      ['charts/mobile-regression', 'domainScoresSpec', 15, [3, 6, 10, 12], []],
      ['gallery/charts-bar-column', 'simpleBarsSpec', 10, [], []],
      ['gallery/charts-bar-column', 'stackedBarsSpec', 25, [4, 17, 22, 23], []],
      ['gallery/showcase', 'fullChromeSpec', 10, [1, 3, 5, 7, 9], []],
      ['testing/fixtures-bars', 'simpleBarSpec', 10, [1, 5, 7, 9], []],
    ] as const;
    for (const [story, id, count, mobile, desktop] of fixtures) {
      const name = `../${story}.stories.tsx.${id}`;
      for (const [width, expected] of [
        [390, mobile],
        [1280, desktop],
      ] as const) {
        const fixture = `${name} @${width}`;
        const entry = capture.entries.find(
          (entry) => entry.name === name && entry.width === width,
        )!;
        const { spec } = migrateSpecV9(migrateSpecV8(hydrate(entry.spec)).spec);
        const layout = compileChart(spec as Parameters<typeof compileChart>[0], {
          width: entry.width,
          height: 400,
          onWarn: () => {},
        });
        const marks = layout.marks.filter((mark) => mark.type === 'rect');
        expect(marks, fixture).toHaveLength(count);
        for (const [i, mark] of marks.entries()) {
          const label = mark.label!;
          expect(label.y, `${fixture} ${i} row`).toBeCloseTo(mark.y + mark.height / 2, 6);
          expect(label.connector, `${fixture} ${i} leader`).toBeUndefined();
        }
        expect(
          marks.flatMap((mark, i) => (mark.label!.visible ? [] : [i])),
          fixture,
        ).toEqual(expected);
      }
    }
  });

  it('map key corrections match exact before/after style values', () => {
    for (const [key, approval] of [
      ...Object.entries(APPROVED_MAP_KEY_PLACEMENT),
      ...Object.entries(APPROVED_C7_ATTRIBUTION),
      ...Object.entries(APPROVED_CATEGORICAL_Y_ORDER),
      ...Object.entries(APPROVED_B3_MAP_LAYOUT),
      ...Object.entries(APPROVED_9_14_1_LAYOUT),
      ...Object.entries(APPROVED_V10_CREDITS),
      ...APPROVED_V10_DESIGN.flatMap(({ approvals }) => Object.entries(approvals)),
    ]) {
      const result = results.find((result) => `${result.name} @${result.width}` === key)!;
      const before = flatten(result.signature.style);
      const after = flatten(result.v9!.style);
      for (const [path, pair] of Object.entries(approval.style)) {
        expect(before[path], `${key} before ${path}`).toBe(pair[0]);
        // A v10 design approval supersedes an older final value on the same path.
        const latest = APPROVED_V10_DESIGN.map(({ approvals }) => approvals[key]?.style[path]).find(
          Boolean,
        );
        expect(after[path], `${key} after ${path}`).toBe((latest ?? pair)[1]);
        expect(pair[0]).not.toBe(pair[1]);
      }
    }
  });

  it('style allowlist only names prefixes and categories that actually differ', () => {
    const stale = Object.entries(STYLE_ALLOWLIST).flatMap(([name, entry]) => {
      const mine = results.filter((result) => result.name === name);
      if (!mine.length) return [`${name}: no such fixture`];
      return [
        ...entry.style
          .filter((prefix) =>
            mine.every(({ style }) => !style.some((diff) => underPrefix(diff.path, prefix))),
          )
          .map((prefix) => `${name}: style ${prefix} never differs`),
        ...entry.geometry
          .filter((category) =>
            mine.every(({ geometry }) => {
              const delta = geometry?.[category];
              return !delta || (delta.maxAbs === 0 && delta.structural === 0);
            }),
          )
          .map((category) => `${name}: ${category} never moves`),
      ];
    });
    expect(stale).toEqual([]);
  });

  for (const result of results) {
    describe(`${result.name} @${result.width}`, () => {
      it('compiles after migration', () => {
        expect(result.error).toBeUndefined();
      });
      it('keeps v8 styling', () => {
        // This role was added after v8; keep every captured color compared below.
        const fields = flatten(result.v9?.style);
        expect(fields['theme.colors.muted']).toBe(fields['theme.isDark'] ? '#52525b' : '#d4d4d8');
        expect(unapprovedStyle(result)).toEqual([]);
      });
      it('keeps v8 geometry outside D14-allowlisted categories', () => {
        expect(unapprovedGeometry(result)).toEqual({});
      });
    });
  }
});
