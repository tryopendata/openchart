---
title: "LayerSpec"
description: "LayerSpec fields for overlaying several marks on shared scales, and what each layer inherits."
section: spec
order: 3
---

# LayerSpec

A `LayerSpec` draws several chart specs on one set of axes: a line over an area, points over a line, a rule at a target value. Children read the nearest data source, replace inherited channels by name and run all ancestor transforms before their own. A spec with a `layer` array is a `LayerSpec`. To build layers from a mark of your own, see [Custom marks](../custom-marks.md).

See it: [Layers](https://openchart.steamfield.io/docs/composition/layers/) and [Trendlines](https://openchart.steamfield.io/docs/correlation/trendlines/).

## LayerSpec

Use `LayerInput` for authored documents. A child can consist of just `{ mark: "point" }` if it inherits the needed rows and channels. Each leaf must have everything its mark requires after inheritance.

Use `compileChart(input, options)` or `compileLayer(input, options)` to draw every layer. To see what each layer inherits and where it was written, use [`inspectSpec`](#inspect-a-document). `compile(input)` validates every leaf and returns only the first normalized leaf with a warning. The low-level `normalizeSpec` helper expects canonical input and a warnings array. It makes the same projection.

| Field          | Type                         | Default     | Description                                                                                   |
| -------------- | ---------------------------- | ----------- | --------------------------------------------------------------------------------------------- |
| `layer`        | Array of charts or layers | (required)  | Array of child chart specs. Nesting is supported.                                             |
| `data`         | `DataRow[]` or `{ values: DataRow[] }` | `undefined` | Shared data inherited by children that don't define their own.                                |
| `encoding`     | `Encoding`                   | `undefined` | Shared encoding inherited by children. Child channels override parent channels.               |
| `transform`    | `Transform[]`                | `undefined` | Shared transforms. Parent transforms run before child transforms.                             |
| `chrome`       | `Chrome`                     | `undefined` | Editorial text (title, subtitle, source, etc.) for the layered view.                          |
| `annotations`  | `Annotation[]`               | `undefined` | The chart uses the root annotations or, if omitted, the first layer's. Only those [reference lines](./annotations.md#reflineannotation) can extend a shared axis, even if the first layer has no visible rows. The compiler warns about annotations on later layers and skips them. |
| `labels` | `LabelSpec` | `undefined` | Figure label configuration; explicit composed `content` propagates to bar/range leaves without child labels. |
| `display` | `'full' \| 'sparkline'` | first leaf, then `'full'` | Shared display defaults, including layered compact cells. |
| `a11y` | `A11yConfig` | first leaf | Figure name, live table and visibility. |
| `frame` | `FrameConfig` | first leaf, then automatic | Shared fixed plot margins. |
| `endpointLabels` | `boolean \| EndpointLabelsConfig` | inherited/automatic | Propagates to children that omit it. See [Endpoint labels](./chrome.md#endpoint-labels). |
| `legend`       | `LegendConfig`               | `undefined` | Legend display configuration.                                                                 |
| `responsive`   | `boolean \| ResponsiveConfig` | `undefined` | Same as `ChartSpec.responsive`. When omitted, the first leaf's value applies.                 |
| `theme`        | `ThemeConfig`                | `undefined` | Theme overrides.                                                                              |
| `watermark`    | `boolean`                    | `true`      | Whether to show the watermark. Defaults to `true`; auto-hides when the container is under 200px tall unless explicitly set. |
| `resolve`      | `ResolveConfig`              | `undefined` | Shared by default. Either y or x can be independent. See [Resolution](#resolution). |
| `hiddenSeries` | `string[]`                   | `undefined` | Series names to hide from rendering.                                                          |
| `animation`    | `AnimationSpec`              | on | Animation configuration. On by default; `false` disables it. See [Animation](./animation.md#animation-1). |

**Figure inheritance:** `display`, `a11y` and `frame` flow through nested layers to leaves that omit them. A child can replace each inherited value; these objects are not merged property by property. The composed figure uses its root value, falling back to the first flattened leaf.

Root `labels` likewise controls the composed figure. A parent labels object with explicit `content` is inherited only by bar and range leaves without their own `labels`; interval peers such as ticks do not inherit inapplicable composed-label options. Other parent labels configurations are not copied to every leaf. Child `labels` wins as a whole.

### Resolution

Shared positions use one pixel mapping across the transformed layers. Categories follow the first layer's order, then unseen categories in layer order. An overlay on a bar uses the band center. A shared temporal domain spans the layers. An explicit domain controls the shared scale. Conflicting domains, transforms on the scale or explicit orders fail validation.

OpenChart supports a subset of [Vega-Lite resolution](https://vega.github.io/vega-lite/docs/resolve.html). Either y or x can be independent, never both, and the layer must flatten to exactly two leaf charts. Set it at the root. An explicit `resolve.axis` for the same channel must agree. Independent color, size and legend policies are unsupported.

`resolve: { scale: { y: "independent" } }` draws two y axes over one compatible x. The first leaf uses the left axis and the second the right.

#### Independent x

`resolve: { scale: { x: "independent" } }` draws two x axes over one compatible y. The first leaf uses the bottom axis and the second the top. Each leaf keeps its own x type, domain, `sort`, `nice`, `reverse` and breakpoint overrides, and equal y values land on the same height.

```ts
const spec = {
  data: readings, // rows of { depth, temperature, salinity }
  resolve: { scale: { x: 'independent' } },
  encoding: { y: { field: 'depth', type: 'quantitative', scale: { reverse: true } } },
  layer: [
    {
      mark: { type: 'point', fill: '#c2410c' },
      encoding: {
        x: {
          field: 'temperature',
          type: 'quantitative',
          axis: { title: 'Temperature (°C)', labelColor: '#c2410c' },
        },
      },
    },
    {
      mark: { type: 'point', fill: '#0e7490' },
      encoding: {
        x: {
          field: 'salinity',
          type: 'quantitative',
          axis: { title: 'Salinity (PSU)', labelColor: '#0e7490' },
        },
      },
    },
  ],
};
```

Title both axes, and match each `axis.labelColor` to its marks. The top axis draws no gridlines, since they would cross the bottom axis's at unrelated values. Y tick labels sit in the gutter unless you set `axis.tickPosition`. When neither linear x axis sets a domain or `reverse` and both ranges contain zero, the two zeros line up, unless one range ends at zero, such as −5 to 0 beside 0 to 10.

In a chart too short for both titles, the top axis title is dropped first, then the bottom one. Tooltips still name the fields.

Tooltips, keyboard labels and the reader's table use the x field of the mark's own layer. On two line layers, the crosshair follows the line nearest the pointer and lists that layer's values only, skipping a layer with no point near the pointer's x. The left and right arrow keys move along one layer, and up and down step through that layer's series before moving to the other layer.

These fail validation, with the error at the setting to change:

- `x` and `y` both independent, or a third leaf.
- `axis.orient: "top"` on the first leaf's x, or `"bottom"` on the second's. Reorder `layer` to swap the axes.
- Any annotation with an x position. It has no field to say which axis it means. A `refline` or `range` that sets only y values is fine. OpenChart trims ranges to the plot and keeps labels inside to avoid the top axis.

Use it for one measure over two periods, or two readings taken at the same depths or for the same categories. Where the two sets of marks cross depends on the domains, so it says nothing about the data. If readers would compare the two measures with each other, split them into [panels](#facets) instead: put the measure name in a `column` channel and set `resolve.scale.x` to `"independent"`. The [Two axes page](https://openchart.steamfield.io/docs/composition/two-axes/) shows both.

A quantitative color key covers the visible observations across layers. Size uses a shared scale for marks with the same size mapping. For example, two point layers compare areas on the same scale, even with independent y axes. For each shared color or size setting, the first explicit value in layer order wins. Use the same units across layers.

### Facets

Put `facet`, `row` or `column` in the root `encoding` to draw every layer in each panel. Layers can have their own data as long as it carries the facet field. A panel appears for each value found in any layer, and a layer with no rows for a panel draws nothing there. Panels sort by value. With `sort: null` they follow the first layer's data, then values found only in later layers.

`resolve.scale.x` and `resolve.scale.y` set sharing between panels, with the [defaults for each facet channel](encoding.md#faceting). Layers inside a panel always share both scales, so setting either to `"independent"` warns when the layers measure different fields on that axis. An independent axis is left out of a panel with no values for it. The first layer supplies the axes.

These fail validation, with the error at the setting to change:

- A layer without the facet, or with a different field, channel, `sort` or `columns`.
- A second y axis inside the panels, including `axis.orient` on one layer.
- The `arc`, `waffle`, `calendar` and `parliament` marks, `mark.mirror`, `labels.placement`, `youDrawIt` and `display: "sparkline"`.

Points always draw as SVG in panels.

**Encoding inheritance:** Parent `encoding` channels are merged into child layers. A child channel overrides the parent on the same key, so you can share `x` across layers while varying `y` and `mark`. [`inspectSpec`](#inspect-a-document) reports which layer supplied each property.

```ts
const spec = {
  layer: [
    {
      mark: 'area',
      data: revenueData,
      encoding: {
        x: { field: 'date', type: 'temporal' },
        y: { field: 'revenue', type: 'quantitative' },
      },
    },
    {
      mark: 'line',
      data: targetData,
      encoding: {
        x: { field: 'date', type: 'temporal' },
        y: { field: 'target', type: 'quantitative' },
      },
    },
  ],
  chrome: { title: 'Revenue vs target' },
};
```

## Inspect a document

`inspectSpec(input)` returns what a chart or layer resolves to before layout, with a JSON Pointer to the authored source of each value. Use it to find which layer supplies a field, which step creates a measure and where to write a correction.

```ts
import { type InspectedChart, type InspectedNode, inspectSpec } from '@opendata-ai/openchart-engine';

const spec = {
  data: [
    { month: '2024-01', amount: 120 },
    { month: '2024-02', amount: 90 },
  ],
  encoding: { x: { field: 'month', type: 'ordinal' } },
  layer: [
    {
      transform: [{ calculate: { op: '*', field: 'amount', value: 2 }, as: 'double' }],
      encoding: { y: { field: 'double', type: 'quantitative' } },
      layer: [
        { mark: 'line' },
        { mark: 'point', overrides: { compact: { encoding: { y: { axis: { tickCount: 3 } } } } } },
      ],
    },
  ],
};

function charts(node: InspectedNode): InspectedChart[] {
  return node.kind === 'chart' ? [node] : node.children.flatMap(charts);
}

const result = inspectSpec(spec, { width: 360 });
if (!result.valid) throw new Error(result.errors.map((error) => error.path).join(', '));

for (const { pointer, mark, channels, fields } of charts(result.root)) {
  console.log(pointer, mark.authored);
  console.log('  x is set at', channels.x?.origins['/field']?.pointer);
  console.log('  y is set at', channels.y?.origins['/field']?.pointer);
  console.log('  y ticks are set at', channels.y?.origins['/axis/tickCount']?.pointer);
  for (const field of fields) console.log(`  ${field.field} comes from`, field.pointer);
}
```

It prints:

```text
/layer/0/layer/0 line
  x is set at /encoding/x/field
  y is set at /layer/0/encoding/y/field
  y ticks are set at undefined
  month comes from /data
  double comes from /layer/0/transform/0
/layer/0/layer/1 point
  x is set at /encoding/x/field
  y is set at /layer/0/encoding/y/field
  y ticks are set at /layer/0/layer/1/overrides/compact/encoding/y/axis/tickCount
  month comes from /data
  double comes from /layer/0/transform/0
```

`result.root` is a `layer` node with `children` in authored order, or a `chart` node. A chart node has:

| Field | Description |
| --- | --- |
| `pointer` | The chart's place in the document. The root is `''`. |
| `data` | The `pointer` and `count` of the source rows. Rows are never copied, so the result stays small for large data. |
| `mark` | `authored` is the type as written. `definition` is the mark that draws, such as `bar` for a `histogram`. It includes constants from channels such as `color: { value: "red" }`. |
| `channels` | Each effective channel's `definition`, and the `origins` of its properties keyed by pointer within it, such as `/field` or `/axis/title`. |
| `fields` | Each column a channel reads through its `field` or its `condition`. A source column points at the rows. A `derived` one points at the transform or shorthand that creates it. |
| `transforms` | Inherited steps from the root down, then the chart's own, then steps generated by `bin`, `timeUnit`, `aggregate` or a mark. |
| `breakpoint` | The breakpoint used, when you asked for a size. |
| `overrides` | Without a size, each breakpoint's `patch`, its `pointer` and the `pointers` of the properties it sets. |

An origin with `derived: true` marks a value the compiler worked out, such as an inferred type. Its pointer names the authored value behind it: the `aggregate` for a generated field name, or the field for an inferred type. When several authored values are behind it, `inputs` lists all of their pointers, the operation first. A sum whose field a breakpoint patch replaces lists the base `aggregate` and the patch's `field`. A column that a `histogram` or `density` mark generates points at the mark.

Without a second argument, `channels` holds the base channels and no breakpoint is chosen. Pass `{ width }` in pixels or `{ breakpoint: "compact" }` to merge the matching patch. If the root or the chart itself sets a `width`, that decides, as it does when the chart is drawn.

An invalid or cyclic document returns `{ valid: false, errors, root: null }` with the same errors as [`validateSpec`](json-schema.md#validation). `inspectSpec` doesn't throw and doesn't change its input. Tables, maps, graphs, sankeys, tile maps, bar lists and races return an error at `/type`, because they have no layers or inherited channels.

No transform runs, so some results come only from `compileChart`: errors that depend on transformed rows, scale domains fitted to the data, sorted category order, theme colors and the mark defaults of a sparkline. Figure settings such as `chrome` and `legend` aren't in the tree. The figure inheritance rules above describe how they resolve. `compile(input).spec` still returns only the first leaf, and `flattenLayers` returns merged leaves without origins.
