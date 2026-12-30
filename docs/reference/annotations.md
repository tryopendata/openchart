---
title: "Annotations"
description: "Text, range and reference line annotations, with their position, connector and style fields."
section: spec
order: 8
---

# Annotations

Add a text callout, shaded range or reference line to a chart's `annotations` array. The chart scales map the data coordinates to pixels on each resize. Label offsets are in pixels.

See it: [Annotations](https://openchart.steamfield.io/docs/framing/annotations/).

## Responsive placement and editing

Only text callouts become numbered notes. Below 400px outer width and at least 200px high, the default limit is one eligible inline callout. Set `responsive.compactAnnotationLimit` on the chart to change it. Zero moves all eligible callouts to notes. `null` removes the count limit, but labels can still move to notes if they overlap or take up too much space.

Each annotation accepts `responsive`. The default is `true`. Set `false` to keep a callout inline or `'hide'` to omit an annotation, including its marker and note, when the chart uses the compact or short-height tooltip-only layout. Labeled ranges and reference lines stay on the chart by default.

Numbering follows the original order of text annotations, so gaps are intentional. Each note keeps the full text, subtitle and bold spans. A 16px disc sits beside the point marker and repeats in the list. With a fixed height and `chromeLayout: 'subtract'`, list discs shrink if necessary to fit the available line height. Focus or select a note to highlight its marker.

Use a complete `overrides.compact.annotations` array for shorter copy. It replaces the base array at that width and bypasses the default count limit. An explicit count limit and collision checks still apply. Give annotations unique `id` values for editing.

In edit mode, dragging a label or nudging it with the arrow keys emits an `onEdit` transaction for the active array. For example, editing the first compact override targets `/overrides/compact/annotations/0`. Apply the transaction and update the chart to keep the change. A selection from an inactive array clears when the breakpoint changes.

| Gesture | Fields written | Restore automatic placement |
| --- | --- | --- |
| Move a callout label | `anchor`, `offset` and `responsive: false` | Remove `offset`, reset `anchor` to `'auto'` and remove `responsive: false` to allow thinning again. |
| Move a line or range label, or drag the shading of a labeled range | `labelOffset`. The label leaves its automatic row. The data values stay fixed. | Remove `labelOffset`. Any explicit `labelAnchor` or `labelPlacement` still applies. |

## Annotations

### TextAnnotation

A callout label positioned at a data coordinate.

| Field        | Type                 | Default                | Description                                                                                                            |
| ------------ | -------------------- | ---------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `type`       | `'text'`             | (required)             | Discriminant.                                                                                                          |
| `x`          | `string \| number`   | (required)             | X-axis data value or position.                                                                                         |
| `y`          | `string \| number`   | (required)             | Y-axis data value or position.                                                                                         |
| `text`       | `string`             | (required)             | The annotation text. Supports `\n` for line breaks and `**bold**` spans.                                               |
| `subtitle`   | `string`             | `undefined`            | Optional muted second-tone text rendered below `text`. Use for supporting context (methodology, source, etc.). Supports `**bold**` too. |
| `maxWidth` | `number \| null` | 14 em, limited by plot width | Wrap at the padded plot width if narrower, down to 4 em. A positive number sets a width in pixels. `null` disables automatic wrapping. |
| `subtitleFontSize` | `number` | `round(fontSize * 12 / 13)` | Optional positive subtitle size in pixels. |
| `dot` | `boolean \| AnnotationDot` | See [Dot marker](#dot-marker) | Omit for a marker matched to the chart, use `true` for an open ring or `false` to hide it. |
| `fontSize`   | `number`             | `13`                   | Font size override in pixels.                                                                                          |
| `priority` | `number` | source order | Lower values get placement and compact-inline preference; ties retain source order. |
| `responsive` | `boolean \| 'hide'` | `true` | `false` pins the annotation inline and exempts it from thinning/count limits; `'hide'` omits it below 400px. |
| `fontWeight` | `number`             | `400` | Font weight override.                                                                                         |
| `offset`     | `AnnotationOffset`   | `undefined`            | Pixel offset from computed position. `{ dx?: number, dy?: number }`.                                                   |
| `anchor`     | `AnnotationAnchor`   | `'auto'`               | Label placement direction: `'top'`, `'bottom'`, `'left'`, `'right'`, `'auto'`.                                         |
| `connector` | `boolean \| ConnectorType \| ConnectorConfig` | `true` | Automatic straight or curved leader. Set `'straight'`, `'curve'`, `'drop-line'`, `{ type, arrow?, bend? }` or `false`. |
| `connectorOffset` | `{ from?, to? }` | `undefined`            | Per-endpoint pixel offsets for the connector line.                                                                     |
| `background` | `string \| true`     | `undefined`            | Background plate behind the text, for readability over chart lines. `true` follows the theme surface.                  |
| `fill` | `string` | theme `annotationLabel` | Primary text color. |
| `stroke` | `string` | theme `annotationLeader` or label ink | Overrides the leader stroke and the default open ring stroke. |
| `opacity`    | `number`             | `1`                    | Opacity (0 to 1).                                                                                                      |
| `zIndex`     | `number`             | `0`                    | Render ordering. Higher values render on top.                                                                          |

#### Text: wrapping, line breaks, and bold spans

An `offset` pins placement even when both values are zero. With `anchor: 'top'` or `'bottom'`, the left edge aligns with the point. Without an offset the block can flip to align its right edge when it would run off the plot. See [migrating saved v9 offsets](../migrating-v10.md#annotations).

Use `\n` for a hard line break. A left-side callout aligns its lines on the right, facing the point.

`**bold**` marks an inline bold span in `text` and in `subtitle`. Emphasis belongs on the key phrase, not the whole block:

```ts
{ type: 'text', x: '2022-06', y: 8.5, text: 'Inflation peaked at **8.5%**' }
```

Only matched pairs turn bold. An unmatched `**` (and an empty `****`) renders literally, so specs with stray asterisks aren't mangled. Bold spans are measured at weight 700, so bounds, collision nudging, and connector exits all account for them.

Primary text and subtitles default to weight 400. Set `fontWeight: 700` for a bold primary line or use `**bold**` for selective emphasis; adding a subtitle does not change the primary weight.

#### Connectors

Automatic placement favors short horizontal and vertical leaders. With `connector: true` or no setting, a leader within 10 degrees of either axis is straight. Other angles use a single curve. A side leader aligns with the first line when the point is at or above the block's midpoint, and with the last line when it is below. A vertical leader follows the aligned edge.

An explicit curve accepts `bend` between -1 and 1. Zero or omission keeps the default bend. Other connector types ignore `bend` with a warning.

The leader starts 6px from the text and stops short of the marker. It disappears if the point falls inside the block or the remaining line is shorter than 8px. The marker can still appear. Set `connector: { type: 'curve', arrow: true }` for an arrow in the label color.

#### Dot marker

A connector without an arrow gets a marker by default. When exactly one line or area path passes within 6px of the endpoint, its color fills a 4px-radius dot with a 2px surface-colored outline. At crossings, on bars and on the secondary series of a dual-axis chart, the marker stays an open ring. An existing endpoint marker supplies its own colors.

On scatter charts the ring has a transparent center and a radius 3.5px larger than the largest point at that position. Set `dot` to an object to override automatic matching. Omitted fields in the object use these defaults.

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `radius` | `number` | `4` | Radius in pixels. |
| `fill` | `string` | theme `annotationMarkerFill` | Interior color. |
| `stroke` | `string` | Connector stroke | Ring color. |
| `strokeWidth` | `number` | `1.5` | Ring width in pixels. |

### RangeAnnotation

A highlighted band or rectangle.

| Field         | Type               | Default                | Description                                                 |
| ------------- | ------------------ | ---------------------- | ----------------------------------------------------------- |
| `type`        | `'range'`          | (required)             | Discriminant.                                               |
| `x1`          | `string \| number` | `undefined`            | Start of the range on x-axis.                               |
| `x2`          | `string \| number` | `undefined`            | End of the range on x-axis.                                 |
| `y1`          | `string \| number` | `undefined`            | Start of the range on y-axis.                               |
| `y2`          | `string \| number` | `undefined`            | End of the range on y-axis.                                 |
| `extendToEdges` | `boolean`        | `true`                 | For ordinal band/point scales, whether the range extends from the data-point center to the band/step edge. Set `false` to anchor at data-point centers. No effect on linear/time scales. |
| `label` | `string` | `undefined` | Single-line label with optional `**bold**` spans. |
| `labelOffset` | `AnnotationOffset` | `undefined`            | Pixel offset for the label. `{ dx?: number, dy?: number }`. |
| `labelAnchor` | `AnnotationAnchor` | `undefined` | An explicit anchor keeps the label in the band. Use `'top'` for a centered label. |
| `fontSize`    | `number`           | theme `small` (12px)                   | Font size override for the range label (px).                |
| `fontWeight`  | `number`           | `500`                  | Font weight override for the range label.                   |
| `fill` | `string` | theme `annotationRangeFill` | Color of the tint or hatch lines. |
| `fillPattern` | `'none' \| 'hatch'` | `'none'` | Use `'hatch'` for diagonal lines in place of the flat tint. |
| `stroke`      | `string`           | `undefined`            | The SVG renderer draws no border. Use a reference line for an edge. |
| `opacity` | `number` | `0.065` light, `0.1` dark | Multiplier for the fill alpha. See below for custom colors. |
| `zIndex` | `number` | `undefined` | Set a number to paint with other annotations, above the marks. |

Range behavior depends on which bounds are provided:

- `x1`/`x2` only: vertical band (full chart height)
- `y1`/`y2` only: horizontal band (full chart width)
- All four: rectangle

On a categorical y axis, the range covers both named rows regardless of the order of `y1` and `y2`. With `extendToEdges: false`, it spans their centers instead.

The label starts 6px inside the top left of the band and can slide within it to clear a data line. A band with `x1` and `x2` needs the label width plus 12px. If it is narrower, the label can share a row above the plot with vertical reference labels. Without a row it stays inside and can extend past the band. An authored `labelOffset` uses the centered position unless you specify a side.

A custom opaque `fill` or theme range color gets 10% opacity. A translucent fill uses its own alpha. An explicit `opacity` overrides either multiplier. Hatching draws 45-degree lines every 6px at twice the resolved opacity, capped at 1.

SVG paints the range behind gridlines and marks and keeps the label above them. With canvas marks or an explicit range `zIndex`, the shading stays in the upper annotation layer.

### RefLineAnnotation

Use `y` for a horizontal line or `x` for a vertical one. If both are supplied, `y` takes precedence. An automatic continuous axis with data expands to include the line, even when `responsive: 'hide'` hides it at a particular width. Text callouts and shaded ranges don't expand the domain.

A line beyond a [fixed bound](./encoding.md#scaleconfig) disappears with its label, even with `clamp: true`. The same applies to an invalid date or a nonpositive value on a log scale. The label takes no space. `ChartLayout.unplacedAnnotations` lists the annotation's index, and `diagnoseChart` reports `annotations.unplaced`.

| Field         | Type                              | Default                | Description                         |
| ------------- | --------------------------------- | ---------------------- | ----------------------------------- |
| `type`        | `'refline'`                       | (required)             | Discriminant.                       |
| `x`           | `string \| number`                | `undefined`            | X-axis value for a vertical line.   |
| `y`           | `string \| number`                | `undefined`            | Y-axis value for a horizontal line. |
| `label` | `string` | `undefined` | Accepts emphasis, for example `Average **5.8%**`. |
| `style` | `'solid' \| 'dashed' \| 'dotted'` | By scale | Dotted on quantitative scales. Solid on time, UTC, band and point scales. |
| `strokeWidth` | `number` | `1.4` dotted, otherwise `1` | Width in pixels. Custom dash arrays default to 1px. |
| `strokeDash` | `number[]` | `undefined` | A nonempty SVG dash array overrides `style`. Use `[2, 2]` for the v9 dotted stroke. |
| `labelOffset` | `AnnotationOffset`                | `undefined`            | Pixel offset for the label.         |
| `labelAnchor` | `AnnotationAnchor` | `undefined` | Sets the side. On its own it keeps the label inside the plot. |
| `labelPlacement` | `'auto' \| 'start' \| 'end' \| 'outside'` | `'auto'` unless `labelAnchor` is authored | Screen-space end selection, automatic containment, or a reserved outside gutter/lane. `labelAnchor` selects the side; an authored offset pins the base. |
| `fontSize`    | `number`                          | theme `small` (12px)                   | Font size override for the label (px). |
| `fontWeight`  | `number`                          | `400`                  | Font weight override for the label. |
| `fill`        | `string`                          | `undefined`            | Use `stroke` to color the line and its label. |
| `stroke`      | `string`                          | theme `annotationRule` | Stroke/line color.                  |
| `opacity`     | `number`                          | `1`                    | Opacity (0 to 1).                   |
| `zIndex`      | `number`                          | `0`                    | Render ordering.                    |

The scale that positions the line determines its stroke. A value threshold on a horizontal bar chart is vertical and dotted.

A horizontal line tries its label above the right end, then above the left, then below each end in the same order. If all four positions collide, it uses the upper right and warns. Set `labelPlacement: 'outside'` to reserve a right gutter with a background plate and connector. The label wraps to a width of 25% of the figure, bounded between 24px and 160px.

A vertical line extends into a row above the plot. Its label sits 6px to the right or flips to the left near the edge. Close pairs can split across the two sides before taking a second row. When a row cannot fit, the label stays beside the line inside the plot. Explicit `'outside'` placement warns on fallback.

In faceted charts, panels in a row share a height allowance of up to a quarter of the row. Each vertical line gets its own row in a panel, and range labels stay inside.

Automatic labels have no plate or connector. For the separate bar list stroke defaults see [BarlistSpec](barlist-spec.md).

### Annotation example

```ts
annotations: [
  // Horizontal threshold line
  { type: "refline", y: 100, label: "Target", style: "dashed", stroke: "#e45" },
  // Highlighted time range
  {
    type: "range",
    x1: "2023-06-01",
    x2: "2023-09-01",
    label: "Summer",
    opacity: 0.08,
  },
  // Text callout with fine-tuned positioning
  {
    type: "text",
    x: "2023-07-15",
    y: 142,
    text: "All-time high",
    anchor: "top",
    offset: { dy: -8 },
    connector: true,
  },
];
```
