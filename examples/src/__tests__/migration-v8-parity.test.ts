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

// biome-ignore lint/suspicious/noExplicitAny: fixtures are untyped v8 JSON.
function compile(spec: any, width: number) {
  const options = { width, height: 400, onWarn: () => {} };
  if ('layer' in spec) return compileLayer(spec, options);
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

type Category = (typeof GEOMETRY_CATEGORIES)[number];
/** Plot shrink from a taller reserved note band moves everything below the chrome. */
const NOTE_BAND: Category[] = ['area', 'chrome', 'axes', 'marks', 'annotations', 'notes'];
const NUMBERING = 'D14 source-order note numbering (RFC section 4 "Numbering (v9, D14)")';
const WRAPPED =
  'D14 wrapped rich-text notes: the subtitle gets its own note line, and the reserved ' +
  'note band (8.11 stabilization) grows, shrinking the plot (RFC section 4 "Note content")';
const PLAN_HEIGHT =
  'v9 layout plan sizes y ticks against the final plot height (v8 left the subtract-mode ' +
  'note band out and picked ticks for a taller plot: 8 ticks 16px apart at 130px) ' +
  '(RFC section 7: layout is not promised pixel-identical)';
const CURVE_TAIL =
  'curve connectors are shaped to the data point and shortened along their end tangent, ' +
  'so the tail aims at the marker (v8 shortened along the chord)';
const PLACEMENT =
  'D14 placement order and connector-crossing scoring (RFC section 4 "Placement order ' +
  'and scoring (v9, D14)")';

/**
 * Specs whose geometry moves under v9 because of a D14 heuristic (RFC section 2
 * D14; section 9 phase 5 "D14 retunes"), with the categories allowed to move.
 * Keyed by fixture name; applies to both widths.
 */
const GEOMETRY_ALLOWLIST: Record<string, { d14: string; categories: Category[] }> = {
  '../gallery/charts-scatter-distribution.stories.tsx.bubbleSpec': {
    d14: NUMBERING,
    categories: ['notes'],
  },
  '../gallery/charts-scatter-distribution.stories.tsx.colorScatterSpec': {
    d14: NUMBERING,
    categories: ['notes'],
  },
  // v9 also emits display lines for one-line notes (wrapped notes).
  '../gallery/charts-scatter-distribution.stories.tsx.trendScatterSpec': {
    d14: `${NUMBERING}; ${WRAPPED}`,
    categories: ['notes'],
  },
  '../gallery/features-annotations.stories.tsx.textAnnotationSpec': {
    d14: WRAPPED,
    categories: NOTE_BAND,
  },
  '../gallery/features-annotations.stories.tsx.ledeSpec': { d14: WRAPPED, categories: NOTE_BAND },
  // At 1280 the new candidate scoring also demotes "Straight, no arrow" to a note.
  '../gallery/features-annotations.stories.tsx.connectorsSpec': {
    d14: `${WRAPPED}; ${PLACEMENT}`,
    categories: NOTE_BAND,
  },
  '../gallery/features-annotations.stories.tsx.thinningSpec': {
    d14: `${NUMBERING}; ${PLACEMENT}`,
    categories: ['annotations', 'notes'],
  },
  '../gallery/features-annotations.stories.tsx.richTextSpec': {
    d14: CURVE_TAIL,
    categories: ['annotations'],
  },
  '../gallery/showcase.stories.tsx.scatterSpec': {
    d14: CURVE_TAIL,
    categories: ['annotations'],
  },
  '../testing/fixtures-lines.stories.tsx.lineSpec': {
    d14: PLAN_HEIGHT,
    categories: ['axes'],
  },
  '../testing/fixtures-bars.stories.tsx.tempSpec': {
    d14: PLACEMENT,
    categories: ['annotations'],
  },
};

/** Exact geometry corrections for authored arc radii and label leaders. */
const APPROVED_ARC_LAYOUT: typeof APPROVED_PRE_RFC_LAYOUT = {
  // #146 scales pixel holes with label fitting; #151 reserves left/right label columns and shifts only to avoid clipping.
  '../gallery/charts-pie-donut.stories.tsx.basicPieSpec @390': {
    reason:
      '#146 scales pixel holes with label fitting; #151 reserves left/right label columns and shifts only to avoid clipping.',
    changes: {
      labels: {
        '1.label.x': [46.23, 110.47],
        '2.label.x': [71.71, 140.31],
        '3.label.x': [125.69, 180.58],
      },
    },
  },
  // #151 anchors left labels at their leaders and reserves partial-sweep label width.
  '../gallery/charts-pie-donut.stories.tsx.basicPieSpec @1280': {
    reason: '#151 anchors left labels at their leaders and reserves partial-sweep label width.',
    changes: {
      labels: {
        '1.label.x': [464.97, 529.21],
        '2.label.x': [499.72, 568.32],
        '3.label.x': [566.21, 621.1],
      },
    },
  },
  // #146 scales pixel holes with label fitting; #151 reserves left/right label columns and shifts only to avoid clipping.
  '../gallery/charts-pie-donut.stories.tsx.donutSpec @390': {
    reason:
      '#146 scales pixel holes with label fitting; #151 reserves left/right label columns and shifts only to avoid clipping.',
    changes: {
      marks: {
        '0.innerRadius': [43.82, 57.31],
        '1.innerRadius': [43.82, 57.31],
        '2.innerRadius': [43.82, 57.31],
        '3.innerRadius': [43.82, 57.31],
        '4.innerRadius': [43.82, 57.31],
        '0.outerRadius': [73.04, 60.32],
        '1.outerRadius': [73.04, 60.32],
        '2.outerRadius': [73.04, 60.32],
        '3.outerRadius': [73.04, 60.32],
        '4.outerRadius': [73.04, 60.32],
      },
      labels: {
        '2.label.x': [31.83, 141.07],
        '3.label.x': [47.49, 126.83],
        '4.label.x': [77.52, 166.16],
        '0.label.x': [262.07, 252.05],
        '0.label.y': [181.2, 189.02],
        '1.label.x': [240.96, 234.09],
        '1.label.y': [305.02, 294.32],
        '2.label.y': [290.14, 281.67],
        '3.label.y': [205.09, 209.33],
        '4.label.y': [155.49, 167.15],
      },
    },
  },
  // #146 honors authored fractional and pixel inner radii; #151 anchors left labels at their leaders and reserves partial-sweep label width.
  '../gallery/charts-pie-donut.stories.tsx.donutSpec @1280': {
    reason:
      '#146 honors authored fractional and pixel inner radii; #151 anchors left labels at their leaders and reserves partial-sweep label width.',
    changes: {
      marks: {
        '0.innerRadius': [59.67, 70],
        '1.innerRadius': [59.67, 70],
        '2.innerRadius': [59.67, 70],
        '3.innerRadius': [59.67, 70],
        '4.innerRadius': [59.67, 70],
      },
      labels: {
        '2.label.x': [457.13, 556.9],
        '3.label.x': [467.59, 534.94],
        '4.label.x': [511.99, 595.56],
      },
    },
  },
  // #146 scales pixel holes with label fitting; #151 reserves left/right label columns and shifts only to avoid clipping.
  '../gallery/charts-pie-donut.stories.tsx.smallSliceSpec @390': {
    reason:
      '#146 scales pixel holes with label fitting; #151 reserves left/right label columns and shifts only to avoid clipping.',
    changes: {
      labels: {
        '1.label.x': [64.9, 176.6],
        '2.label.x': [55.98, 129.09],
        '3.label.x': [49.17, 126.27],
        '4.label.x': [64.38, 136.78],
        '5.label.x': [96.01, 169.12],
        '0.label.x': [279.63, 279.44],
        '0.label.y': [225.16, 225.87],
        '1.label.y': [313.83, 306.96],
        '2.label.y': [262.93, 260.42],
        '3.label.y': [214.33, 215.97],
        '4.label.y': [187.24, 191.19],
        '5.label.y': [156.44, 163.02],
      },
      marks: {
        '0.outerRadius': [73.04, 65.77],
        '1.outerRadius': [73.04, 65.77],
        '2.outerRadius': [73.04, 65.77],
        '3.outerRadius': [73.04, 65.77],
        '4.outerRadius': [73.04, 65.77],
        '5.outerRadius': [73.04, 65.77],
        '0.cx': [195, 202.04],
        '1.cx': [195, 202.04],
        '2.cx': [195, 202.04],
        '3.cx': [195, 202.04],
        '4.cx': [195, 202.04],
        '5.cx': [195, 202.04],
      },
    },
  },
  // #151 anchors left labels at their leaders and reserves partial-sweep label width.
  '../gallery/charts-pie-donut.stories.tsx.smallSliceSpec @1280': {
    reason: '#151 anchors left labels at their leaders and reserves partial-sweep label width.',
    changes: {
      labels: {
        '1.label.x': [501.25, 603.54],
        '2.label.x': [476.2, 535.45],
        '3.label.x': [468.43, 531.41],
        '4.label.x': [487.21, 546.47],
        '5.label.x': [529.82, 592.81],
      },
    },
  },
  // #146 honors authored fractional and pixel inner radii.
  '../gallery/charts-pie-donut.stories.tsx.electricity2010Spec @390': {
    reason: '#146 honors authored fractional and pixel inner radii.',
    changes: {
      marks: {
        '0.innerRadius': [65.54, 45],
        '1.innerRadius': [65.54, 45],
        '2.innerRadius': [65.54, 45],
        '3.innerRadius': [65.54, 45],
        '4.innerRadius': [65.54, 45],
        '5.innerRadius': [65.54, 45],
      },
    },
  },
  // #146 honors authored fractional and pixel inner radii.
  '../gallery/charts-pie-donut.stories.tsx.electricity2010Spec @1280': {
    reason: '#146 honors authored fractional and pixel inner radii.',
    changes: {
      marks: {
        '0.innerRadius': [64.03, 45],
        '1.innerRadius': [64.03, 45],
        '2.innerRadius': [64.03, 45],
        '3.innerRadius': [64.03, 45],
        '4.innerRadius': [64.03, 45],
        '5.innerRadius': [64.03, 45],
      },
    },
  },
  // #146 honors authored fractional and pixel inner radii.
  '../gallery/charts-pie-donut.stories.tsx.electricity2023Spec @390': {
    reason: '#146 honors authored fractional and pixel inner radii.',
    changes: {
      marks: {
        '0.innerRadius': [65.54, 45],
        '1.innerRadius': [65.54, 45],
        '2.innerRadius': [65.54, 45],
        '3.innerRadius': [65.54, 45],
        '4.innerRadius': [65.54, 45],
        '5.innerRadius': [65.54, 45],
      },
    },
  },
  // #146 honors authored fractional and pixel inner radii.
  '../gallery/charts-pie-donut.stories.tsx.electricity2023Spec @1280': {
    reason: '#146 honors authored fractional and pixel inner radii.',
    changes: {
      marks: {
        '0.innerRadius': [64.03, 45],
        '1.innerRadius': [64.03, 45],
        '2.innerRadius': [64.03, 45],
        '3.innerRadius': [64.03, 45],
        '4.innerRadius': [64.03, 45],
        '5.innerRadius': [64.03, 45],
      },
    },
  },
  // #146 scales pixel holes with label fitting; #151 reserves left/right label columns and shifts only to avoid clipping.
  '../gallery/charts-pie-donut.stories.tsx.leaderLineSpec @390': {
    reason:
      '#146 scales pixel holes with label fitting; #151 reserves left/right label columns and shifts only to avoid clipping.',
    changes: {
      labels: {
        '2.label.x': [107.88, 182.23],
        '3.label.x': [48.62, 116.94],
        '4.label.x': [31.51, 109.38],
        '5.label.x': [77.91, 133.24],
        '6.label.x': [118.73, 172.89],
        '0.label.x': [259.4, 253.1],
        '0.label.y': [131.05, 145.24],
        '1.label.x': [278.76, 270.57],
        '1.label.y': [254.89, 256.97],
        '2.label.y': [301.24, 298.79],
        '3.label.y': [249.98, 252.54],
        '4.label.y': [181.22, 190.5],
        '5.label.y': [134.81, 148.63],
        '6.label.y': [109.95, 126.2],
      },
      marks: {
        '0.outerRadius': [85.72, 76.17],
        '1.outerRadius': [85.72, 76.17],
        '2.outerRadius': [85.72, 76.17],
        '3.outerRadius': [85.72, 76.17],
        '4.outerRadius': [85.72, 76.17],
        '5.outerRadius': [85.72, 76.17],
        '6.outerRadius': [85.72, 76.17],
        '0.innerRadius': [51.43, 45.7],
        '1.innerRadius': [51.43, 45.7],
        '2.innerRadius': [51.43, 45.7],
        '3.innerRadius': [51.43, 45.7],
        '4.innerRadius': [51.43, 45.7],
        '5.innerRadius': [51.43, 45.7],
        '6.innerRadius': [51.43, 45.7],
      },
    },
  },
  // #146 honors authored fractional and pixel inner radii; #151 anchors left labels at their leaders and reserves partial-sweep label width.
  '../gallery/charts-pie-donut.stories.tsx.leaderLineSpec @1280': {
    reason:
      '#146 honors authored fractional and pixel inner radii; #151 anchors left labels at their leaders and reserves partial-sweep label width.',
    changes: {
      marks: {
        '0.innerRadius': [59.67, 55],
        '1.innerRadius': [59.67, 55],
        '2.innerRadius': [59.67, 55],
        '3.innerRadius': [59.67, 55],
        '4.innerRadius': [59.67, 55],
        '5.innerRadius': [59.67, 55],
        '6.innerRadius': [59.67, 55],
      },
      labels: {
        '2.label.x': [550.9, 623.86],
        '3.label.x': [481.47, 541.32],
        '4.label.x': [463.18, 531.77],
        '5.label.x': [513.29, 561.93],
        '6.label.x': [560.29, 612.05],
      },
    },
  },
  // #146 honors authored fractional and pixel inner radii.
  '../gallery/charts-pie-donut.stories.tsx.interactiveSpec @390': {
    reason: '#146 honors authored fractional and pixel inner radii.',
    changes: {
      marks: {
        '0.innerRadius': [52.82, 80],
        '1.innerRadius': [52.82, 80],
        '2.innerRadius': [52.82, 80],
        '3.innerRadius': [52.82, 80],
        '4.innerRadius': [52.82, 80],
      },
    },
  },
  // #146 honors authored fractional and pixel inner radii.
  '../gallery/charts-pie-donut.stories.tsx.interactiveSpec @1280': {
    reason: '#146 honors authored fractional and pixel inner radii.',
    changes: {
      marks: {
        '0.innerRadius': [54.88, 80],
        '1.innerRadius': [54.88, 80],
        '2.innerRadius': [54.88, 80],
        '3.innerRadius': [54.88, 80],
        '4.innerRadius': [54.88, 80],
      },
    },
  },
  // #146 honors authored fractional and pixel inner radii; #151 anchors left labels at their leaders and reserves partial-sweep label width.
  '../gallery/charts-pie-donut.stories.tsx.halfDonutSpec @390': {
    reason:
      '#146 honors authored fractional and pixel inner radii; #151 anchors left labels at their leaders and reserves partial-sweep label width.',
    changes: {
      marks: {
        '0.cy': [302.93, 264.89],
        '0.innerRadius': [91.29, 41.84],
        '0.outerRadius': [152.15, 76.08],
        '1.cy': [302.93, 264.89],
        '1.innerRadius': [91.29, 41.84],
        '1.outerRadius': [152.15, 76.08],
      },
      labels: {
        '0.label.x': [-0.88, 133.74],
        '0.label.y': [178.39, 195.01],
        '1.label.x': [312.93, 258.28],
        '1.label.y': [182.14, 197.02],
      },
    },
  },
  // #146 honors authored fractional and pixel inner radii; #151 anchors left labels at their leaders and reserves partial-sweep label width.
  '../gallery/charts-pie-donut.stories.tsx.halfDonutSpec @1280': {
    reason:
      '#146 honors authored fractional and pixel inner radii; #151 anchors left labels at their leaders and reserves partial-sweep label width.',
    changes: {
      marks: {
        '0.innerRadius': [119.34, 109.4],
        '1.innerRadius': [119.34, 109.4],
      },
      labels: {
        '0.label.x': [411.61, 493.3],
      },
    },
  },
  // #146 honors authored fractional and pixel inner radii.
  '../gallery/dashboards.layouts.tsx.opsStatusSpec @390': {
    reason: '#146 honors authored fractional and pixel inner radii.',
    changes: {
      marks: {
        '0.innerRadius': [77.41, 55],
        '1.innerRadius': [77.41, 55],
        '2.innerRadius': [77.41, 55],
      },
    },
  },
  // #146 honors authored fractional and pixel inner radii.
  '../gallery/dashboards.layouts.tsx.opsStatusSpec @1280': {
    reason: '#146 honors authored fractional and pixel inner radii.',
    changes: {
      marks: {
        '0.innerRadius': [71.94, 55],
        '1.innerRadius': [71.94, 55],
        '2.innerRadius': [71.94, 55],
      },
    },
  },
  // #146 honors authored fractional and pixel inner radii.
  '../gallery/dashboards.layouts.tsx.incidentOutcomesSpec @390': {
    reason: '#146 honors authored fractional and pixel inner radii.',
    changes: {
      marks: {
        '0.innerRadius': [70.66, 55],
        '1.innerRadius': [70.66, 55],
        '2.innerRadius': [70.66, 55],
        '3.innerRadius': [70.66, 55],
      },
    },
  },
  // #146 honors authored fractional and pixel inner radii.
  '../gallery/dashboards.layouts.tsx.incidentOutcomesSpec @1280': {
    reason: '#146 honors authored fractional and pixel inner radii.',
    changes: {
      marks: {
        '0.innerRadius': [71.94, 55],
        '1.innerRadius': [71.94, 55],
        '2.innerRadius': [71.94, 55],
        '3.innerRadius': [71.94, 55],
      },
    },
  },
  // #146 scales pixel holes with label fitting; #151 reserves left/right label columns and shifts only to avoid clipping.
  '../gallery/features-animation.stories.tsx.pieSweepSpec @390': {
    reason:
      '#146 scales pixel holes with label fitting; #151 reserves left/right label columns and shifts only to avoid clipping.',
    changes: {
      labels: {
        '2.label.x': [106.1, 182.23],
        '3.label.x': [37.69, 116.94],
        '4.label.x': [19.53, 109.38],
        '5.label.x': [69.26, 133.24],
        '6.label.x': [115.63, 172.89],
        '0.label.x': [267.54, 253.1],
        '0.label.y': [127.24, 149.91],
        '1.label.x': [289.34, 270.57],
        '1.label.y': [266.72, 261.64],
        '2.label.y': [318.93, 303.46],
        '3.label.y': [261.19, 257.21],
        '4.label.y': [183.75, 195.18],
        '5.label.y': [131.48, 153.31],
        '6.label.y': [103.47, 130.88],
      },
      marks: {
        '0.outerRadius': [98.07, 76.17],
        '1.outerRadius': [98.07, 76.17],
        '2.outerRadius': [98.07, 76.17],
        '3.outerRadius': [98.07, 76.17],
        '4.outerRadius': [98.07, 76.17],
        '5.outerRadius': [98.07, 76.17],
        '6.outerRadius': [98.07, 76.17],
      },
    },
  },
  // #151 anchors left labels at their leaders and reserves partial-sweep label width.
  '../gallery/features-animation.stories.tsx.pieSweepSpec @1280': {
    reason: '#151 anchors left labels at their leaders and reserves partial-sweep label width.',
    changes: {
      labels: {
        '2.label.x': [549.59, 622.56],
        '3.label.x': [473.49, 533.35],
        '4.label.x': [454.43, 523.02],
        '5.label.x': [506.98, 555.62],
        '6.label.x': [558.03, 609.79],
      },
    },
  },
  // #146 scales pixel holes with label fitting; #151 reserves left/right label columns and shifts only to avoid clipping.
  '../gallery/features-animation.stories.tsx.donutSweepSpec @390': {
    reason:
      '#146 scales pixel holes with label fitting; #151 reserves left/right label columns and shifts only to avoid clipping.',
    changes: {
      marks: {
        '0.innerRadius': [58.84, 44.22],
        '1.innerRadius': [58.84, 44.22],
        '2.innerRadius': [58.84, 44.22],
        '3.innerRadius': [58.84, 44.22],
        '4.innerRadius': [58.84, 44.22],
        '5.innerRadius': [58.84, 44.22],
        '6.innerRadius': [58.84, 44.22],
        '0.outerRadius': [98.07, 76.17],
        '1.outerRadius': [98.07, 76.17],
        '2.outerRadius': [98.07, 76.17],
        '3.outerRadius': [98.07, 76.17],
        '4.outerRadius': [98.07, 76.17],
        '5.outerRadius': [98.07, 76.17],
        '6.outerRadius': [98.07, 76.17],
      },
      labels: {
        '2.label.x': [106.1, 182.23],
        '3.label.x': [37.69, 116.94],
        '4.label.x': [19.53, 109.38],
        '5.label.x': [69.26, 133.24],
        '6.label.x': [115.63, 172.89],
        '0.label.x': [267.54, 253.1],
        '0.label.y': [127.24, 149.91],
        '1.label.x': [289.34, 270.57],
        '1.label.y': [266.72, 261.64],
        '2.label.y': [318.93, 303.46],
        '3.label.y': [261.19, 257.21],
        '4.label.y': [183.75, 195.18],
        '5.label.y': [131.48, 153.31],
        '6.label.y': [103.47, 130.88],
      },
    },
  },
  // #146 honors authored fractional and pixel inner radii; #151 anchors left labels at their leaders and reserves partial-sweep label width.
  '../gallery/features-animation.stories.tsx.donutSweepSpec @1280': {
    reason:
      '#146 honors authored fractional and pixel inner radii; #151 anchors left labels at their leaders and reserves partial-sweep label width.',
    changes: {
      marks: {
        '0.innerRadius': [65.08, 60],
        '1.innerRadius': [65.08, 60],
        '2.innerRadius': [65.08, 60],
        '3.innerRadius': [65.08, 60],
        '4.innerRadius': [65.08, 60],
        '5.innerRadius': [65.08, 60],
        '6.innerRadius': [65.08, 60],
      },
      labels: {
        '2.label.x': [549.59, 622.56],
        '3.label.x': [473.49, 533.35],
        '4.label.x': [454.43, 523.02],
        '5.label.x': [506.98, 555.62],
        '6.label.x': [558.03, 609.79],
      },
    },
  },
  // #146 scales pixel holes with label fitting; #151 reserves left/right label columns and shifts only to avoid clipping.
  '../testing/a11y.stories.tsx.patternDonutSpec @390': {
    reason:
      '#146 scales pixel holes with label fitting; #151 reserves left/right label columns and shifts only to avoid clipping.',
    changes: {
      marks: {
        '0.innerRadius': [62, 47.4],
        '1.innerRadius': [62, 47.4],
        '2.innerRadius': [62, 47.4],
        '3.innerRadius': [62, 47.4],
        '4.innerRadius': [62, 47.4],
        '0.outerRadius': [103.34, 81.63],
        '1.outerRadius': [103.34, 81.63],
        '2.outerRadius': [103.34, 81.63],
        '3.outerRadius': [103.34, 81.63],
        '4.outerRadius': [103.34, 81.63],
      },
      labels: {
        '1.label.x': [25.56, 102],
        '2.label.x': [67.99, 133.92],
        '3.label.x': [111, 177.93],
        '4.label.x': [136.23, 193.36],
        '0.label.x': [299.9, 280.15],
        '0.label.y': [264.18, 255.16],
        '1.label.y': [229.57, 227.06],
        '2.label.y': [128.81, 145.26],
        '3.label.y': [102.82, 124.16],
        '4.label.y': [85.06, 106.77],
      },
    },
  },
  // #146 honors authored fractional and pixel inner radii; #151 anchors left labels at their leaders and reserves partial-sweep label width.
  '../testing/a11y.stories.tsx.patternDonutSpec @1280': {
    reason:
      '#146 honors authored fractional and pixel inner radii; #151 anchors left labels at their leaders and reserves partial-sweep label width.',
    changes: {
      marks: {
        '0.innerRadius': [65.08, 60],
        '1.innerRadius': [65.08, 60],
        '2.innerRadius': [65.08, 60],
        '3.innerRadius': [65.08, 60],
        '4.innerRadius': [65.08, 60],
      },
      labels: {
        '1.label.x': [465.47, 520.35],
        '2.label.x': [509.65, 561.42],
        '3.label.x': [555.07, 618.04],
        '4.label.x': [581.15, 637.9],
      },
    },
  },
  // #146 scales pixel holes with label fitting; #151 reserves left/right label columns and shifts only to avoid clipping.
  '../testing/fixtures-donuts.stories.tsx.donutSpec @390': {
    reason:
      '#146 scales pixel holes with label fitting; #151 reserves left/right label columns and shifts only to avoid clipping.',
    changes: {
      marks: {
        '0.innerRadius': [56.53, 30.62],
        '1.innerRadius': [56.53, 30.62],
        '2.innerRadius': [56.53, 30.62],
        '3.innerRadius': [56.53, 30.62],
        '4.innerRadius': [56.53, 30.62],
        '5.innerRadius': [56.53, 30.62],
        '6.innerRadius': [56.53, 30.62],
        '0.outerRadius': [94.22, 76.17],
        '1.outerRadius': [94.22, 76.17],
        '2.outerRadius': [94.22, 76.17],
        '3.outerRadius': [94.22, 76.17],
        '4.outerRadius': [94.22, 76.17],
        '5.outerRadius': [94.22, 76.17],
        '6.outerRadius': [94.22, 76.17],
      },
      labels: {
        '2.label.x': [106.65, 182.23],
        '3.label.x': [41.09, 116.94],
        '4.label.x': [23.26, 109.38],
        '5.label.x': [71.95, 133.24],
        '6.label.x': [116.6, 172.89],
        '0.label.x': [265, 253.1],
        '0.label.y': [134.66, 154.44],
        '1.label.x': [286.04, 270.57],
        '1.label.y': [269.27, 266.17],
        '2.label.y': [319.65, 307.99],
        '3.label.y': [263.93, 261.74],
        '4.label.y': [189.19, 199.7],
        '5.label.y': [138.75, 157.83],
        '6.label.y': [111.72, 135.4],
      },
    },
  },
  // #146 honors authored fractional and pixel inner radii; #151 anchors left labels at their leaders and reserves partial-sweep label width.
  '../testing/fixtures-donuts.stories.tsx.donutSpec @1280': {
    reason:
      '#146 honors authored fractional and pixel inner radii; #151 anchors left labels at their leaders and reserves partial-sweep label width.',
    changes: {
      marks: {
        '0.innerRadius': [65.08, 40],
        '1.innerRadius': [65.08, 40],
        '2.innerRadius': [65.08, 40],
        '3.innerRadius': [65.08, 40],
        '4.innerRadius': [65.08, 40],
        '5.innerRadius': [65.08, 40],
        '6.innerRadius': [65.08, 40],
      },
      labels: {
        '2.label.x': [549.59, 622.56],
        '3.label.x': [473.49, 533.35],
        '4.label.x': [454.43, 523.02],
        '5.label.x': [506.98, 555.62],
        '6.label.x': [558.03, 609.79],
      },
    },
  },
  // #146 scales pixel holes with label fitting; #151 reserves left/right label columns and shifts only to avoid clipping.
  '../testing/fixtures-donuts.stories.tsx.electricity2010 @390': {
    reason:
      '#146 scales pixel holes with label fitting; #151 reserves left/right label columns and shifts only to avoid clipping.',
    changes: {
      marks: {
        '0.innerRadius': [65.54, 26.18],
        '1.innerRadius': [65.54, 26.18],
        '2.innerRadius': [65.54, 26.18],
        '3.innerRadius': [65.54, 26.18],
        '4.innerRadius': [65.54, 26.18],
        '5.innerRadius': [65.54, 26.18],
        '0.outerRadius': [109.23, 71.49],
        '1.outerRadius': [109.23, 71.49],
        '2.outerRadius': [109.23, 71.49],
        '3.outerRadius': [109.23, 71.49],
        '4.outerRadius': [109.23, 71.49],
        '5.outerRadius': [109.23, 71.49],
        '0.cx': [195, 200.42],
        '1.cx': [195, 200.42],
        '2.cx': [195, 200.42],
        '3.cx': [195, 200.42],
        '4.cx': [195, 200.42],
        '5.cx': [195, 200.42],
      },
      labels: {
        '1.label.x': [89.22, 192.85],
        '2.label.x': [13.38, 120],
        '3.label.x': [24.43, 133.62],
        '4.label.x': [66.31, 169.76],
        '5.label.x': [90.8, 190.93],
        '0.label.x': [310.72, 280.12],
        '0.label.y': [137.19, 148.43],
        '1.label.y': [294.03, 256.45],
        '2.label.y': [205.87, 195.73],
        '3.label.y': [100.57, 123.21],
        '4.label.y': [60.54, 95.64],
        '5.label.y': [37.02, 74.51],
      },
    },
  },
  // #146 honors authored fractional and pixel inner radii; #151 anchors left labels at their leaders and reserves partial-sweep label width.
  '../testing/fixtures-donuts.stories.tsx.electricity2010 @1280': {
    reason:
      '#146 honors authored fractional and pixel inner radii; #151 anchors left labels at their leaders and reserves partial-sweep label width.',
    changes: {
      marks: {
        '0.innerRadius': [64.03, 40],
        '1.innerRadius': [64.03, 40],
        '2.innerRadius': [64.03, 40],
        '3.innerRadius': [64.03, 40],
        '4.innerRadius': [64.03, 40],
        '5.innerRadius': [64.03, 40],
      },
      labels: {
        '1.label.x': [534.45, 629.24],
        '2.label.x': [460.8, 525.65],
        '3.label.x': [471.44, 545.02],
        '4.label.x': [512.23, 596.41],
        '5.label.x': [536.08, 626.51],
      },
    },
  },
  // #146 scales pixel holes with label fitting; #151 reserves left/right label columns and shifts only to avoid clipping.
  '../testing/fixtures-donuts.stories.tsx.electricity2023 @390': {
    reason:
      '#146 scales pixel holes with label fitting; #151 reserves left/right label columns and shifts only to avoid clipping.',
    changes: {
      marks: {
        '0.innerRadius': [65.54, 20.28],
        '1.innerRadius': [65.54, 20.28],
        '2.innerRadius': [65.54, 20.28],
        '3.innerRadius': [65.54, 20.28],
        '4.innerRadius': [65.54, 20.28],
        '5.innerRadius': [65.54, 20.28],
        '0.outerRadius': [109.23, 55.38],
        '1.outerRadius': [109.23, 55.38],
        '2.outerRadius': [109.23, 55.38],
        '3.outerRadius': [109.23, 55.38],
        '4.outerRadius': [109.23, 55.38],
        '5.outerRadius': [109.23, 55.38],
      },
      labels: {
        '2.label.x': [-0.94, 139.82],
        '3.label.x': [16.06, 131.58],
        '4.label.x': [72.83, 164.53],
        '5.label.x': [127.47, 189.01],
        '0.label.x': [303.05, 255.06],
        '0.label.y': [118.34, 142.75],
        '1.label.x': [223.34, 210.75],
        '1.label.y': [291.17, 238.81],
        '2.label.y': [242.87, 211.97],
        '3.label.y': [132.33, 150.53],
        '4.label.y': [65.18, 113.2],
        '5.label.y': [36.71, 90.35],
      },
    },
  },
  // #146 honors authored fractional and pixel inner radii; #151 anchors left labels at their leaders and reserves partial-sweep label width.
  '../testing/fixtures-donuts.stories.tsx.electricity2023 @1280': {
    reason:
      '#146 honors authored fractional and pixel inner radii; #151 anchors left labels at their leaders and reserves partial-sweep label width.',
    changes: {
      marks: {
        '0.innerRadius': [64.03, 40],
        '1.innerRadius': [64.03, 40],
        '2.innerRadius': [64.03, 40],
        '3.innerRadius': [64.03, 40],
        '4.innerRadius': [64.03, 40],
        '5.innerRadius': [64.03, 40],
      },
      labels: {
        '2.label.x': [446.11, 542.78],
        '3.label.x': [463.42, 528.27],
        '4.label.x': [518.97, 586.31],
        '5.label.x': [572.7, 629.45],
      },
    },
  },
  // #146 honors authored fractional and pixel inner radii; #151 anchors left labels at their leaders and reserves partial-sweep label width.
  '../testing/fixtures-parliament.stories.tsx.electionDonutSpec @390': {
    reason:
      '#146 honors authored fractional and pixel inner radii; #151 anchors left labels at their leaders and reserves partial-sweep label width.',
    changes: {
      marks: {
        '0.cy': [303.43, 265.39],
        '0.innerRadius': [91.29, 41.84],
        '0.outerRadius': [152.15, 76.08],
        '1.cy': [303.43, 265.39],
        '1.innerRadius': [91.29, 41.84],
        '1.outerRadius': [152.15, 76.08],
      },
      labels: {
        '0.label.x': [-0.88, 133.74],
        '0.label.y': [178.89, 195.51],
        '1.label.x': [312.93, 258.28],
        '1.label.y': [182.64, 197.52],
      },
    },
  },
  // #146 honors authored fractional and pixel inner radii; #151 anchors left labels at their leaders and reserves partial-sweep label width.
  '../testing/fixtures-parliament.stories.tsx.electionDonutSpec @1280': {
    reason:
      '#146 honors authored fractional and pixel inner radii; #151 anchors left labels at their leaders and reserves partial-sweep label width.',
    changes: {
      marks: {
        '0.innerRadius': [130.15, 119.31],
        '1.innerRadius': [130.15, 119.31],
      },
      labels: {
        '0.label.x': [399.07, 480.76],
      },
    },
  },
  // #146 scales pixel holes with label fitting; #151 reserves left/right label columns and shifts only to avoid clipping.
  '../testing/fixtures-refresh.stories.tsx.centerLabelSpec @390': {
    reason:
      '#146 scales pixel holes with label fitting; #151 reserves left/right label columns and shifts only to avoid clipping.',
    changes: {
      marks: {
        '0.innerRadius': [52.95, 68.47],
        '1.innerRadius': [52.95, 68.47],
        '2.innerRadius': [52.95, 68.47],
        '3.innerRadius': [52.95, 68.47],
        '4.innerRadius': [52.95, 68.47],
        '5.innerRadius': [52.95, 68.47],
        '0.outerRadius': [88.25, 77.47],
        '1.outerRadius': [88.25, 77.47],
        '2.outerRadius': [88.25, 77.47],
        '3.outerRadius': [88.25, 77.47],
        '4.outerRadius': [88.25, 77.47],
        '5.outerRadius': [88.25, 77.47],
      },
      labels: {
        '2.label.x': [106.32, 165.39],
        '3.label.x': [34.95, 106.71],
        '4.label.x': [57.43, 130.1],
        '5.label.x': [122.31, 176.32],
        '0.label.x': [263.69, 256.31],
        '0.label.y': [160.96, 168.81],
        '1.label.x': [274.6, 266.04],
        '1.label.y': [294.92, 288.37],
        '2.label.y': [328.58, 318.4],
        '3.label.y': [250.19, 248.45],
        '4.label.y': [164.97, 172.39],
        '5.label.y': [135.93, 146.48],
      },
    },
  },
  // #146 honors authored fractional and pixel inner radii; #151 anchors left labels at their leaders and reserves partial-sweep label width.
  '../testing/fixtures-refresh.stories.tsx.centerLabelSpec @1280': {
    reason:
      '#146 honors authored fractional and pixel inner radii; #151 anchors left labels at their leaders and reserves partial-sweep label width.',
    changes: {
      marks: {
        '0.innerRadius': [65.08, 78],
        '1.innerRadius': [65.08, 78],
        '2.innerRadius': [65.08, 78],
        '3.innerRadius': [65.08, 78],
        '4.innerRadius': [65.08, 78],
        '5.innerRadius': [65.08, 78],
      },
      labels: {
        '2.label.x': [544.63, 600.14],
        '3.label.x': [460.01, 521.13],
        '4.label.x': [487.77, 552.62],
        '5.label.x': [563.09, 614.85],
      },
    },
  },
};

const RETIRED_LABELS =
  'RFC 8.1 "End-of-line labels": v9 retires per-mark line-end labels and migration ' +
  'rewrites them to a label-only endpoint column, which has no per-label font settings ' +
  'and reserves its own column beside the plot';
const STACKED_BAND_LABELS =
  'Stacked areas label their bands at the last x by default (v8 used a legend); the ' +
  'label column takes room beside the plot. endpointLabels: false restores the legend';

const SANKEY_ON_FLOW =
  'v9 sankey phone layout (CHANGELOG Unreleased): when outside label gutters would leave ' +
  'the flow under half the width, labels move onto the flow with a halo, the nodes take ' +
  'the full width, and each value sits on its own line (so interior values v8 dropped ' +
  'for want of room now show, and a column too crowded for value lines drops them)';

/**
 * The allowlist entry for a sankey whose labels move onto the flow at 390px:
 * every node label gains a halo, the listed marks gain or lose their value, and labels and
 * marks move. 1280px is unaffected and still has to match v8 exactly.
 */
function sankeyOnFlow(markCount: number, marksChangingValue: number[]) {
  return {
    reason: SANKEY_ON_FLOW,
    style: [
      ...Array.from({ length: markCount }, (_, i) => `marks.${i}.label.halo`),
      ...marksChangingValue.map((i) => `marks.${i}.valueLabel`),
    ],
    geometry: ['labels', 'marks'] as Category[],
  };
}

/**
 * Specs whose STYLE differs from v8 because a documented migration rewrite has
 * no style-preserving v9 equivalent. Keyed by fixture name; applies to both
 * widths. `style` lists flattened style path prefixes that may differ (exact
 * path or a `prefix.` descendant); `geometry` lists categories that may move.
 * Every listed prefix and category must differ at some width.
 */
const STYLE_ALLOWLIST: Record<string, { reason: string; style: string[]; geometry: Category[] }> = {
  '../gallery/features-data-encoding.stories.tsx.dashEncodingSpec': {
    reason: RETIRED_LABELS,
    style: ['endpointLabels', 'marks.0.label', 'marks.1.label', 'marks.2.label'],
    geometry: ['area', 'axes', 'marks', 'labels', 'endpointLabels'],
  },
  '../gallery/features-data-encoding.stories.tsx.rowFacetSpec': {
    reason:
      'Facet panels share one color scale: v8 rebuilt it per panel, so the all-Red 2024-25 panel drew its bars in the first (blue) range color.',
    style: [
      'marks.4.fill',
      'marks.5.fill',
      'marks.6.fill',
      'marks.7.fill',
      'marks.facet[2024-25].0.fill',
      'marks.facet[2024-25].1.fill',
      'marks.facet[2024-25].2.fill',
      'marks.facet[2024-25].3.fill',
    ],
    geometry: [],
  },
  '../gallery/dashboards.layouts.tsx.funnelSankeySpec': sankeyOnFlow(9, [1, 2, 3, 4, 5, 6]),
  '../gallery/sankey-tilemaps.stories.tsx.userJourneySpec': sankeyOnFlow(9, [1, 2, 3, 4, 5, 6]),
  '../gallery/sankey-tilemaps.stories.tsx.budgetSpec': sankeyOnFlow(10, []),
  '../gallery/sankey-tilemaps.stories.tsx.energyFlowSpec': sankeyOnFlow(14, [6, 7, 8]),
  // Too crowded for value lines at 390px: every edge value drops (v8 already dropped 6 to 8).
  '../gallery/sankey-tilemaps.stories.tsx.linkStyleSpec': sankeyOnFlow(
    14,
    [0, 1, 2, 3, 4, 5, 9, 10, 11, 12, 13],
  ),
  '../gallery/showcase.stories.tsx.sankeySpec': sankeyOnFlow(14, [6, 7, 8]),
  '../testing/fixtures-misc.stories.tsx.energyFlowSpec': sankeyOnFlow(14, [6, 7, 8]),
  '../testing/fixtures-misc.stories.tsx.compactSpec': sankeyOnFlow(14, [6, 7, 8]),
  '../gallery/charts-line-area.stories.tsx.stackedAreaSpec': {
    reason: STACKED_BAND_LABELS,
    style: ['endpointLabels'],
    geometry: ['area', 'axes', 'endpointLabels', 'marks'],
  },
  '../gallery/showcase.stories.tsx.stackedAreaSpec': {
    reason: STACKED_BAND_LABELS,
    style: ['endpointLabels', 'legends'],
    geometry: ['annotations', 'area', 'axes', 'endpointLabels', 'legend', 'marks'],
  },
  '../testing/fixtures-lines.stories.tsx.multiSeriesAreaOverlapSpec': {
    reason:
      'Overlapping areas with 3+ series and no highlight draw lines only: the per-series ' +
      'gradient fills that muddied each other are gone (markDef.fillOpacity restores a fill)',
    style: [0, 1, 2, 3].flatMap((i) => [`marks.${i}.fill`, `marks.${i}.fillOpacity`]),
    geometry: [],
  },
};
/**
 * Style paths allowed to differ in every fixture, each with its reason. Endpoint
 * markers are centered on the line's last point (where hover dots, the
 * crosshair and annotation anchors sit) instead of offset by their radius, so
 * their fill must be opaque to cover the line end.
 */
const CORPUS_STYLE_CHANGES: Array<{ pattern: RegExp; reason: string }> = [
  {
    pattern: /^endpointLabels\.(entries|leading)\.\d+\.marker\.fill$/,
    reason: 'endpoint markers center on the data point with an opaque knockout fill',
  },
];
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
    v9 = signature(compile(migrated, entry.width));
  } catch (caught) {
    error = (caught as Error).message;
  }
  return {
    ...entry,
    v9,
    error,
    style: v9 ? styleDiff(entry.signature.style, v9.style) : [],
    geometry: v9 ? geometryDelta(entry.signature.geometry, v9.geometry) : undefined,
  };
});
type Result = (typeof results)[number];
const keyOf = (result: Result) => `${result.name} @${result.width}`;
/** Every exact geometry approval, in no particular order: any matching pair passes. */
const GEOMETRY_APPROVALS = [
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

  it('grouped horizontal values stay on their own row and hide only the approved values', () => {
    // Values that cannot fit their own row are hidden, never led into another
    // series. At 390px the 4.1px manyRowsSpec bars leave 4.6px rows for 9px text, so
    // a value is hidden where it would cover a neighbor or run past the plot.
    const hidden: Record<string, number[]> = {
      'manyRowsSpec @390': [3, 4, 11, 14, 20, 22, 24, 27, 29, 30],
      'manyRowsSpec @1280': [3],
      'domainScoresSpec @390': [3, 6, 10, 12],
      'domainScoresSpec @1280': [],
    };
    for (const [fixture, expected] of Object.entries(hidden)) {
      const [name, width] = fixture.split(' @');
      const entry = capture.entries.find(
        (entry) =>
          entry.name === `../charts/mobile-regression.stories.tsx.${name}` &&
          entry.width === Number(width),
      )!;
      const { spec } = migrateSpecV9(migrateSpecV8(hydrate(entry.spec)).spec);
      const layout = compileChart(spec as Parameters<typeof compileChart>[0], {
        width: entry.width,
        height: 400,
        onWarn: () => {},
      });
      const marks = layout.marks.filter((mark) => mark.type === 'rect');
      expect(marks.length, fixture).toBeGreaterThan(0);
      for (const [i, mark] of marks.entries()) {
        const label = mark.label!;
        expect(label.y, `${fixture} ${i} row`).toBeGreaterThanOrEqual(mark.y);
        expect(label.y, `${fixture} ${i} row`).toBeLessThanOrEqual(mark.y + mark.height);
        expect(label.connector, `${fixture} ${i} leader`).toBeUndefined();
      }
      expect(
        marks.flatMap((mark, i) => (mark.label!.visible ? [] : [i])),
        fixture,
      ).toEqual(expected);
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
