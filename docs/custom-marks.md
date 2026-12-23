---
title: "Custom marks"
description: "Draw a mark OpenChart lacks by expanding it into built-in layers in your host, and why there is no mark plugin runtime."
section: recipes
order: 3
---

# Custom marks

OpenChart does not load custom marks, and there is no plan to add a plugin runtime for them. To draw a mark it lacks, write a function in your application that turns the authored document into built-in layers, then pass the result to OpenChart. This page has a tested box plot that works this way, the evidence behind the decision, and what would reopen it.

The recipe suits a mark you can assemble from bars, ranges, rules, points, text and the other [built-in marks](reference/marks.md) on shared axes. A mark that needs its own shape or its own axis is outside it. See [Limits](#limits).

## The box plot recipe

The author writes one mark with a name and a version, one row per observation, and ordinary channels. The host turns that into an error bar for the whiskers, a floating bar for the quartiles, a dot for the median and points for the outliers. The median dot has the box color and an outline in the background color.

The box spans linearly interpolated quartiles, and each whisker reaches the furthest value within 1.5 IQR (1.5 times the length of the box) of the box edge.

The files below live in [`examples/src/custom-marks`](../examples/src/custom-marks). Copy them into your project and change the box plot into the mark you need. They import only public OpenChart packages.

### 1. Find the expander

`expandCustomMark` takes the host's own list of marks as an argument. Two hosts in one process, such as two server requests, never see each other's marks. A missing mark or version is an error that lists what the host can draw. The function never picks a different version on its own.

```ts
/** Expand a custom mark into built-in layers before OpenChart sees the document. */

import type { DataRow, VizInput } from '@opendata-ai/openchart-core';
import { type ValidationError, validateSpec } from '@opendata-ai/openchart-engine';

/** A saved document whose root mark may name a custom mark and its version. */
export interface AuthoredDocument {
  mark: { type: string; version: number };
  data: DataRow[] | { values: DataRow[] };
  [property: string]: unknown;
}

/** Return the built-in spec, or errors that point into the authored document. */
export type ExpandMark = (document: AuthoredDocument) => VizInput | ValidationError[];

/** The marks one host draws, by name and then by version. */
export type CustomMarks = Record<string, Record<number, ExpandMark>>;

/**
 * Check a document and replace its custom mark with built-in layers.
 * Names containing `/` are custom. Every other document goes straight to `validateSpec`.
 * @throws Error if an expander returns layers that OpenChart rejects.
 */
export function expandCustomMark(input: unknown, marks: CustomMarks) {
  const mark = (input as Partial<AuthoredDocument> | null)?.mark;
  const name = typeof mark === 'string' ? mark : mark?.type;
  if (typeof name !== 'string' || !name.includes('/')) return validateSpec(input);

  const versions = marks[name];
  if (!versions) {
    return failed({
      path: typeof mark === 'string' ? '/mark' : '/mark/type',
      code: 'INVALID_VALUE',
      message: `This host does not draw the custom mark "${name}".`,
      suggestion: `Add an expander for "${name}" to the host. It draws: ${Object.keys(marks).join(', ') || 'no custom marks'}.`,
    });
  }
  const version = typeof mark === 'string' ? undefined : mark?.version;
  const expand = typeof version === 'number' ? versions[version] : undefined;
  if (!expand) {
    return failed({
      path: typeof mark === 'string' ? '/mark' : '/mark/version',
      code: version === undefined ? 'MISSING_FIELD' : 'INVALID_VALUE',
      message: `This host cannot draw "${name}" version ${JSON.stringify(version) ?? '(not set)'}.`,
      suggestion: `Set mark to {"type": "${name}", "version": <n>}. This host draws version ${Object.keys(versions).join(', ')}.`,
    });
  }

  const expanded = expand(input as AuthoredDocument);
  if (Array.isArray(expanded)) return failed(...expanded);
  const result = validateSpec(expanded);
  // Properties outside the layers keep their authored path. An error inside a
  // layer is a bug in the expander, because the author never wrote that layer.
  const internal = result.errors.find((error) => error.path.startsWith('/layer'));
  if (internal) {
    throw new Error(
      `The "${name}" expander built an invalid layer at ${internal.path}: ${internal.message}`,
    );
  }
  return result;
}

function failed(...errors: ValidationError[]) {
  return { valid: false as const, spec: null, errors };
}
```

### 2. Expand the mark

The expander checks the document before it computes anything. A strip plot takes the same x, y and color channels as a box plot, so `checkDocument` runs `validateSpec` on the author's document with `mark: "point"`. A misspelled column or a bad scale is then reported at the path the author wrote. The remaining checks cover rules that only a box plot has.

```ts
/** Box plot: quartile box, median, whiskers and outliers from one row per observation. */

import {
  buildD3Formatter,
  type DataRow,
  type EncodingChannel,
  formatNumber,
  type LayerInput,
} from '@opendata-ai/openchart-core';
import { type ValidationError, validateSpec } from '@opendata-ai/openchart-engine';
import type { AuthoredDocument, ExpandMark } from './expand';

/** Columns this recipe adds to each summary row. */
const SUMMARY_COLUMNS = [
  'boxLow',
  'boxQ1',
  'boxMedian',
  'boxQ3',
  'boxHigh',
  'boxCount',
  'boxOutliers',
  'boxText',
];

type Channels = Record<'x' | 'y' | 'color', EncodingChannel>;

/** Version 1: horizontal boxes with whiskers to the furthest value within 1.5 IQR. */
export const expandBoxplot: ExpandMark = (document) => {
  const { mark: _mark, data, encoding, ...figure } = document;
  const errors = checkDocument(document);
  if (errors.length) return errors;

  const { x, y, color } = encoding as Channels;
  const rows = Array.isArray(data) ? data : data.values;
  const groups = new Map<string, DataRow[]>();
  for (const row of rows) {
    if (measured(row[x.field]) === undefined || row[y.field] == null) continue;
    const name = String(row[y.field]);
    const group = groups.get(name);
    if (group) group.push(row);
    else groups.set(name, [row]);
  }
  if (!groups.size) {
    return [
      {
        path: '/encoding/x/field',
        code: 'EMPTY_DATA',
        message: `No row has both a number in "${x.field}" and a value in "${y.field}".`,
        suggestion: 'Provide at least one measured row.',
      },
    ];
  }
  const mixed =
    color && [...groups].find(([, g]) => new Set(g.map((r) => r[color.field])).size > 1);
  if (mixed) {
    return [
      {
        path: '/encoding/color/field',
        code: 'ENCODING_MISMATCH',
        message: `"${mixed[0]}" has more than one value of "${color.field}", so its box has no single color.`,
        suggestion: `Color by "${y.field}" or by a field that is constant within it.`,
      },
    ];
  }

  const pattern = x.format ?? (x.axis || undefined)?.format;
  const format = (pattern && buildD3Formatter(pattern)) || formatNumber;
  const boxes: DataRow[] = [];
  const outliers: DataRow[] = [];
  for (const [name, group] of groups) {
    const measure = (row: DataRow) => measured(row[x.field]) as number;
    const { fences, ...box } = summarize(group.map(measure));
    const outside = group.filter((row) => measure(row) < fences[0] || measure(row) > fences[1]);
    for (const row of outside) outliers.push(row);
    boxes.push({
      ...box,
      boxOutliers: outside.map((row) => format(measure(row))).join(', ') || 'None',
      [y.field]: group[0][y.field],
      ...(color && { [color.field]: group[0][color.field] }),
      boxText: `${name}: median ${format(box.boxMedian)}, middle half ${format(box.boxQ1)} to ${format(box.boxQ3)}, whiskers ${format(box.boxLow)} to ${format(box.boxHigh)}, ${group.length} values`,
    });
  }

  // Each layer repeats the authored x so its axis, scale and title still apply.
  const title = x.title ?? x.field;
  const axis = x.axis === false || x.axis === null ? x.axis : { title, ...x.axis };
  const at = (field: string, label: string) => ({ ...x, field, title: label, axis });
  const end = (field: string, label: string) =>
    ({ field, title: label, type: 'quantitative' }) as const;
  const stat = (field: string, label: string) => ({
    ...end(field, label),
    ...(pattern && { format: pattern }),
  });
  // The box and its median describe one summary, so they share a tooltip and label.
  const summary = {
    description: { field: 'boxText', type: 'nominal' },
    tooltip: [
      stat('boxHigh', 'Upper whisker'),
      stat('boxQ3', 'Upper quartile'),
      stat('boxMedian', 'Median'),
      stat('boxQ1', 'Lower quartile'),
      stat('boxLow', 'Lower whisker'),
      end('boxCount', 'Values'),
    ],
  };
  const layers = [
    {
      mark: { type: 'errorbar', ticks: true, strokeWidth: 1.5, opacity: 1 },
      encoding: { x: at('boxLow', 'Lower whisker'), x2: end('boxHigh', 'Upper whisker') },
    },
    {
      mark: { type: 'range', style: 'bar' },
      encoding: {
        x: at('boxQ1', 'Lower quartile'),
        x2: end('boxQ3', 'Upper quartile'),
        ...summary,
      },
    },
    {
      // A dot in the box color. Its default outline matches the background, so it shows on the box.
      mark: { type: 'point', size: 4, fillOpacity: 1, strokeWidth: 2 },
      encoding: {
        x: at('boxMedian', 'Median'),
        key: { field: y.field, type: y.type },
        ...summary,
      },
    },
    ...(outliers.length
      ? [{ mark: { type: 'point', size: 3 }, data: outliers, encoding: { x: at(x.field, title) } }]
      : []),
  ];
  // OpenChart would describe the layers one by one, so name the figure unless the author did.
  const description = `Box plot of ${title} by ${y.title ?? y.field}, ${boxes.length} boxes.`;
  return {
    ...figure,
    a11y: { description, ...(figure.a11y as object) },
    data: boxes,
    encoding: { y, ...(color && { color }) },
    layer: layers,
  } as LayerInput;
};

/** Check the authored channels as a strip plot, which takes the same x, y and color. */
function checkDocument({ mark, encoding, ...rest }: AuthoredDocument): ValidationError[] {
  const errors: ValidationError[] = [];
  const reject = (path: string, message: string, suggestion: string) =>
    errors.push({ path, code: 'INVALID_VALUE', message, suggestion });

  for (const key of Object.keys(mark)) {
    if (key !== 'type' && key !== 'version')
      reject(`/mark/${key}`, `A box plot has no "${key}" option.`, `Remove "${key}" from mark.`);
  }
  if (rest.transform)
    reject(
      '/transform',
      'A box plot reads its rows before OpenChart runs transforms.',
      'Transform the rows in the host and pass the result as data.',
    );
  const channels = (encoding ?? {}) as Channels;
  for (const channel of Object.keys(channels)) {
    if (!['x', 'y', 'color'].includes(channel))
      reject(
        `/encoding/${channel}`,
        `A box plot has no "${channel}" channel.`,
        'Use x for the measure, y for the category and color for groups of categories.',
      );
  }
  const allowed = { x: ['quantitative'], y: ['nominal', 'ordinal'], color: ['nominal', 'ordinal'] };
  for (const [name, types] of Object.entries(allowed)) {
    const channel = channels[name as keyof Channels];
    if (!channel && name === 'color') continue;
    if (!types.includes(channel?.type))
      reject(
        channel ? `/encoding/${name}/type` : `/encoding/${name}`,
        `A box plot needs a ${types.join(' or ')} field on ${name}.`,
        `Set encoding.${name} to { "field": "...", "type": "${types[0]}" }.`,
      );
    for (const option of ['aggregate', 'bin', 'timeUnit'] as const) {
      if (channel?.[option])
        reject(
          `/encoding/${name}/${option}`,
          `A box plot summarizes raw rows, so ${name} cannot set "${option}".`,
          `Remove "${option}" and pass one row per observation.`,
        );
    }
  }
  for (const name of ['y', 'color'] as const) {
    const field = channels[name]?.field;
    if (SUMMARY_COLUMNS.includes(field))
      reject(
        `/encoding/${name}/field`,
        `The box plot writes its own "${field}" column, so ${name} cannot use that name.`,
        `Rename the column in data and in encoding.${name}.field.`,
      );
  }
  const sort = channels.y?.sort;
  if (sort === 'x' || sort === '-x' || (typeof sort === 'object' && sort && !Array.isArray(sort)))
    reject(
      '/encoding/y/sort',
      'A box plot cannot sort by a field or by x, because its rows are summarized first.',
      'List the categories in order, such as ["A", "B"].',
    );
  if (errors.length) return errors;
  return validateSpec({ ...rest, mark: 'point', encoding }).errors;
}

/** Read a number the way OpenChart does: missing and nonnumeric values are not zero. */
function measured(value: unknown): number | undefined {
  if (typeof value === 'string' ? !value.trim() : typeof value !== 'number') return undefined;
  const number = Number(value);
  return Number.isFinite(number) ? number : undefined;
}

/**
 * Linearly interpolated quartiles, matching OpenChart's q1, median and q3 aggregates.
 * Values outside the fences are outliers. A whisker never ends inside the box.
 */
function summarize(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  const quantile = (p: number) => {
    const position = (sorted.length - 1) * p;
    const below = Math.floor(position);
    const next = sorted[Math.min(below + 1, sorted.length - 1)];
    return sorted[below] + (next - sorted[below]) * (position - below);
  };
  const [boxQ1, boxMedian, boxQ3] = [quantile(0.25), quantile(0.5), quantile(0.75)];
  const reach = 1.5 * (boxQ3 - boxQ1);
  const fences = [boxQ1 - reach, boxQ3 + reach];
  const within = sorted.filter((v) => v >= fences[0] && v <= fences[1]);
  return {
    fences,
    boxLow: Math.min(within[0], boxQ1),
    boxQ1,
    boxMedian,
    boxQ3,
    boxHigh: Math.max(within[within.length - 1], boxQ3),
    boxCount: sorted.length,
  };
}
```

### 3. Keep the last good chart

```ts
/** One chart that accepts custom marks and keeps its last good view. */

import { isChartSpec, isLayerSpec } from '@opendata-ai/openchart-core';
import type { ValidationError } from '@opendata-ai/openchart-engine';
import { type ChartInstance, createChart, type MountOptions } from '@opendata-ai/openchart-vanilla';
import { type CustomMarks, expandCustomMark } from './expand';

/** Mount options plus the marks this host draws and where it reports errors. */
export interface CustomMarkHostOptions extends MountOptions {
  marks: CustomMarks;
  onErrors: (errors: ValidationError[]) => void;
}

/** Draw authored chart documents in a container. A rejected document changes nothing. */
export function createCustomMarkHost(
  container: HTMLElement,
  { marks, onErrors, ...options }: CustomMarkHostOptions,
) {
  let chart: ChartInstance | undefined;
  return {
    /** The mounted chart, for exports and events. */
    get chart() {
      return chart;
    },
    /** Mount or update the chart. Returns false after reporting errors. */
    render(document: unknown): boolean {
      const { spec, errors } = expandCustomMark(document, marks);
      if (!spec) {
        onErrors(errors);
        return false;
      }
      if (!isChartSpec(spec) && !isLayerSpec(spec)) throw new TypeError('Expected a chart.');
      if (chart) chart.update(spec);
      else chart = createChart(container, spec, options);
      return true;
    },
    destroy(): void {
      chart?.destroy();
      chart = undefined;
    },
  };
}
```

### 4. Draw a document

```ts
/** A saved box plot and the host that draws it. */

import type { DataRow, TableSpec } from '@opendata-ai/openchart-core';
import { expandBoxplot } from './boxplot';
import { type CustomMarks, expandCustomMark } from './expand';
import { createCustomMarkHost } from './host';

const minutes = {
  Harbor: [12, 18, 21, 24, 26, 31, 34, 72],
  Hillside: [20, 28, 33, 38, 41, 47, 52],
  Riverside: [9, 14, 15, 17, 19, 22, 25],
};

/** Save this document. It holds the authored mark and rows, never the expanded layers. */
export const clinicWaits = {
  mark: { type: 'newsroom/boxplot', version: 1 },
  data: Object.entries(minutes).flatMap(([clinic, waits]) =>
    waits.map((wait) => ({ clinic, wait })),
  ),
  encoding: {
    x: { field: 'wait', type: 'quantitative', title: 'Minutes waited', axis: { format: '.0f' } },
    y: { field: 'clinic', type: 'nominal', title: 'Clinic' },
  },
  chrome: { title: 'Hillside patients wait longest', source: 'Illustrative data' },
};

/** Keep a version for as long as saved documents name it. */
export const marks: CustomMarks = { 'newsroom/boxplot': { 1: expandBoxplot } };

/** Draw the chart and report anything the author has to fix. */
export function drawClinicWaits(container: HTMLElement) {
  const host = createCustomMarkHost(container, {
    marks,
    onErrors: (errors) => {
      for (const { path, message, suggestion } of errors)
        console.error(`${path}: ${message} ${suggestion}`);
    },
  });
  host.render(clinicWaits);
  return host;
}

/** A table with every drawn value, for `createTable` or `renderStaticSVG`. */
export function clinicWaitsTable(): TableSpec {
  const { spec } = expandCustomMark(clinicWaits, marks);
  return {
    type: 'table',
    data: (spec as { data: DataRow[] }).data,
    columns: [
      { key: 'clinic', label: 'Clinic' },
      { key: 'boxLow', label: 'Lower whisker' },
      { key: 'boxQ1', label: 'Lower quartile' },
      { key: 'boxMedian', label: 'Median' },
      { key: 'boxQ3', label: 'Upper quartile' },
      { key: 'boxHigh', label: 'Upper whisker' },
      { key: 'boxCount', label: 'Values' },
      { key: 'boxOutliers', label: 'Outliers' },
    ],
  };
}
```

On a server, expand the document and pass the result to [`renderStaticSVG`](static-rendering.md).

```ts
/** The same document on a server, with no DOM. */

import { isLayerSpec } from '@opendata-ai/openchart-core';
import { renderStaticSVG } from '@opendata-ai/openchart-vanilla/static';
import { clinicWaits, marks } from './clinic-waits';
import { expandCustomMark } from './expand';

/** @throws Error listing each authored path when the document is invalid. */
export function renderClinicWaits(): string {
  const { spec, errors } = expandCustomMark(clinicWaits, marks);
  if (!spec) throw new Error(errors.map((e) => `${e.path}: ${e.message}`).join('\n'));
  if (!isLayerSpec(spec)) throw new TypeError('Expected the layers of a box plot.');
  return renderStaticSVG(spec, { width: 640, height: 400 });
}
```

### 5. Use it in a framework

`expandCustomMark` can return any kind of OpenChart spec, and `<Chart>` takes only charts and layers. Narrow the type with `isChartSpec(spec) || isLayerSpec(spec)` before you pass it on. The same check works in React, Vue and Svelte. In React:

```tsx
/** The same document in React. Vue and Svelte take the same `spec` prop. */

import { isChartSpec, isLayerSpec } from '@opendata-ai/openchart-core';
import { Chart } from '@opendata-ai/openchart-react';
import { useMemo } from 'react';
import type { CustomMarks } from './expand';
import { expandCustomMark } from './expand';

/** Draw a chart document, or list what its author has to fix. */
export function CustomMarkChart({ document, marks }: { document: unknown; marks: CustomMarks }) {
  const { spec, errors } = useMemo(() => expandCustomMark(document, marks), [document, marks]);
  if (!spec) {
    return (
      <ul>
        {errors.map(({ path, message }) => (
          <li key={path + message}>{`${path}: ${message}`}</li>
        ))}
      </ul>
    );
  }
  if (!isChartSpec(spec) && !isLayerSpec(spec)) return <p>This document is not a chart.</p>;
  return <Chart spec={spec} />;
}
```

## What works

The tests beside the recipe check each of these.

| Concern | Result |
| --- | --- |
| Validation | Errors carry the authored path, such as `/encoding/x/field`, with a suggestion. A layer that OpenChart rejects throws, because that is a bug in the expander. |
| Tooltips | The box and its median show the same five statistics and the number of values. Outliers show their own value. |
| Keyboard | Arrow keys visit every box, then every median, then the outliers. |
| Screen reader labels | Each box reads as one sentence with its median, middle half and whiskers. The figure's label names a box plot. |
| Legend | With `color`, each group gets one entry. Hiding an entry hides the box, whiskers, median and outliers together. |
| Layout | The parts stay aligned at 330 and 680 pixels wide with 12 and 14 pixel tick labels. |
| Updates | `chart.update()` accepts the new expansion. A rejected document leaves the current chart untouched. |
| Export | Live SVG and static SVG draw the same boxes. CSV has one row per box, with its statistics and outliers. |
| Saving | You save the authored document. Expanding a saved and reloaded copy gives the same layout. |

A plain OpenChart host that receives the document reports `"newsroom/boxplot" is not a valid mark type` at `/mark`.

## Limits

- The hidden data table has a block of rows for each layer. It leaves out `x2`, so the upper quartile and upper whisker are missing. Each box still announces both values. For a table with every statistic, the number of values and the outliers, set `a11y: { "table": false }` and draw `clinicWaitsTable()` next to the chart with `createTable`.
- Keyboard order follows the layers. You can't group a box with its own median and outliers.
- CSV export leaves out the raw observations.
- Click and hover events report the summary row for a box, not the observations behind it.
- The recipe takes only x, y and color, so a `facet`, `row` or `column` channel is an error. So is `overrides`, which a [LayerSpec](reference/layer-spec.md) doesn't take at its root. Two boxes can't sit side by side in one category.
- The custom mark has to be the root of the document. It isn't recognized inside a `layer` array.
- A category or color column can't share a name with a summary column, such as `boxMedian`. The recipe reports an error at its `field`.
- Published JSON Schemas and the TypeScript spec types reject the authored document. Your host owns its type.
- Layers share one kind of axis in each direction. A violin plot needs a category axis for its groups and a measured one for its curves, so it fails with `Layers require matching y-field types.`
- You can only use shapes a built-in mark draws. A hexbin has no built-in polygon to use. For these, draw your own SVG.

## Renderer overrides

`registerChartRenderer` changes how an existing mark is drawn. It can't add a mark: `registerChartRenderer('newsroom/boxplot', fn)` throws `Unknown chart renderer key "newsroom/boxplot"`, and validation accepts only built-in mark names.

An override is also shared. It reaches every chart that uses the same copy of the engine until you dispose it, so it isn't safe for one server request among many. See [Chart renderer registry](../packages/engine/README.md#chart-renderer-registry).

## Why there is no plugin runtime

A box plot can be composed from built-in marks, so the prototype shows that expansion covers composite marks without an OpenChart change. Violin plots and hexbins remain unsupported. A plugin runtime that could draw them would have to open up most of the compiler. These figures are from commit `befbed55`, at version 10.0.0-rc.3.

| Area | What a runtime would need |
| --- | --- |
| Registries | A list of marks passed through each compile. Today's overrides are one module-level map in [`registry.ts`](../packages/engine/src/charts/registry.ts), read by the chart, facet, playback and series summary code. |
| Mark behavior | A public way to declare scales, margins, legends, tooltips and defaults. The core, engine and vanilla sources compare `markType` with a literal name 103 times across 37 files, such as [`scales.ts`](../packages/engine/src/layout/scales.ts) and [`plan.ts`](../packages/engine/src/layout/plan.ts). An unknown mark matches none of them. |
| Validation and schema | A second way to check documents. The engine uses [structural rules](../packages/engine/src/compiler/authored/generated/rules.ts) generated from the published schemas when OpenChart is built. Both are closed to unknown marks and fields, and `MARK_TYPES` and `MARK_ENCODING_RULES` list the 19 built-in marks. |
| Drawing | Either limit plugins to the eight existing [layout primitives](../packages/core/src/types/layout.ts), which is what expansion already offers, or let them add shapes. A new shape needs SVG drawing, update transitions, hit testing and labels of its own. |
| Static rendering | The same plugin on the server, drawing through the render context, because there is no `document`. Expansion needs nothing extra. |
| Versioning | A stable public contract. A `ChartRenderer` takes eight positional arguments, including resolved scales and a bar label plan whose types aren't exported. Those types would have to stay stable across minor releases. |
| Trust | A rule for code named by a document. With expansion, a document only selects a function the host already imported. A plugin runtime needs the same rule and must never fetch code. |

### Bundle size

These sizes come from a clean `bun run build`, with each import bundled by esbuild 0.27.3 using `bundle: true`, `minify: true`, `format: 'esm'`, `platform: 'browser'` and `external: ['gifenc']`. 1 kB is 1,000 bytes. Without `splitting`, the file includes modules that normally load on demand, so the sizes are higher than the ones `bun run check:tree-shaking` reports.

| Import | Minified | Gzip |
| --- | --- | --- |
| `createChart` | 975.3 kB | 334.8 kB |
| `createChart` and `validateSpec` | 1,051.8 kB | 357.0 kB |
| The recipe's host and box plot | 1,057.7 kB | 359.4 kB |

An ordinary chart pays nothing for this recipe, since nothing was added to OpenChart. A page that uses it pays 82.4 kB (24.6 kB gzip) over `createChart`. Most of that is `validateSpec`, which covers every kind of document. The recipe's own code is 5.9 kB (2.4 kB gzip).

The full cost of a runtime is unknown because none was built. If plugins supplied JSON Schemas to check in the browser, a validator such as Ajv 8.20.0 would add 117.5 kB (36.1 kB gzip).

## What would reopen the decision

Any one of these is enough to look again:

- Two marks in real use that expansion can't draw, each with a published example and a reason the built-in marks can't be extended to cover it.
- Two independent projects that maintain expanders for the same mark and hit the same limit from this page.
- A composite mark that needs per-observation events, or keyboard order by category, and can't ship without them.

A useful mark that expands cleanly is a case for making it a built-in mark. Missing table columns and keyboard order are better fixed in layers, where every layered chart benefits.
