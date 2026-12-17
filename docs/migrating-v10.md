---
title: "Migrating to v10"
description: "Check saved charts, review repairs and replace retired imports when upgrading from 9.x."
section: upgrading
order: 0
---

# Migrating to OpenChart v10

v10 removes 25 renderer helpers from the public package roots. These include 20 layout metrics from `@opendata-ai/openchart-core` and five geometry functions from `@opendata-ai/openchart-engine`. They were tuning values and transition internals that OpenChart's own renderers share, so they move to version-locked internal entries. None of them has a drop-in public replacement. This guide shows the supported way to get the result each one was used for, and includes a read-only audit for direct imports and other uses to review. Upgrade the OpenChart packages your project uses together.

If you are still on v8, work through [the v9 migration guide](migrating-v9.md) first.

## Check saved charts before upgrading

v10 checks authored options before it expands shorthand or lays out a chart. A misspelled subtitle now prevents compilation. A rejected update leaves the vanilla instance usable. In React, use [onInvalidSpec](reference/react.md#handling-invalid-drafts) to report a bad draft without unmounting the view. Read the error’s `path` to find the original field. For example, `/layer/0/encoding/x` points at the first child’s x channel.

When a sequence rejects an update through `onSequenceDiagnostic`, `chart.update()` returns `false` and keeps the previous view. Successful updates still return `undefined`. If you maintain your own adapter, check for `=== false` before saving a draft as accepted.

Run `migrateSpecV9` on a copy of each saved document and keep the original until you have reviewed the result. In this example, correcting a typo preserves the subtitle.

```ts
import { migrateSpecV9 } from '@opendata-ai/openchart-engine';

const saved = {
  mark: 'bar',
  data: [{ place: 'North', change: 12 }],
  encoding: {
    x: { field: 'place', type: 'nominal' },
    y: { field: 'change', type: 'quantitative' },
  },
  chrome: { subtitel: 'Change since 2020, in percent' },
};

const report = migrateSpecV9(saved);
for (const issue of report.errors) {
  console.log(issue.path, issue.message, issue.suggestion);
}

const corrected = migrateSpecV9({
  ...saved,
  chrome: { subtitle: saved.chrome.subtitel },
});
if (!corrected.valid) throw new Error(JSON.stringify(corrected.errors));
console.log(corrected.spec, corrected.repairs);
```

The helper leaves your input untouched. Inspect `repairs` for each changed path, its previous and new values, and the reason. Save the returned `spec` only after checking `valid` and reviewing those changes. The helper can move a chart’s top-level string `source` into `chrome.source` when the destination is free. Resolve conflicting credits yourself. Even with `stripUnknown`, the helper keeps credits on nested layers and marks for review. Decide which sources belong in the shared `chrome.source`.

- **Unknown options** stay in the copy by default. Use `{ stripUnknown: true }` only after confirming that you want to discard the values. In this example it would delete the subtitle. The helper can remove confirmed unknown fields in closed configuration objects. It leaves data columns, arbitrary metadata and ambiguous alternatives alone. It never guesses a replacement for an invalid enum.
- **Charts** use `mark` or `layer` to identify the document. Remove `type: 'chart'` from saved chart objects. Keep the family discriminator on tables, graphs and other typed families.
- **Specialized channels** need the types listed in the schema. For example, give map keys and Sankey source and target fields `type: 'nominal'`. Give Sankey values and map coordinates `type: 'quantitative'`. If you supply a graph layout, use `layout: { type: 'force' }`. The v9 schema also listed `radial` and `hierarchical`, which the compiler has always rejected.
- **Graph entrances** in both dimensions accept `true` or `false` for `animation.enter.stagger`. The helper converts the object form to `true`, matching how v9 played it. Chart entrances retain their stagger options.
- **Sequences** take `{ kind: 'sequence' }`. Check the base chart separately, then prepare the sequence with that chart to catch problems that depend on its data.

The published schema checks structure. A valid structure can still fail `validateSpec` if a field references a column absent from the data.

## Check custom themes

Keep portable themes in your specs. Use [theme roles](theme-roles.md) for publisher defaults and their server equivalents. In dark mode an explicitly supplied color keeps its value even when it equals the light default. Supply a light and dark pair when that color should change with the mode.

A malformed spec theme now fails validation at its authored path. For example, an empty categorical palette has no first color for a table bar or graph node. Omit the palette to inherit one. If a compile option or host default is invalid, the compiler keeps valid settings and falls back to the next source for that field. Handle `theme.invalid-override` through `onDiagnostic`. Without that callback, `onWarn` receives a string.

## Audit your imports

Run the audit in an OpenChart checkout. Pass the paths to your application source.

```sh
node scripts/audit-v10-imports.mjs src
node scripts/audit-v10-imports.mjs --json src packages/widgets > v10-imports.json
node scripts/audit-v10-imports.mjs --list   # the full old-to-new symbol map as JSON
```

It reads `.ts`, `.tsx`, `.mts`, `.cts`, `.js`, `.jsx`, `.mjs` and `.cjs` files plus the `<script>` blocks of `.vue` and `.svelte` components, and skips `node_modules` and hidden directories. It parses each file with the TypeScript syntax tree, which lets it follow local bindings.

| Use | Example | Reported as |
| --- | --- | --- |
| Named or aliased import | `import { TICK_LABEL_OFFSET as gap } from '@opendata-ai/openchart-react'` | `import`, with the local name |
| Type-only import or type query | `import type { ... }`, `typeof import('@opendata-ai/openchart-core').LABEL_GAP_DEFAULT` | `import` or `type-query`, marked type-only |
| Re-export | `export { cubicPath as curve } from '@opendata-ai/openchart-engine'` | `re-export` |
| Namespace member | `import * as engine from ...; engine.refreshConnector(...)` | `namespace` |
| Dynamic import or `require` | `const { cubicPath } = await import('@opendata-ai/openchart-engine')` | `dynamic` |
| Internal entry | `import ... from '@opendata-ai/openchart-core/internal'` | `internal-entry` |

Review the cases the audit could not resolve. These include a namespace object passed to a function, a computed member such as `core[key]`, `import(...).then(...)`, and `export *` from an OpenChart root, whose importers may read a removed name through your module. Supported names in the same import, including the [names that stay](#names-that-stay), are not reported.

In Vue and Svelte, the audit flags namespace bindings for review because the template or a second script block can read those names. Inspect those uses before upgrading.

The audit never edits files. Each finding prints the location, the removed name and the replacement section of this guide. It exits 0 when nothing needs changing, 1 when it found imports to migrate or uses to review, and 2 for invalid usage such as an unknown option or a missing path, so you can run it in CI.

## Public imports

The removed names now live in `@opendata-ai/openchart-core/internal` and `@opendata-ai/openchart-engine/internal`. Those entries exist so the engine, vanilla renderer and framework adapters of the same release agree on pixel values. They are version-locked plumbing with no compatibility promise between releases, so don't import them in an application. The audit reports any import of them.

React, Vue and Svelte re-export the core root, so the 20 layout metrics are also gone from `@opendata-ai/openchart-react`, `@opendata-ai/openchart-vue` and `@opendata-ai/openchart-svelte`. The five engine functions were never re-exported by the framework packages.

| Removed name | v9 import | Use instead |
| --- | --- | --- |
| 20 layout metrics, listed in [Layout metrics](#layout-metrics) | core, react, vue, svelte | Compiled layout geometry, or `theme.spacing` |
| `refreshConnector`, `automaticControlPoint`, `interpolateAnnotationGeometry` | engine | `layout.annotations`, or the annotation preview functions ([Annotation geometry](#annotation-geometry)) |
| `cubicPath`, `flowShapeFromPath` | engine | `lineMarks` from `compileGeoMap` ([Map flow geometry](#map-flow-geometry)) |

### Names that stay

These looked like candidates for the move but stay public in v10, because applications size and edit charts with them:

```ts
import { NARROW_VIEWPORT_MAX } from '@opendata-ai/openchart-core';
import { facetMinHeight, legendGap } from '@opendata-ai/openchart-engine';

// Automatic height for a three-row facet grid with two columns, plus the legend gap
// at the container width. Charts narrower than NARROW_VIEWPORT_MAX use the compact layout.
const width = 680;
const height = facetMinHeight(3, 2) + legendGap(width);
const compact = width < NARROW_VIEWPORT_MAX;
console.log({ height, compact }); // { height: 308, compact: false }
```

The axis-measuring helpers `axisTitleOffset`, `getAxisTitleOffset`, `computeXAxisExtentFromLabels` and `maxRotatedLabelWidth` stay on the core root, as do the breakpoint constants. On the engine root, `computeArrowheadPoints`, `ARROWHEAD_LENGTH`, `createAnnotationEditContext`, `inverseLabelPlacement`, `previewAnnotationMove`, `previewConnectorBend` and `previewConnectorOffset` stay.

## Layout metrics

These constants describe where OpenChart's own renderer draws axis text. Reading them gave you the default offset, not the one a chart actually used: the engine adjusts every reservation for font size, tick content, rotation and container width, so a value copied from a constant drifts from the rendered chart.

| Removed name | What it controlled |
| --- | --- |
| `AXIS_TITLE_GAP`, `AXIS_TITLE_OFFSET_COMPACT`, `AXIS_TITLE_OFFSET_DEFAULT`, `AXIS_TITLE_TRAILING_PAD` | Y-axis title distance from the plot |
| `TICK_LABEL_OFFSET`, `INLINE_Y_TICK_OFFSET` | Y-axis tick label distance from the plot or gridline |
| `LABEL_GAP_COMPACT`, `LABEL_GAP_DEFAULT` | Gap between category labels and the plot |
| `MAX_LEFT_LABEL_FRACTION_COMPACT`, `MAX_LEFT_LABEL_FRACTION_DEFAULT`, `MAX_LEFT_LABEL_FRACTION_MEDIUM`, `MAX_LEFT_LABEL_FRACTION_MEDIUM_MAX` | Widest share of the container left labels may reserve |
| `HPAD_COMPACT_FRACTION`, `HPAD_COMPACT_MIN`, `TOP_PAD_EXTRA_NARROW` | Container padding on narrow viewports |
| `X_AXIS_BAND_HEIGHT`, `X_AXIS_TITLE_BAND`, `X_AXIS_TITLE_BAND_ROTATED`, `X_AXIS_ROTATED_EXTENT_CAP`, `TICK_LINE_HEIGHT_FACTOR` | Height reserved below the plot for x-axis ticks and title |

To position your own overlay, legend or caption against a chart, compile it and read the resolved geometry. The layout carries the plot rectangle, every tick position, how far tick labels and the title extend past the plot, and where the title is anchored:

```ts
import type { ChartSpec } from '@opendata-ai/openchart-core';
import { compileChart } from '@opendata-ai/openchart-engine';

const spec: ChartSpec = {
  mark: 'bar',
  data: [
    { country: 'India', population: 1463 },
    { country: 'China', population: 1410 },
    { country: 'Brazil', population: 217 },
  ],
  encoding: {
    x: { field: 'population', type: 'quantitative', axis: { title: 'Population (millions)' } },
    y: { field: 'country', type: 'nominal' },
  },
};

const layout = compileChart(spec, { width: 680, height: 400 });
const plot = layout.area; // { x, y, width, height } after axes, legend and chrome
const xAxis = layout.axes.x;
const xTicks = xAxis?.ticks.map((tick) => ({ label: tick.label, x: tick.position }));
// Room taken below the plot by tick labels and the axis title, in pixels.
const belowPlot = xAxis?.extent;
console.log(plot.width > 0, xTicks?.[0], belowPlot !== undefined, xAxis?.titlePosition !== undefined);
```

To change the spacing itself, set it in the theme rather than recomputing it. Theme spacing applies the same way to live mounts and standalone exports, because the engine reserves the space and the renderer draws into it:

```ts
import type { ChartSpec } from '@opendata-ai/openchart-core';
import { renderStaticSVG } from '@opendata-ai/openchart-vanilla/static';

const spec: ChartSpec = {
  mark: 'bar',
  data: [
    { country: 'India', population: 1463 },
    { country: 'Brazil', population: 217 },
  ],
  encoding: {
    x: { field: 'population', type: 'quantitative' },
    y: { field: 'country', type: 'nominal' },
  },
  // 12px between the x-axis line and its tick labels instead of the default.
  theme: { spacing: { xAxisLabelPadding: 12 } },
};

const svg = renderStaticSVG(spec, { width: 680, height: 400 });
console.log(svg.startsWith('<svg'));
```

`spacing` also takes `padding`, `axisMargin`, `xAxisHeight`, `chromeGap`, `chromeToChart` and `chartToFooter`. See [Theming tokens](theming-tokens.md) for the full list and the matching CSS inputs.

## Annotation geometry

`refreshConnector`, `automaticControlPoint` and `interpolateAnnotationGeometry` rebuild a connector from intermediate renderer state during transitions. Their inputs change whenever placement does, so calling them from an application reproduced v9 internals rather than the chart on screen. The mounts animate connectors on `update()` themselves.

For the final geometry, read `layout.annotations`. For an editor that drags a label or a connector end, take a snapshot with `createAnnotationEditContext` and preview each gesture from it. The previews return the same resolved annotation shape the renderer draws, with the connector rebuilt:

```ts
import type { ChartSpec } from '@opendata-ai/openchart-core';
import {
  compileChart,
  createAnnotationEditContext,
  previewAnnotationMove,
  previewConnectorOffset,
} from '@opendata-ai/openchart-engine';

const spec: ChartSpec = {
  mark: 'bar',
  data: [
    { country: 'India', population: 1463 },
    { country: 'China', population: 1410 },
    { country: 'Brazil', population: 217 },
  ],
  encoding: {
    x: { field: 'population', type: 'quantitative' },
    y: { field: 'country', type: 'nominal' },
  },
  annotations: [
    { type: 'text', id: 'largest', x: 1463, y: 'India', text: 'Largest', offset: { dx: -40, dy: 30 } },
  ],
};

const layout = compileChart(spec, { width: 680, height: 400 });
const placed = layout.annotations[0]; // final label bounds and connector
const edit = createAnnotationEditContext(layout, spec);
const ref = { type: 'annotation', index: 0, id: 'largest' } as const;

// Drag the label 10px right; the connector follows.
const moved = previewAnnotationMove(edit, ref, { dx: 10, dy: 0 });
// Nudge where the connector meets the bar.
const nudged = previewConnectorOffset(edit, ref, 'to', { dx: 4, dy: 0 });
console.log(placed?.label?.connector !== undefined, moved.label?.connector?.from, nudged.label?.connector?.endpoint);
```

Create a new context after the edit is committed or the chart resizes. `computeArrowheadPoints` remains public for drawing an arrowhead on a connector you already have.

## Map flow geometry

`cubicPath` and `flowShapeFromPath` built flow outlines during map camera updates. The compiled map already carries the finished geometry for every flow line, so read it from `compileGeoMap`:

```ts
import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { compileGeoMap } from '@opendata-ai/openchart-engine';

function square(id: string, x: number): GeoJSON.Feature {
  const ring = [[x, 0], [x, 10], [x + 10, 10], [x + 10, 0], [x, 0]];
  return { type: 'Feature', id, properties: {}, geometry: { type: 'Polygon', coordinates: [ring] } };
}

const spec: GeoMapSpec = {
  type: 'map',
  data: [],
  encoding: {},
  geo: {
    features: { type: 'FeatureCollection', features: [square('A', 0), square('B', 40)] },
    projection: 'identity',
  },
  lines: {
    data: [{ from: 'A', to: 'B' }],
    feature: { field: 'from', type: 'nominal' },
    feature2: { field: 'to', type: 'nominal' },
    arrow: true,
  },
};

const map = compileGeoMap(spec, { width: 600, height: 300 });
for (const flow of map.lineMarks) {
  // shape: the filled outline. centerline: the path it was built from. head: the arrow triangle.
  console.log(flow.shape.startsWith('M'), flow.centerline.startsWith('M'), flow.head?.length);
}
```

The coordinates are map-local, so they line up with the map's features under the same camera transform.

## Deprecated clarity preset

`clarity` stays exported from the core root and the framework re-exports in v10, still deprecated, because existing applications start tables with it. v9 already adopted its typography as the default, so all it adds now is three colors. Set them explicitly to stop depending on the preset:

```ts
import { mergeThemeConfig, type ThemeConfig } from '@opendata-ai/openchart-core';

export const clarityColors = {
  colors: {
    background: { light: '#ffffff', dark: '#09090b' },
    axis: { light: '#52525b', dark: '#a1a1aa' },
  },
  chrome: {
    eyebrow: { color: { light: '#0f766e', dark: '#5eead4' } },
  },
} satisfies ThemeConfig;

// Your overrides replace the matching color; the other two stay.
export const theme = mergeThemeConfig(clarityColors, {
  colors: { axis: { light: '#3f3f46', dark: '#d4d4d8' } },
});
```

Omit `clarityColors` entirely if you're happy with the default background, axis and eyebrow colors.
