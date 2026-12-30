---
title: "ChartSpec"
description: "Every top-level ChartSpec field and the mark properties, plus the A11yConfig and FrameConfig objects."
section: spec
order: 2
---

# ChartSpec

A `ChartSpec` draws one chart with one mark: a line, bar, area, scatter, pie or any other mark type in the table below. A spec with a `mark` field and no `type` field is a `ChartSpec`. Only `mark`, `data` and `encoding` are required.

See it: [Anatomy of a spec](https://openchart.steamfield.io/docs/the-spec/anatomy/) builds a chart spec one block at a time.

## ChartSpec

Use `ChartInput` for authored charts. It accepts a nonempty array or a closed `{ values: rows }` wrapper, and lets the engine infer field types. A canonical `ChartSpec` uses an array. After `validateSpec` succeeds, narrow `validation.spec` with `isChartSpec` before unwrapping the rows. Pass the original chart or [layer](layer-spec.md) to `compileChart` for layout.

The fields below describe a standalone chart. The types are in `core/src/types/spec.ts` and `core/src/types/input.ts`.

| Field         | Type           | Default     | Description                                                                                   |
| ------------- | -------------- | ----------- | --------------------------------------------------------------------------------------------- |
| `mark`        | `MarkType \| MarkDef` | (required) | The mark: `'bar'`, `'line'`, `'area'`, `'point'`, `'circle'`, `'arc'`, `'text'`, `'rule'`, `'tick'`, `'rect'`, `'lollipop'`, `'beeswarm'`, `'histogram'`, `'density'`, `'range'`, `'errorbar'`, `'waffle'`, `'calendar'`, `'parliament'`. See [Mark properties](#mark-properties) for the object form. |
| `data`        | `DataRow[]` or `{ values: DataRow[] }` | (required) | Source rows. Each row is a `Record<string, unknown>`. Must be non-empty.               |
| `encoding`    | `Encoding`     | (required)  | Maps data fields to visual channels. See [Encoding](./encoding.md#encoding-1).                               |
| `chrome`      | `Chrome`       | `undefined` | Editorial text: title, subtitle, source, byline, footer. See [Chrome](./chrome.md#chrome).               |
| `chromeLayout`| `'subtract' \| 'grow'` | note-band growth | How chrome text interacts with the container height budget. See [Chrome layout](./chrome.md#chrome-layout). |
| `annotations` | `Annotation[]` | `undefined` | Text callouts, highlighted ranges, reference lines. See [Annotations](./annotations.md#annotations-1).          |
| `labels`      | `LabelConfig`  | `undefined` | Data label display controls. See [Labels](./chrome.md#labels).                                           |
| `responsive`  | `boolean \| ResponsiveConfig` | `true` | Layout adaptations at compact sizes; mount `autoResize` controls ResizeObserver.                               |
| `theme`       | `ThemeConfig`  | `undefined` | Theme overrides. Deep-merged onto the default theme. See [ThemeConfig](./theme.md#themeconfig).         |
| `watermark`   | `boolean`      | `true`      | Whether to show the OpenChart watermark. Mount/compile options take precedence over spec and active breakpoint values. Defaults to `true`; auto-hides when the container is under 200px tall unless explicitly set. |
| `playback` | `PlaybackConfig` | `undefined` | Timing and controls for a chart with `encoding.time`. See [Playback](../agent-patterns.md#13-playback). |
| `animation`   | `AnimationSpec`| on | Animation configuration. On by default; `false` disables it. See [Animation](./animation.md#animation-1). |
| `description` | `string`       | `undefined` | Alt text for the chart (Vega-Lite aligned). Sugar for `a11y.description`. Auto-generated when absent. See the [accessibility guide](../accessibility.md). |
| `a11y` | `A11yConfig` | `undefined` | Figure name, generated live table and visibility. See [A11yConfig](#a11yconfig). |
| `display` | `'full' \| 'sparkline'` | `'full'` | Compact sparkline defaults omit chrome, axes, legend and watermark. |
| `frame` | `FrameConfig` | automatic gutters | Fixed horizontal plot margins. See [FrameConfig](#frameconfig). |
| `endpointLabels` | `boolean \| EndpointLabelsConfig` | automatic | Series names and last values; see [Endpoint labels](./chrome.md#endpoint-labels). |
| `transform` | `Transform[]` | `undefined` | Data transforms run in order before encoding. See [Transforms](./transforms.md). |
| `fields` | `Record<string, FieldMetadata>` | `undefined` | Per-field type, label, unit, provenance and interval metadata. See [Authoring and reader APIs](./authoring.md#authoring-foundation-additions). |
| `title`, `subtitle` | `string` (`title` also takes `{ text, subtitle? }`) | `undefined` | Shorthand for `chrome.title` and `chrome.subtitle`. The `chrome` value wins when both are set. |
| `width`, `height` | `number` | container size | Fixed render size in pixels. Each value must be positive and finite. Setting both implies `responsive: false` unless `responsive` is set. |
| `metrics` | `Metric[]` | `undefined` | KPI cells (`label`, `value`, optional `delta`, `deltaTone`, `secondary`) in a row between the subtitle and the plot. Hidden in sparkline mode and when they don't fit. |
| `legend` | `LegendConfig` | automatic | Legend position, visibility and truncation. See [Legend](./chrome.md#legend). |
| `hiddenSeries` | `string[]` | `undefined` | Series hidden by default. Reader legend toggles layer on top and never change it. |
| `seriesStyles` | `Record<string, SeriesStyle>` | `undefined` | Per-series `lineStyle`, `showPoints`, `strokeWidth` and `opacity`, keyed by the color field value. |
| `overrides` | `Partial<Record<'compact' \| 'medium' \| 'full', ChartSpecOverride>>` | `undefined` | The active breakpoint patches channels, including nested axis and scale settings, before deriving fields and groups. Validation checks every override. [`inspectSpec`](./layer-spec.md#inspect-a-document) lists the patches, or shows the channels one width resolves to. |
| `crosshair` | `boolean` | `false` | Vertical line that follows the nearest point on line and area charts. |
| `seriesSearch` | `boolean \| { placeholder? }` | `undefined` | A search input over the color field's values; picking one adds it to the highlight set. Needs a categorical color encoding. |
| `youDrawIt` | `YouDrawItConfig` | `undefined` | The reader draws the line from `from` onward before the data is revealed. Line marks with one series only. See [YouDrawItConfig](#youdrawitconfig). |
| `resolve` | `ResolveConfig` | shared | Shared or independent scales and axes across facet panels. See [resolve](./encoding.md#resolve). |
| `$schema` | `string` | `undefined` | Accepted for Vega-Lite compatibility and ignored, with a compile warning. |
| `zIndex` | `number` | array order | Paint order inside a `LayerSpec`; higher draws on top. Axis assignment still follows array order. |

### DataRow

```ts
type DataRow = Record<string, unknown>;
```

A plain object with string keys. Values can be numbers, strings, dates, nulls, arrays (for sparklines), or booleans. The engine inspects values at runtime to validate encoding types.

By default, value labels and tooltips use the fewest decimal places a field needs after rounding to two places. For example, `12.5` and `15` display as `12.5` and `15.0`. The chart uses the full field across facet panels, even when you hide a series. Set the channel's `format` to choose your own precision. For example, `format: '.3f'` displays `15.000`.

Values with a magnitude of 1,000 or more keep compact notation, such as `1.2k`. Years stay unabridged. Nonzero values below 0.005 in magnitude use up to two significant digits, so `0.001` stays visible. Neither group sets the decimal count. Axis ticks and table cells use separate formatting. Line endpoint labels use the end values to choose their precision.

### Mark properties

`MarkDef` is a discriminated union: each object accepts only options for its mark type. TypeScript, JSON Schema, and runtime validation enforce the same contract before sugar expansion. Extend it with an intersection type rather than an interface.

The `mark` field on ChartSpec accepts either a string (`'line'`) or an object with additional mark configuration. A layer may contain nested layers. Each leaf supplies its own `mark`.

```ts
// String shorthand
{ mark: 'area', data: [...], encoding: {...} }

// Object form with mark properties
{
  mark: { type: 'area', point: true, fill: { gradient: 'linear', ... } },
  data: [...],
  encoding: {...}
}
```

| Field          | Type                    | Default     | Applies to     | Description                                                              |
| -------------- | ----------------------- | ----------- | -------------- | ------------------------------------------------------------------------ |
| `type`         | `MarkType`              | (required)  | all            | Mark type: `'bar'`, `'line'`, `'area'`, `'point'`, `'arc'`, `'text'`, etc. |
| `point`        | `boolean \| 'transparent'` | `false`  | line, area     | Show point markers at data positions. `true` = filled circles. |
| `interpolate`  | `string`                | `'linear'`  | line, area     | Curve: `'linear'`, `'monotone'`, `'step'`, `'step-before'`, `'step-after'`, `'basis'`, `'cardinal'`, `'natural'`. |
| `trendline` | `boolean` or `TrendlineConfig` | `false` | point | Use `true` or a styling object for a linear fit over rendered points in screen coordinates. Omit for playback. |
| `orient`       | `'horizontal' \| 'vertical'` | auto   | bar            | Must agree with the category and value channels. Swap x and y to turn the chart. |
| `innerRadius`  | `number`                | `0`         | arc            | Inner radius. >0 produces a donut. |
| `outerRadius`  | `number`                | auto        | arc            | Outer radius. |
| `cornerRadius` | `number \| 'pill'`      | `0`         | bar, arc       | Corner rounding in pixels. `'pill'` sets `rx` to half the bar thickness. |
| `centerLabel`  | `string \| { text, subtitle? }` | `undefined` | arc    | Donut center stat. A string renders one line; the object form adds a caption under it. Decorative (the number is already in the slices), and only meaningful with an inner radius. |
| `filled`       | `boolean`               | `true`      | all            | Whether the mark is filled vs stroked only. |
| `opacity` | `number` | `0.35` on errorbar; otherwise `1` | applicable marks | Overall mark opacity (0–1). Errorbar field opacity overrides mark opacity. |
| `fillOpacity`  | `number`                | varies      | histogram, density, area, bar | Fill opacity independent of stroke. On bars, the fill alpha multiplies the color alpha by `fillOpacity` and `opacity` once each. Defaults to 0.55 on overlapping histogram groups and 0.4 on grouped density curves. On an area it replaces the auto gradient with a flat translucent fill. |
| `fill`         | `string \| GradientDef` | theme color | all            | Fill color or gradient. See [Gradients](#gradients). |
| `stroke`       | `string`                | `undefined` | all            | Stroke color. |
| `strokeWidth` | `number` | `2` on errorbar; otherwise mark-specific | applicable stroked marks | Stroke width in pixels. |
| `ticks` | `boolean` | `false` | errorbar | Draw 6px perpendicular end caps. Cap length is fixed, not an authored option. |
| `tooltip`      | `boolean \| null`       | `true`      | all            | Tooltip behavior. `null` disables tooltips. |
| `clip`         | `boolean`               | `false`     | all            | Clip marks to the chart area. |
| `fillPattern`  | `'auto' \| 'none'`      | `'none'`    | bar, area, arc | `'auto'` layers a per-series SVG pattern (hatch, dots, crosshatch, vertical) over the series color. See the [accessibility guide](../accessibility.md#pattern-fills). |
| `style`        | `'dumbbell' \| 'arrow' \| 'bar'` | `'dumbbell'` | range   | Range mark visual: dot-connector-dot, line with arrowhead at the end, or a plain floating bar. |
| `colorByDirection` | `boolean`           | `false`     | range          | Color range marks by direction of change: increases use the theme `positive` color, decreases `negative`. A field-based `color` encoding takes precedence. |
| `units`        | `number`                | `100`       | waffle         | Total cells in the grid. Categories normalize to this via largest-remainder rounding. |
| `columns`      | `number`                | `10`        | waffle         | Columns per grid. Rows derive from `units / columns`. |
| `other`        | `number \| { threshold, label? }` | `undefined` | waffle | Opt-in "Other" bucketing: after transforms, categories whose share of the remaining total falls below `threshold` (a fraction, so `0.05` is 5%) merge into one trailing category. Off by default -- bucketing is an editorial decision. Same shape as `SankeySpec.other`. |
| `weekStart`    | `'monday' \| 'sunday'`  | `'monday'`  | calendar       | Weekday on the top row of each year band. |
| `cellRadius`   | `number`                | `2`         | calendar       | Corner radius in pixels for day cells. |
| `shape`        | `'hemicycle'`           | `'hemicycle'` | parliament   | Seat layout shape (currently the only shape). |
| `binCount`     | `number`                | `20`        | histogram      | Number of bins. Desugars to `x.bin.maxbins`. |
| `normalize`    | `boolean`               | `false`     | histogram      | Plot each group's share of its own total instead of a raw count, so differently sized groups are comparable. Formats the y axis as a percentage. |
| `bandwidth`    | `number`                | Silverman   | density        | Gaussian kernel bandwidth. Omitted uses Silverman's rule of thumb. |
| `cumulative`   | `boolean`               | `false`     | density        | Emit a cumulative distribution (CDF) instead of a density. |
| `steps`        | `number`                | `200`       | density        | Evaluation points along the curve. |
| `seatRadius`   | `number \| 'auto'`      | `'auto'`    | parliament     | Seat dot radius in pixels. `'auto'` sizes dots to fill the rings for the seat count. |
| `majorityLine` | `boolean`               | `true`      | parliament     | Draw the majority-threshold line and its "N to win" label. |

For pre-binned histograms, an explicit `encoding.tooltip` replaces the default
numeric range title as well as the tooltip rows. To describe pooled end bins,
include a nominal field such as `{ field: 'rangeLabel', type: 'nominal', title:
'Gift size' }` with values like `Below $1,000` and `$100,000 or more`. Numeric
`x`/`x2` still position the bars; a finite display boundary need not be presented
as the actual upper bound. Without explicit tooltip fields, the bin-edge range
remains the default title.

#### Errorbar

`mark: 'errorbar'` (or `{ type: 'errorbar', ticks: true }`) draws supplied interval bounds. Horizontal intervals require quantitative `x` and `x2` plus a nominal, ordinal or temporal `y`; vertical intervals require quantitative `y` and `y2` plus a nominal, ordinal or temporal `x`. Supply exactly one of `x2` and `y2`. The domain includes both bounds. Missing bounds produce no interval mark.

Stroke defaults to the resolved series color, width to 2px and opacity to 0.35; `mark.stroke`, `mark.strokeWidth`, `mark.opacity` and a field opacity encoding override those defaults. Optional caps are 6px long and decorative. OpenChart does not compute intervals from samples or accept an `extent` estimator. Layer a point to show the estimate.

#### Gradients

The `fill` property accepts a `GradientDef` object for linear or radial gradients. Source: `core/src/types/spec.ts`.

```ts
// Linear gradient (top-to-bottom opacity fade)
fill: {
  gradient: 'linear',
  x1: 0, y1: 1,  // start (bottom)
  x2: 0, y2: 0,  // end (top)
  stops: [
    { offset: 0, color: '#38bdf8', opacity: 0 },
    { offset: 1, color: '#38bdf8', opacity: 1 },
  ],
}
```

| Field    | Type             | Default | Description                                    |
| -------- | ---------------- | ------- | ---------------------------------------------- |
| `gradient` | `'linear' \| 'radial'` | (required) | Gradient type.                        |
| `stops`  | `GradientStop[]` | (required) | Color stops with offset (0-1), color, and optional opacity. |
| `x1`, `y1` | `number`      | `0`, `0` | Start point in [0,1] normalized space.        |
| `x2`, `y2` | `number`      | `0`, `1` | End point. Default is top-to-bottom.           |

**Area chart fill behavior:** Multi-series areas stack by default with flat band fills. They label bands by name at the last x, falling back to a legend when the labels cannot fit; set `endpointLabels: false` to turn them off.

Set `stack: null` or `false` to overlap series without `y2`. One series has a gradient, two have flat 0.12 fills, and three or more draw lines only. With highlights, muted series have no fill; one highlighted series has a gradient and two or more have flat 0.12 fills. Set `markDef.fill` or `markDef.fillOpacity` to override the defaults. Interval bands with `y2` keep their fills.

---

## YouDrawItConfig

`youDrawIt` hides a line chart's data from `from` onward behind a hatched region and asks the reader to draw their guess before the real line is revealed. It works on line marks with one series and is turned off, with a validation warning, in edit mode. The reveal fires `onReveal` with the reader's guess (see [Events](./events.md#charteventhandlers)); `revealDrawing()` and `resetDrawing()` on the [chart instance](./vanilla.md#chartinstance) drive it from code.

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `from` | `string \| number` | (required) | The x value, in `encoding.x`'s domain, where drawing starts. The line renders normally up to it. |
| `prompt` | `string` | `"Draw your guess"` | Text in the hatched drawing region. |
| `revealLabel` | `string` | `"Show me"` | Label of the skip-to-reveal button. |
| `resetLabel` | `string` | `"Clear"` | Label of the clear-drawing button, shown once the reader has drawn and hidden on reveal. |
| `comparisonLine` | `Array<{ x, y }>` | `undefined` | An extra line the host supplies, such as what other readers guessed, drawn in a third style after the reveal. |

---

## A11yConfig

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `description` | `string` | generated figure description | Figure's accessible name; wins over chart top-level `description`. |
| `table` | `boolean` | `true` | Generate the hidden screen-reader table on live chart mounts. `false` leaves keyboard navigation enabled so a host can supply its own table. Static SVG never generates an HTML table, regardless of this value. |
| `hidden` | `boolean` | `false` | Set `aria-hidden`, omit the image role, and suppress the live table and keyboard mark navigation. Use for decorative cells. |

---

## FrameConfig

`frame` defaults to omission: left and right gutters are measured automatically. Each omitted side remains automatic independently.

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `left` | `number` | automatic | Fixed left plot margin in CSS pixels. |
| `right` | `number` | automatic | Fixed right plot margin in CSS pixels. |

Values must be finite and non-negative and leave usable plot width. There are no `top` or `bottom` frame fields. Fixed values win over automatic axis, endpoint and outside-reference label reserves. Leave enough room for authored labels; fixed gutters do not expand automatically. Use matching widths, frames and temporal domains for aligned history/column figures. See [static rendering](../static-rendering.md#aligned-figures).
