---
title: "Encoding"
description: "Encoding channels, field types, aggregates, axis and scale settings, and faceting into small multiples."
section: spec
order: 4
---

# Encoding

`encoding` maps data fields to visual channels: which field goes on x, which on y, which sets color or size. Each channel also carries the field's type and its axis, scale and format settings. The facet channels split one chart into small multiples.

See it: [Encoding channels](https://openchart.steamfield.io/docs/the-spec/encoding/), [Field types and scales](https://openchart.steamfield.io/docs/the-spec/scales/), [Axes](https://openchart.steamfield.io/docs/the-spec/axes/) and [Facets](https://openchart.steamfield.io/docs/composition/facets/).

## Encoding

Maps data fields to visual channels. Source: `core/src/types/spec.ts`.

```ts
interface Encoding {
  x?: EncodingChannel;
  y?: EncodingChannel;
  x2?: EncodingChannel;
  y2?: EncodingChannel;
  color?: EncodingChannel | { value: string };
  size?: SizeChannel | ConditionalValueDef | { value: number }; // sizeUnit -- see Point sizes and units
  theta?: EncodingChannel; // arc/waffle/parliament quantitative value
  detail?: EncodingChannel;
  key?: EncodingChannel; // Row identity for marks such as scatter points
  order?: OrderEncoding; // area stack order only
  description?: DescriptionEncoding;
  facet?: FacetChannel;   // small multiples -- see Faceting
  row?: FacetChannel;     // vertical facet stack -- see Faceting
  column?: FacetChannel;  // horizontal facet row -- see Faceting
}
```

Which channels are required depends on the chart type. See [Encoding by chart type](./marks.md#encoding-by-chart-type).

### EncodingChannel

| Field       | Type          | Default     | Description                                                                                    |
| ----------- | ------------- | ----------- | ---------------------------------------------------------------------------------------------- |
| `field`     | `string`      | required except for count | Column available after transforms.                                            |
| `type`      | `FieldType`   | inferred on chart fields | How to interpret values: `'quantitative'`, `'temporal'`, `'nominal'`, `'ordinal'`.             |
| `interval` | `'day' \| 'week' \| 'month' \| 'quarter' \| 'year' \| number` | inferred | Temporal position interval; see below. |
| `aggregate` | `AggregateOp` | `undefined` | See [Inline measures](#aggregateop) for supported positions and grouping. |
| `legend` | `LegendConfig` or `null` | automatic | On color or size, `null` hides that key while preserving the scale. Top-level `legend.show: false` hides all keys. Set `legend.position` on the figure for combined keys. [`orient`](./chrome.md#legend) is accepted as its Vega-Lite name. |
| `axis`      | `AxisConfig`  | `undefined` | Axis configuration. Only relevant for `x` and `y` channels.                                    |
| `scale`     | `ScaleConfig` | `undefined` | Scale configuration (domain, type, nice, zero).                                                |
| `sort` | `'ascending' \| 'descending' \| null \| 'x' \| '-x' \| 'y' \| '-y' \| string[] \| SortByField` | data order | Order of a categorical scale domain. See [Sort order](#sort-order). |
| `stack`     | `boolean \| 'zero' \| 'normalize' \| 'center' \| 'group' \| 'overlay' \| null` | `'zero'` for categorical bars, columns and areas | Stacking behavior for quantitative channels. `null`/`false` disables stacking (grouped bars, or overlapping areas). `'group'` and `'overlay'` apply to bars only: side by side, or one baseline and band. `'normalize'` for 100% stacked. `'center'` for streamgraph. See [Stacking](../chart-types.md#stacking). |

`interval` is accepted only on temporal position channels (`x`, `y`, `x2` or `y2`) of `bar` marks; rect, errorbar and other channel/mark combinations are rejected. A numeric interval must be finite, positive milliseconds. Temporal bars use the interval to size bands around timestamps on a continuous time scale.

Omission first looks for a calendar cadence (year, quarter, month, week, then day) whose smallest observed gap is one unit and whose other gaps are whole units. This preserves weekly cadence across daylight-saving changes and month-end runs. Otherwise it uses the smallest positive millisecond difference. With fewer than two distinct dates, it falls back to one day and warns. Dates whose spacing is not aligned with the chosen interval produce a warning. Calendar intervals follow the scale's local-time or UTC interpretation; month-based offsets clamp to the target month's last day. Numeric intervals are fixed durations.

### Area stack order

`encoding.order` takes `{ field, type?, sort? }` on area marks. It sorts series by the field value at each series' last x (for quantitative or temporal x); `sort` is `'ascending'` by default or `'descending'`. Without an order channel, highlighted series stack first in their first-seen order, except with `stack: 'center'`; otherwise first-seen order is retained. An explicit order takes precedence over highlight ordering. Direct use on other marks fails validation; an order inherited from a layer parent is ignored by non-area children. `migrateSpecV8` strips the channel, so add it after migration if needed.

### Sort order

An explicit `scale.domain` takes precedence. Otherwise sorting uses the rows after transforms. A filtered category disappears even if it appears in a sort list. A channel sort such as `"-y"` applies the target operation (sum by default) once across the whole category before splitting it into series. A tie keeps encounter order. Groups without a numeric result come last. Facets rank together on a shared scale and separately on independent scales.

Omitted `sort` and `sort: null` keep categories in first-seen data order. `'ascending'` and `'descending'` sort category values. A channel name sorts by that channel's values, with `-` for descending: `sort: '-x'` on y puts the largest horizontal bar first; `sort: '-y'` on x puts the largest column first. An explicit array lists categories first in the given order, with unlisted values following in data order. `SortByField` takes `{ field: string; op?: AggregateOp; order?: 'ascending' | 'descending' }` to sort by another field's aggregated values; `op` defaults to `'sum'` and `order` to `'ascending'`.

A categorical (band or point) y axis draws its first domain value at the top. Data order and explicit arrays therefore read top to bottom. This applies to heatmap rows, dot plots, dumbbells, beeswarm lanes and mirrored bars as well as ordinary bars. A population pyramid lists the oldest age group first. Set `scale.reverse: true` to restore bottom-to-top order. A spec that used an ascending x sort to put its largest bar on top before 9.5.0 needs `sort: '-x'`.

```ts
y: { field: 'country', type: 'nominal', sort: '-x' }
```

### DescriptionEncoding

`encoding.description` is optional (default `undefined`) and does not create a scale, axis or legend:

```ts
type DescriptionEncoding =
  | { field: string; type?: FieldType; format?: string }
  | { value: string };
```

Field `type` and `format` default to omission. String fields are retained verbatim, numeric fields use the field formatter (with optional `format`), and temporal fields/Dates use date formatting. A null or missing field value emits no authored description. `{ value }` supplies constant text. Individual data shapes receive their row text; a line/area path requires the same field value throughout its series. Mixed series values warn and omit that path's description. Add a point layer to expose per-observation text.

Static output writes a direct `<title>` on the data shape; live keyboard marks use the authored description. This channel is distinct from the figure's top-level `description` / `a11y.description` and from generated series metadata; it does not rename the series or replace its computed summary.

### FieldType

| Value          | Meaning              | Scale created   |
| -------------- | -------------------- | --------------- |
| `quantitative` | Continuous numbers   | Linear (or log) |
| `temporal`     | Dates and times      | Time            |
| `nominal`      | Unordered categories | Band/ordinal    |
| `ordinal`      | Ordered categories   | Band/ordinal    |

### AggregateOp

Use `count`, `sum`, `mean`, `median`, `min`, `max`, `variancep`, `stdevp`, `sampleVariance`, `sampleStdev`, `distinct`, `q1` or `q3`. `variance` and `stdev` are also accepted and mean the population statistics, unlike in Vega-Lite. See [population and sample spread](transforms.md#population-and-sample-spread). Count includes rows with null measurements. You can omit the field for a count. If supplied, it must exist.

OpenChart supports a subset of [Vega-Lite aggregation](https://vega.github.io/vega-lite/docs/aggregate.html). Put a measure on quantitative x or y for categorical bars, lines and points. Points can summarize both axes in one step. Histograms count rows per bin. Repeated categories alone do not request aggregation.

The engine groups by remaining positions, bin edges, panels and visible series. For [regional totals](../agent-patterns.md#10-aggregation), use nominal or ordinal color to subdivide each bar. A detail field cannot create a hidden subdivision. Normalize categories upstream. A number and a string that share the same band label can make a grouped bar ambiguous.

When facets use independent color or size scales, OpenChart omits the corresponding figure key. The same symbol can represent a different value in each panel. Use shared scales for comparisons across panels.

A stacked bar starts each sign at zero. For example, totals of −2 and 8 draw on opposite sides of zero. Centered and normalized stacks require nonnegative aggregate totals. Use `stack: 'group'` to compare signed groups side by side. Histogram series overlap by default. Set `encoding.y.stack: true` to stack counts within each bin and include the cumulative counts in the y domain.

A tooltip can show a grouping field or repeat the same field and aggregate operation. A raw row ID or description that disappears during grouping fails validation. Use an [explicit transform](transforms.md) to name additional outputs, to summarize other marks or to keep playback identity and period in the grouping. Keep `bin` and `timeUnit` off a position that already has an aggregate.

### AxisConfig

| Field       | Type      | Default           | Description                                                                   |
| ----------- | --------- | ----------------- | ----------------------------------------------------------------------------- |
| `title`     | `string`  | automatic         | Axis title, for example `axis: { title: "Revenue ($)" }`.                                     |
| `format`    | `string`  | auto              | d3-format string for tick labels, e.g. `",.0f"` for comma-separated integers. Also accepts `"ordinal"` for rank ticks (`1st, 2nd, 3rd`). |
| `tickCount` | `number`  | auto              | Request a tick count without aligning ticks to the data's calendar period. |
| `tickStep` | `number \| TimeTickStep` | auto | Set the spacing in data units or calendar intervals, for example `{ interval: 'month', step: 3 }`. Overrides `tickCount`. Above 100 ticks, automatic spacing resumes. |
| `values` | `unknown[]` | auto | Supply tick positions directly. Takes precedence over `tickStep`. |
| `grid`      | `boolean` | `true` for y-axis | Whether to show gridlines for this axis.                                      |

If every date falls on January 1 at midnight, default ticks fall on year boundaries. If every date starts a calendar quarter, ticks are at least a quarter apart. Other dates on the first of the month get monthly ticks or wider spacing. OpenChart checks midnight in the scale's time zone.

A date inside a month, such as December 31, leaves the usual spacing in place. So does a domain with fewer than two period starts. Shared axes use the dates across panels or layers. Reference lines don't count as observations.

### ScaleConfig

| Field    | Type                                                                      | Default                 | Description                             |
| -------- | ------------------------------------------------------------------------- | ----------------------- | --------------------------------------- |
| `domain` | `[number, number]` or `string[]`                                          | auto | Fix both ends of a continuous axis or list the categories.               |
| `domainMin` | `number` | auto | Fixed lower bound for a continuous quantitative chart axis or a continuous or `quantize` map color scale. |
| `domainMax` | `number` | auto | Fixed upper bound for a continuous quantitative chart axis or a continuous or `quantize` map color scale. |
| `domainMid` | `number` | `undefined` | Center value for a quantitative map color scale with a diverging `scheme` or an explicit `range`. |
| `exponent` | `number` | `1` | Exponent for a `pow` chart axis or map color ramp. Map color requires a finite exponent above zero. |
| `type`   | `'linear'` \| `'log'` \| `'time'` \| `'band'` \| `'point'` \| `'ordinal'` | inferred from FieldType | Scale type override.                    |
| `nice`   | `boolean`                                                                 | `true`                  | Round domain to clean tick values.      |
| `zero`   | `boolean`                                                                 | `true` (quantitative)   | Whether the domain should include zero. |
| `reverse` | `boolean` | `false` | Reverse the scale's output direction; categorical y then reads bottom to top. |
| `range`  | `string[]` (color channels)                                               | palette-derived         | Explicit output values, e.g. exact colors. Wins over `scheme`. |
| `scheme` | `string`                                                                  | palette default         | Named color ramp (Vega-Lite aligned): sequential `blue`/`green`/`orange`/`purple`/`teal`, diverging `redBlue`/`brownTeal`; common VL aliases (`blues`, `category10`, ...) accepted. |

Set `domainMin` or `domainMax` to fix just one end of a quantitative axis. The other end still fits the data and [reference lines](./annotations.md#reflineannotation). Combining either bound with `domain` fails validation.

`scheme` is only meaningful where the compile path reads it: chart color
channels and quantitative map color. Maps accept sequential and diverging names.
Sankey, tilemap, bar list, graph, and categorical map channels never read it,
and validation rejects it there with the mechanism that family actually uses
(`theme.colors.categorical` for sankey, top-level `palette` for tilemap,
`scale.range` for graph and categorical maps). See the
[v8 migration guide](../migrating-v8.md#16-scalescheme-is-validated-on-every-spec-family).

---

### Point sizes and units

`size` on `point` and `beeswarm` marks takes a field, a `condition` or a constant. Its numbers are radii in px. Set `sizeUnit: "area"` to write them in px² instead: an area draws the circle with radius `sqrt(area / pi)`, so 25 draws a radius of 2.82 px. Chart points are always circles, so an area is always a circle's area.

| Numbers | Without `sizeUnit` | With `sizeUnit: "area"` |
| --- | --- | --- |
| `mark.size`, `size.value`, `condition.value` | radius in px | area in px² |
| `size.scale.range` | radii in px, square-root curve between them | areas in px², linear in area between them |
| no range | 3 to 30 px on points, 2 to 10 px on beeswarms | the same end radii, linear in area between them |
| `size.scale.domain` | data values | data values |

`sizeUnit` describes the numbers in its own object. A unit on `encoding.size` doesn't change `mark.size`, and `mark.sizeUnit` doesn't change the channel:

```json
{ "mark": { "type": "point", "size": 113, "sizeUnit": "area" } }
```

A condition picks a size per row, and every number in the object shares the unit. Without a default `value`, rows that match nothing draw at the mark's size. Conditions take a `value`, not a `field`, and a conditional size draws no size legend.

```json
{
  "size": {
    "condition": { "test": { "field": "population", "gte": 300 }, "value": 600 },
    "value": 150,
    "sizeUnit": "area"
  }
}
```

A breakpoint override can use its own unit. A `scale.range` in an override without `sizeUnit` is in px of radius, whatever the base uses. An override that changes only the domain keeps the base range and its unit.

Layers share one size scale, so every layer that sizes a field must interpolate the same way. Mixing `"area"` with radii fails at the later layer. Constants can differ per layer.

Constants must be nonnegative, and a radius above 50 px (an area above 7853) fails validation. `sizeUnit` is an error on other marks and on map points, spikes and lines.

#### Translate a Vega-Lite size

Vega-Lite point sizes are areas in px², on a scale that starts at zero. Keep the numbers, add `sizeUnit: "area"`, and write the domain from zero:

```json
{
  "size": {
    "field": "population",
    "type": "quantitative",
    "scale": { "domain": [0, 1500], "range": [0, 900] },
    "sizeUnit": "area"
  }
}
```

This is `"size": { "field": "population", "type": "quantitative", "scale": { "domain": [0, 1500], "range": [0, 900] } }` in Vega-Lite. A constant `"mark": { "type": "point", "size": 60 }` becomes `"mark": { "type": "point", "size": 60, "sizeUnit": "area" }`.

## Faceting

Small multiples: partition data into a grid of panels, one panel per unique value of a categorical field. Each panel compiles as a regular chart with a header showing its facet value. A [layered spec](layer-spec.md#facets) draws all its marks in each panel. Source: `core/src/types/spec.ts` (`FacetChannel`), `engine/src/compile.ts` (`compileFaceted`).

Three encoding channels drive faceting. They are mutually exclusive: `row` and `column` together fail validation (cross-product faceting is not yet supported), as does combining either with `facet`.

| Channel           | Layout                             | Default scale sharing                       |
| ----------------- | ---------------------------------- | ------------------------------------------- |
| `encoding.facet`  | Wrap grid (`columns` wide)         | x and y both shared                         |
| `encoding.row`    | Vertical stack, one column         | x shared, y independent per panel           |
| `encoding.column` | Side-by-side row, wraps below 200px | y shared, x independent per panel           |

### FacetChannel

Unlike positional channels, a facet channel carries no scale or axis config -- it produces a grid, not a visual encoding.

| Field     | Type                                    | Default       | Description                                                                                        |
| --------- | --------------------------------------- | ------------- | -------------------------------------------------------------------------------------------------- |
| `field`   | `string`                                | (required)    | Data field to partition by. Each unique value produces one panel. Must exist in the data.          |
| `type`    | `'nominal' \| 'ordinal'`                | (required)    | Must be categorical. Other field types fail validation.                                            |
| `columns` | `number`                                | auto          | Panels per row. On `facet` it sets the wrap grid width; auto picks `min(ceil(sqrt(n)), what fits at the 200px panel minimum)`. On `column` it caps the row (default: one panel per value). `row` ignores it and always uses 1 column. Must be a positive integer. Panels that would fall under 200px wrap to fewer columns. |
| `sort`    | `'ascending' \| 'descending' \| null`   | `'ascending'` | Panel order, with numbers by size. `null` keeps data order (first appearance). Rows without a value share a "No value" panel, last when sorted. |

### resolve

The top-level `resolve` field on the chart spec overrides the per-direction scale defaults. It works the same way for a [layer split into panels](layer-spec.md#facets). Layers without a facet channel have [separate resolution rules](layer-spec.md#resolution).

```ts
interface ResolveConfig {
  scale?: Partial<Record<'x' | 'y' | 'color' | 'size', 'shared' | 'independent'>>;
  axis?: Partial<Record<'x' | 'y', 'shared' | 'independent'>>;
  legend?: Partial<Record<'color' | 'size', 'shared' | 'independent'>>;
}
```

The facet compile path currently honors `resolve.scale.x` and `resolve.scale.y`; the other keys exist on the type (Vega-Lite aligned) but are not yet consumed.

Shared scales compute one domain from the full dataset so panels are directly comparable. Independent scales fit each panel's own domain so each panel fills its frame. When a scale is shared, redundant tick labels are stripped: y-axis labels render only on the leftmost column, and x-axis labels only on the lowest panel in each column (a panel above an empty slot in a ragged last row keeps its own). Rows without x-axis labels reserve no space for them.

### Layout behavior

- Panels have a 200px minimum width. The grid drops columns responsively until panels fit, down to a single column.
- Panels have a 100px minimum height. If the grid would fall below it, the figure grows taller (once) to fit.
- Chrome, legend, and annotations are figure-level. Annotations resolve into every panel and thin per panel; demoted labels pool into one figure-level footnote list.

### Facet example

```ts
const spec: ChartSpec = {
  mark: "line",
  data: gdpGrowthRows, // rows carry a country field
  encoding: {
    x: { field: "date", type: "temporal" },
    y: { field: "gdp", type: "quantitative" },
    facet: { field: "country", type: "nominal", columns: 3 },
  },
  resolve: { scale: { y: "independent" } },
  chrome: { title: "GDP growth by country" },
};
```

Note: Vega-Lite's top-level `facet` operator (`{ facet, spec }`) is not supported. Faceting is always expressed through the encoding channels above.
