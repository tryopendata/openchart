---
title: "Marks"
description: "The channels each mark type takes, complete spec examples for common charts, and canvas mark mode."
section: spec
order: 5
---

# Marks

The mark sets the chart type. This page lists the encoding channels each mark requires or accepts, gives a complete spec for each common chart, and describes canvas mark mode for dense point charts. Mark properties such as `interpolate` and `innerRadius` are on the [ChartSpec](./chart-spec.md#mark-properties) page. For a mark that isn't listed, see [Custom marks](../custom-marks.md).

See it: [Bar](https://openchart.steamfield.io/docs/comparison/bar/), [Line](https://openchart.steamfield.io/docs/change-over-time/line/), [Scatter](https://openchart.steamfield.io/docs/correlation/scatter/) and [Canvas mode](https://openchart.steamfield.io/docs/output/canvas/).

## Encoding by chart type

Use the values in the first column for `mark`. These are the position and grouping choices for common charts. The [chart schema](json-schema.md) describes the structural rules. The engine also checks combinations against your rows.

| Mark | x | y | Other channels and options |
| --- | --- | --- | --- |
| `line` | temporal, ordinal or quantitative | quantitative | A quantitative x spaces points in proportion to their values. Use categorical color for separate paths. |
| `area` | temporal, ordinal or quantitative | quantitative | Color splits the series. Set `stack: null` on y for overlapping areas. |
| `bar` | quantitative | nominal or ordinal | Horizontal bars. Use nominal or ordinal color for series. |
| `bar` | nominal, ordinal or temporal | quantitative | Vertical columns. A binned quantitative x can also give both bin edges. |
| `point` | quantitative | quantitative | Scatter plot. Add quantitative size for bubbles. |
| `point` | quantitative | nominal or ordinal | Strip plot. Swap x and y for a vertical strip. |
| `lollipop`, `circle` | quantitative | nominal or ordinal | Dots on stems. Use [`point`](#point-lollipop-or-circle) for dots alone. Categorical color can connect dots in a category. Neither accepts `mark.size` or `encoding.size`. |
| `beeswarm` | quantitative or categorical | quantitative or categorical | Supply a quantitative axis. The other axis can split the swarm into lanes. |
| `range` | quantitative or categorical | quantitative or categorical | Add x2 or y2 on the quantitative axis. Choose dumbbells, arrows or floating bars. |
| `errorbar` | quantitative, categorical or temporal | quantitative, categorical or temporal | Supply quantitative bounds on x and x2 or y and y2. The other axis must be categorical or temporal. |
| `arc` | omit | omit | Quantitative `theta` and categorical color. Set `innerRadius` for a donut. |
| `waffle`, `parliament` | omit | omit | Quantitative `theta` for shares or seats and categorical color for groups. |
| `histogram` | quantitative | count by default | Color groups overlap. |
| `density` | quantitative | computed | The curve shows an estimated density for each group. |
| `calendar` | temporal | omit | Quantitative color gives each day's value. |
| `text` | position | position | Use the text channel for labels. |
| `rule` | x or omit | y or omit | Give the rule a position from data. For a constant target use a `refline` annotation with exactly one of x or y. |
| `tick`, `rect` | position | position | Use ticks for individual observations or rectangles for cells. |

### Channel purpose per chart type

OpenChart supports a subset of [Vega-Lite bars](https://vega.github.io/vega-lite/docs/bar.html). Pair a category and a measure for ordinary bars. Swap x and y to change orientation. Two categories, two unbinned measures or a conflicting `orient` fail validation. For a floating interval by category, use `mark: { type: "range", style: "bar" }` with both endpoints. Binned bars still use x and x2. For grouped bars, use `stack: "group"` on the measure, and `"overlay"` for bars that share a baseline and band. `xOffset` and `yOffset` are not supported; see the [Vega-Lite translation](../chart-types.md#from-a-vega-lite-grouped-bar).

Point charts omit the fitted line by default. Use `mark: { type: "point", trendline: true }` or a `trendline` styling object to request a least-squares fit over the rendered points in screen coordinates. Omit it on playback charts.

**size channel**: Sizes the dots of `point` and `beeswarm` marks. A quantitative field makes a bubble chart: values map to radii along a square-root curve, from 3 to 30 px on points and 2 to 10 px on beeswarms, and `scale.range` replaces those ends. Write a constant as `mark.size` or `size: { value }` (default 5 on points, 4 on beeswarms, typical 2-12). A `condition` picks between constants. These numbers are radii in px unless `sizeUnit: "area"` sits beside them. See [Point sizes and units](./encoding.md#point-sizes-and-units).

For [separate lines of the same color](../agent-patterns.md#9-grouped-lines-without-color), map the series to `color` with a one-color range.

## Point, lollipop or circle

| Mark | Draws | Use it for |
| --- | --- | --- |
| `point` | Dots alone | Strip plots, scatter plots, and any axis that starts away from zero. You control the radius. |
| `lollipop` | Dots on stems from zero, or dots joined by a line when a categorical color splits each category | Comparing amounts by distance from zero, and pairs of values per category. |
| `circle` | The same drawing as `lollipop` | Saved charts. New charts should name `point` or `lollipop`. |

In Vega-Lite, `circle` is a filled dot without a stem. In OpenChart that drawing is `point`. The `dotChart()` builder returns `mark: "circle"`, so it draws stems.

`lollipop` and `circle` differ in two defaults. A lollipop draws the x axis line and hides a legend that repeats the y categories. A circle does the opposite.

Both accept `encoding.time`. Playback draws their dots without stems or connecting lines.

### Migrate circle to lollipop

`migrateCircleMarks` rewrites the stemmed `circle` marks in a chart or layer to `lollipop`. It works on a copy and adds the axis and legend settings that keep the drawing the same.

```ts
import { migrateCircleMarks } from "@opendata-ai/openchart-engine";

const saved = {
  mark: "circle",
  data: [{ team: "Blue", wins: 8 }, { team: "Gold", wins: 5 }],
  encoding: {
    x: { field: "wins", type: "quantitative" },
    y: { field: "team", type: "nominal" },
  },
};

const { spec, valid, repairs, errors, notices } = migrateCircleMarks(saved);
// spec.mark is "lollipop" and spec.encoding.x.axis is { domain: false }
```

Read `notices` before you store the result. There are three kinds:

- A chart shown in a container under 200px tall hides an x axis that has no settings. The added setting makes the axis appear there. If the chart is always that short, delete `encoding.x.axis` from the migrated copy. If it is shown at both heights, keep the original: without the setting, a lollipop draws an x axis line at 200px and taller.
- Some marks stay a `circle`. The migration doesn't convert a chart that switches between full and sparkline display at different widths, but you can [convert it by hand](#convert-a-chart-that-switches-display). A faceted sparkline can't keep its spacing as a lollipop.
- Every circle stays as it is when the document has errors. Fix `errors` and run the migration again.

The mark's name changes with the mark. Generated alt text starts with "Lollipop chart" instead of "Dot plot", and dots carry `data-mark="lollipop"`. Update any CSS or tests that select `data-mark="circle"`. Dot keys, values and labels stay the same.

#### Convert a chart that switches display

Change the mark to `lollipop`, then add the axis and legend settings only to the breakpoints with full display. This chart is a sparkline at compact widths:

```json
{
  "mark": "lollipop",
  "overrides": {
    "compact": { "display": "sparkline" },
    "medium": { "encoding": { "x": { "axis": { "domain": false } } }, "legend": { "show": true } },
    "full": { "encoding": { "x": { "axis": { "domain": false } } }, "legend": { "show": true } }
  }
}
```

Leave out `legend` unless `color` repeats the `y` categories and the chart has no legend settings. If the chart already has `encoding.x.axis` settings, add `domain: false` there instead of in the overrides. The note about containers under 200px tall applies here too.

If the chart was meant to show dots alone, change the mark to `point` yourself. The migration can't tell which drawing the author wanted.

You can run the migration again without further changes. To undo it, store `repairs` with the chart and apply them in reverse:

```js
function rollBack(spec, repairs) {
  const copy = structuredClone(spec);
  for (const { path, from } of [...repairs].reverse()) {
    const keys = path.slice(1).split("/");
    const last = keys.pop();
    const owner = keys.reduce((node, key) => node[key], copy);
    if (from === undefined) delete owner[last];
    else owner[last] = from;
  }
  return copy;
}
```

---

## Complete spec examples

### Line chart

```ts
const spec: ChartSpec = {
  mark: "line",
  data: [
    { date: "2023-01-01", revenue: 42000, region: "North" },
    { date: "2023-04-01", revenue: 58000, region: "North" },
    { date: "2023-07-01", revenue: 63000, region: "North" },
    { date: "2023-01-01", revenue: 31000, region: "South" },
    { date: "2023-04-01", revenue: 44000, region: "South" },
    { date: "2023-07-01", revenue: 52000, region: "South" },
  ],
  encoding: {
    x: { field: "date", type: "temporal" },
    y: {
      field: "revenue",
      type: "quantitative",
      axis: { title: "Revenue ($)", format: ",.0f" },
    },
    color: { field: "region", type: "nominal" },
  },
  chrome: {
    title: "Revenue by region",
    subtitle: "Quarterly results, 2023",
    source: "Source: Finance team",
  },
  labels: { density: "endpoints" },
  annotations: [
    { type: "refline", y: 50000, label: "Target", style: "dashed" },
  ],
};
```

[Live example](https://tryopendata.github.io/openchart/?story=charts--line-and-area#multi-series-labels)

### Area chart

```ts
const spec: ChartSpec = {
  mark: "area",
  data: [
    { month: "2024-01", users: 1200 },
    { month: "2024-02", users: 1800 },
    { month: "2024-03", users: 2400 },
    { month: "2024-04", users: 3100 },
  ],
  encoding: {
    x: { field: "month", type: "temporal" },
    y: { field: "users", type: "quantitative" },
  },
  chrome: { title: "User growth" },
};
```

[Live example](https://tryopendata.github.io/openchart/?story=charts--line-and-area#area)

### Bar chart (horizontal)

```ts
const spec: ChartSpec = {
  mark: "bar",
  data: [
    { language: "Python", popularity: 29 },
    { language: "JavaScript", popularity: 24 },
    { language: "TypeScript", popularity: 17 },
    { language: "Java", popularity: 14 },
    { language: "Go", popularity: 10 },
  ],
  encoding: {
    x: { field: "popularity", type: "quantitative" },
    y: { field: "language", type: "nominal" },
  },
  chrome: { title: "Language popularity" },
};
```

[Live example](https://tryopendata.github.io/openchart/?story=charts--bar-and-column#simple-bars)

### Column chart (vertical bars)

```ts
const spec: ChartSpec = {
  mark: "bar",
  data: [
    { month: "Jan", sales: 120 },
    { month: "Feb", sales: 180 },
    { month: "Mar", sales: 240 },
    { month: "Apr", sales: 210 },
  ],
  encoding: {
    x: { field: "month", type: "nominal" },
    y: { field: "sales", type: "quantitative" },
  },
  chrome: { title: "Monthly sales" },
  labels: { density: "all", format: ",.0f" },
};
```

[Live example](https://tryopendata.github.io/openchart/?story=charts--bar-and-column#columns)

### Pie chart

```ts
const spec: ChartSpec = {
  mark: "arc",
  data: [
    { category: "Desktop", share: 58 },
    { category: "Mobile", share: 35 },
    { category: "Tablet", share: 7 },
  ],
  encoding: {
    theta: { field: "share", type: "quantitative" },
    color: { field: "category", type: "nominal" },
  },
  chrome: { title: "Traffic by device" },
};
```

[Live example](https://tryopendata.github.io/openchart/?story=charts--pie-and-donut#pie-inline-labels)

### Donut chart

```ts
const spec: ChartSpec = {
  mark: { type: "arc", innerRadius: 40 },
  data: [
    { status: "Complete", count: 42 },
    { status: "In Progress", count: 18 },
    { status: "Blocked", count: 5 },
  ],
  encoding: {
    theta: { field: "count", type: "quantitative" },
    color: { field: "status", type: "nominal" },
  },
  chrome: { title: "Task status" },
};
```

[Live example](https://tryopendata.github.io/openchart/?story=charts--pie-and-donut#donut-center-metric)

### Scatter chart

```ts
const spec: ChartSpec = {
  mark: "point",
  data: [
    { gdp: 21400, lifeExp: 78.9, country: "USA", pop: 331 },
    { gdp: 40300, lifeExp: 83.4, country: "Switzerland", pop: 8.6 },
    { gdp: 1900, lifeExp: 69.4, country: "India", pop: 1380 },
    { gdp: 10500, lifeExp: 76.9, country: "China", pop: 1400 },
  ],
  encoding: {
    x: {
      field: "gdp",
      type: "quantitative",
      axis: { title: "GDP per capita ($)" },
    },
    y: {
      field: "lifeExp",
      type: "quantitative",
      axis: { title: "Life expectancy" },
    },
    size: { field: "pop", type: "quantitative" },
    color: { field: "country", type: "nominal" },
  },
  chrome: { title: "GDP vs life expectancy" },
};
```

[Live example](https://tryopendata.github.io/openchart/?story=charts--scatter-and-distribution#bubble)

### Dot plot

This example uses `lollipop` to draw stems from zero. Change the mark to `point` for a strip plot.

```ts
const spec: ChartSpec = {
  mark: "lollipop",
  data: [
    { team: "Engineering", satisfaction: 8.2 },
    { team: "Design", satisfaction: 7.9 },
    { team: "Sales", satisfaction: 6.5 },
    { team: "Support", satisfaction: 7.1 },
  ],
  encoding: {
    x: { field: "satisfaction", type: "quantitative" },
    y: { field: "team", type: "nominal" },
  },
  chrome: { title: "Team satisfaction scores" },
};
```

[Live example](https://tryopendata.github.io/openchart/?story=charts--scatter-and-distribution#dot-plot)

---

## Canvas mark mode

Scatter charts with thousands of points cost more in DOM elements than they do
in pixels. The `renderer` mount option moves point marks onto a `<canvas>`
layered under the chart SVG, which keeps a 50,000-point scatter interactive and
lets a high-cardinality keyed morph actually tween instead of snapping.

The renderer is not part of the spec. It is a host decision passed to
`createChart()` (or the `renderer` prop on the React/Vue/Svelte `<Chart>`
components), mirroring vega-embed's `{ renderer }` embed option:

```ts
createChart(el, {
  mark: 'point',
  data: campuses,          // 4,341 rows
  encoding: {
    x: { field: 'lowIncomePct', type: 'quantitative' },
    y: { field: 'readingProficiency', type: 'quantitative' },
    key: { field: 'campusId', type: 'nominal' },
  },
}, { renderer: 'canvas' });
```

| Value      | Behavior |
| ---------- | -------- |
| `'auto'`   | Default. Canvas above 1,000 compiled points, SVG at or below. |
| `'canvas'` | Canvas at any point count. |
| `'svg'`    | Never canvas. |

`renderer` applies to point marks only. On any other mark type, and on faceted,
layered or sparkline charts, it falls back to SVG; an explicit `'canvas'` there
warns once per compile.

### What canvas mode changes

The canvas paints the figure background, the gridlines and the dots. The SVG
keeps axes, tick labels, the trendline, annotations, legend and chrome, and
still carries the chart's `role` and `aria-label`.

Everything below is a deliberate trade, not a limitation to work around:

- **The trendline draws above the dots**, even with `trendline.layer: 'below'`.
  The canvas is a single layer under the whole SVG, so anything the SVG draws
  lands on top.
- **Gradient fills flatten to their first stop on screen.** Exports render the
  true gradient, because they materialize a full SVG (see below).
- **Overlapping dots can show a stroke over a neighbour's fill.** The canvas
  paints all fills in one pass and all strokes in a second, so a later dot's
  stroke can sit over an earlier dot's fill. SVG paints each dot's fill and
  stroke together. Sparse clouds are indistinguishable; tight clusters show it.
  Lowering `mark.opacity` for dense scatters (worth doing regardless, to keep
  overplotting readable) makes it disappear.
- **Per-mark keyboard focus and edit-mode point selection are unavailable.**
  There are no per-point elements to focus. Annotation, chrome and legend
  editing still work, and the screen-reader data table is unaffected.
- **The screen-reader table caps at 1,000 rows** with a caption naming the true
  total. Full data remains available via CSV export.

Tooltips, `onMarkClick`, `onMarkHover` and hover highlighting all work: pointer
events fall through to the canvas and hit-test against a spatial index.

### Exports

Exports are full-fidelity regardless of what is on screen. Canvas-mode charts
re-render to a complete SVG at export time, so gradients, gridlines and the
background all come back as vector.

| Format | Behavior |
| ------ | -------- |
| `svg`, `svg-with-fonts` | Vector at or below 5,000 points -- byte-identical to exporting the SVG-mode twin. Above that, vector everything with the dot cloud inlined as one raster `<image>`, so gridlines and text stay crisp without shipping 50,000 `<circle>` elements. |
| `png`, `jpg`, `webp`, `gif` | Always full vector before rasterizing, so output is pixel-identical to SVG mode. |
| `csv` | Unchanged. |

### encoding.key channel

The `key` channel maps a field that uniquely identifies each datum across updates. It is not visually encoded. When omitted, the engine derives keys from the x-axis value (and color field for grouped charts).

Explicit keys are useful for scatter plots where multiple points can share the same x/y values:

```ts
{
  mark: 'point',
  data: points,
  encoding: {
    x: { field: 'longitude', type: 'quantitative' },
    y: { field: 'latitude', type: 'quantitative' },
    key: { field: 'stationId', type: 'nominal' },
  },
  animation: true,
}
```

### Interruption behavior

When `.update()` is called while a previous transition is still running, the new transition retargets from the current interpolated positions rather than snapping to the previous final state. This creates a smooth redirect effect for rapid updates or streaming data.

For line/area marks, mid-morph interruption uses a crossfade from the frozen intermediate path to the new final path, since re-matching interpolated point arrays is intractable.
