---
title: "Accessibility"
description: "What every chart does for screen readers and keyboards, the options you add, and the WCAG 2.1 mapping."
section: output
order: 1
---

# Accessibility

What openchart does for accessibility automatically, what you can opt into, and how it maps to WCAG 2.1. If you're filling out a procurement checklist, this page is the answer key.

```json demo title="US inflation with authored alt text" source="US Bureau of Labor Statistics, CPI-U (via FRED CPIAUCSL)" height=420
{
  "mark": { "type": "line", "strokeWidth": 2.5 },
  "description": "US inflation fell to 0.3% in the second quarter of 2020, rose to a peak of 8.5% in the third quarter of 2022, then eased to 2.6% by the end of 2024.",
  "data": [
    { "date": "2019-01-01", "rate": 1.6 },
    { "date": "2019-04-01", "rate": 2.0 },
    { "date": "2019-07-01", "rate": 1.8 },
    { "date": "2019-10-01", "rate": 1.8 },
    { "date": "2020-01-01", "rate": 2.5 },
    { "date": "2020-04-01", "rate": 0.3 },
    { "date": "2020-07-01", "rate": 1.0 },
    { "date": "2020-10-01", "rate": 1.2 },
    { "date": "2021-01-01", "rate": 1.4 },
    { "date": "2021-04-01", "rate": 4.2 },
    { "date": "2021-07-01", "rate": 5.4 },
    { "date": "2021-10-01", "rate": 6.2 },
    { "date": "2022-01-01", "rate": 7.5 },
    { "date": "2022-04-01", "rate": 8.3 },
    { "date": "2022-07-01", "rate": 8.5 },
    { "date": "2022-10-01", "rate": 7.7 },
    { "date": "2023-01-01", "rate": 6.4 },
    { "date": "2023-04-01", "rate": 4.9 },
    { "date": "2023-07-01", "rate": 3.2 },
    { "date": "2023-10-01", "rate": 3.2 },
    { "date": "2024-01-01", "rate": 3.1 },
    { "date": "2024-04-01", "rate": 3.4 },
    { "date": "2024-07-01", "rate": 2.9 },
    { "date": "2024-10-01", "rate": 2.6 }
  ],
  "encoding": {
    "x": { "field": "date", "type": "temporal", "axis": { "tickCount": 6 } },
    "y": {
      "field": "rate",
      "type": "quantitative",
      "axis": { "title": "Year-over-year change (%)", "format": ".0f", "grid": true }
    }
  },
  "chrome": {
    "title": "US inflation peaked at 8.5% in 2022 and eased to 2.6% by the end of 2024",
    "subtitle": "Consumer price index, year-over-year change, %, quarterly 2019–2024"
  }
}
```

A screen reader announces this chart by the `description` sentence in its spec, and can read all 24 quarterly values from the hidden data table the chart builds beside it. Tab to the chart, and the arrow keys step through its data.

## Contents

- [What's automatic](#whats-automatic)
- [Custom alt text](#custom-alt-text)
- [Hiding a decorative chart](#hiding-a-decorative-chart)
- [Pattern fills](#pattern-fills)
- [Dev-mode contrast warnings](#dev-mode-contrast-warnings)
- [Colorblind-safe palettes](#colorblind-safe-palettes)
- [Static output](#static-output)
- [Keyboard inspection and host announcements](#keyboard-inspection-and-host-announcements)
- [WCAG mapping](#wcag-mapping)

## What's automatic

Live chart mounts get these without configuration, in the vanilla adapter and all framework components (React, Vue, Svelte). Standalone SVG follows the [static output](#static-output) contract below:

- **Alt text**: a generated description of the chart (mark type, title, data range, series, point count) set as `aria-label` on the SVG’s `.oc-graphic` group with `role="img"`. The SVG root has `role="group"`; links and focusable controls sit outside the graphic.
- **Screen reader data table**: a visually hidden HTML `<table>` with the chart's data rendered alongside the SVG, so screen reader users can read the actual values.
- **Per-mark ARIA labels**: each bar, slice, and point carries a descriptive label for assistive technology.
- **Keyboard navigation**: the chart container is focusable; arrow keys move between marks, Enter/Space shows the tooltip, Escape dismisses it. In edit mode (`interaction: 'edit'`, or an `onEdit` handler) arrows nudge the selected annotation instead, so reader navigation is off; `'read'` and `'select'` keep it. Focus indicators use the `--oc-focus` token, which has distinct light and dark values so the ring is visible in both modes.
- **Dismissible tooltips**: Escape hides a visible tooltip even while hovering, without moving the pointer (WCAG 1.4.13).
- **[Data tables](tables.md)**: semantic HTML (`<table>`, `<th scope="col">`), ARIA grid roles, sort state attributes, and a live region announcing sort/search changes.

## Custom alt text

The generated description is a reasonable default, not an editorial one. Replace it with the top-level `description` field (same convention as Vega-Lite):

```ts
const spec = {
  mark: "line",
  description: "US unemployment fell from 14.7% in April 2020 to 3.4% by January 2023.",
  data,
  encoding: { ... },
};
```

`a11y.description` is the canonical form and wins when both are set:

```ts
const spec = {
  mark: "line",
  a11y: { description: "US unemployment fell from 14.7% to 3.4%." },
  data,
  encoding: { ... },
};
```

When neither is present, auto-generation remains the fallback. Write alt text that states the takeaway, not the chart type; the data table already covers the values.

This chart sets its alt text with `a11y.description` and keeps the generated data table with `a11y.table: true`, the default for live charts. The [A11yConfig reference](reference/chart-spec.md#a11yconfig) lists all three options.

```json demo title="Population with a11y options" source="UN Population Division, World Population Prospects 2024" height=440
{
  "mark": "bar",
  "a11y": {
    "description": "India and China each have more than 1.4 billion people, over four times the population of the United States, which ranks third.",
    "table": true
  },
  "data": [
    { "country": "India", "population": 1463000000 },
    { "country": "China", "population": 1410000000 },
    { "country": "United States", "population": 347000000 },
    { "country": "Indonesia", "population": 285000000 },
    { "country": "Pakistan", "population": 255000000 },
    { "country": "Nigeria", "population": 240000000 },
    { "country": "Brazil", "population": 217000000 },
    { "country": "Bangladesh", "population": 175000000 },
    { "country": "Russia", "population": 144000000 },
    { "country": "Ethiopia", "population": 135000000 }
  ],
  "transform": [
    { "calculate": { "op": "/", "field": "population", "value": 1000000 }, "as": "millions" }
  ],
  "encoding": {
    "x": {
      "field": "millions",
      "type": "quantitative",
      "axis": { "title": "Population (millions)", "format": ",.0f" }
    },
    "y": { "field": "country", "type": "nominal", "sort": "-x" }
  },
  "labels": { "format": ",.0f" },
  "chrome": {
    "title": "India and China each have more than four times as many people as the United States",
    "subtitle": "Population of the ten most populous countries, 2025 projection, millions"
  }
}
```

## Hiding a decorative chart

If a chart is purely decorative or the surrounding text already conveys the same information, opt it out of the accessibility tree:

```ts
const spec = {
  mark: "area",
  a11y: { hidden: true },
  data,
  encoding: { ... },
};
```

This sets `aria-hidden="true"` on the SVG and skips the screen reader table and keyboard navigation (a hidden chart must not be a tab stop). Use sparingly.

## Pattern fills

Color is the only series encoding by default. For readers with color vision deficiency, or output that may be printed in grayscale, opt into per-series SVG patterns on filled marks (bar, area, arc):

```ts
const spec = {
  mark: { type: "bar", fillPattern: "auto" },
  data,
  encoding: {
    x: { field: "quarter", type: "nominal" },
    y: { field: "twh", type: "quantitative", stack: "zero" },
    color: { field: "source", type: "nominal" },
  },
};
```

How `'auto'` behaves:

- Series get patterns in order: diagonal hatch, dots, crosshatch, vertical lines (cycling past four).
- The pattern is layered over the series color: the tile background is the series color and the pattern lines are contrast-picked (white or near-black) per light/dark mode.
- **Minimum-area rule**: marks thinner than 12px in their narrow dimension (thin stacked segments, sub-1% pie slivers) keep their solid fill. A pattern that small reads as noise, and the series is still identifiable from its larger siblings and the legend.
- Assignment is deterministic: the same spec always produces the same patterns, so visual baselines stay stable.

Two limitations to know about: gradient fills are replaced by a solid tile of the gradient's representative color when patterned, and legend swatches stay solid color.

In this chart each power source carries its own pattern over its color. The 2016 solar segment is under 12px tall, so it keeps a solid fill.

```json demo title="US electricity mix with pattern fills" source="Our World in Data (owid/electricity-mix)" height=460
{
  "mark": { "type": "bar", "fillPattern": "auto" },
  "data": [
    { "year": "2016", "source": "Coal", "share": 31.2 },
    { "year": "2016", "source": "Gas", "share": 34.8 },
    { "year": "2016", "source": "Nuclear", "share": 20.3 },
    { "year": "2016", "source": "Hydro", "share": 6.6 },
    { "year": "2016", "source": "Wind", "share": 5.7 },
    { "year": "2016", "source": "Solar", "share": 1.4 },
    { "year": "2023", "source": "Coal", "share": 16.2 },
    { "year": "2023", "source": "Gas", "share": 43.5 },
    { "year": "2023", "source": "Nuclear", "share": 18.6 },
    { "year": "2023", "source": "Hydro", "share": 5.8 },
    { "year": "2023", "source": "Wind", "share": 10.1 },
    { "year": "2023", "source": "Solar", "share": 5.8 }
  ],
  "encoding": {
    "x": { "field": "year", "type": "ordinal" },
    "y": {
      "field": "share",
      "type": "quantitative",
      "stack": "zero",
      "axis": { "title": "Share of generation (%)", "format": ".0f", "grid": true }
    },
    "color": { "field": "source", "type": "nominal" }
  },
  "labels": { "density": "none" },
  "chrome": {
    "title": "Coal's share of US electricity fell from 31% to 16% between 2016 and 2023",
    "subtitle": "Share of generation from the six main sources, %"
  }
}
```

The default is `'none'`. Line strokes don't participate; use `encoding.strokeDash` to differentiate line series without color.

## Dev-mode contrast warnings

Opt into WCAG contrast diagnostics at compile time:

```ts
import { compileChart } from "@opendata-ai/openchart-engine";

compileChart(spec, { width: 800, height: 500, dev: true });
```

With `dev: true`, the engine logs a `console.warn` for:

- **Adjacent series pairs below 3:1** (WCAG 1.4.11) on stacked/grouped filled marks. Series render in domain order, so consecutive series sit next to each other.
- **Series colors below 3:1 against the chart background** (skipped when the background is `transparent`, the default, since the host page's surface is unknown at compile time).
- **Text theme tokens below 4.5:1** against the background (WCAG 1.4.3).

Each warning names both colors, the measured ratio, and the nearest passing color (computed by adjusting lightness while preserving hue). Warnings are advisory: they never throw and never fire without the flag.

The gate is a compile option rather than an environment check on purpose. The engine runs in browsers, Node, and SSR; your host decides what "dev" means:

```ts
// e.g. in a Vite app
compileChart(spec, { width, height, dev: import.meta.env.DEV });
```

## Colorblind-safe palettes

At the default threshold of 15, the light stroke palette passes deuteranopia and the dark stroke palette passes tritanopia. The remaining array/deficiency combinations fail. See [each array's result and nearest pair](design-system.md#categorical-palette) for all four deficiencies. Two tools help inspect palettes:

- `simulateColorBlindness(color, type)` and `checkPaletteDistinguishability(colors, type, minDistance?)` from `@opendata-ai/openchart-core`, covering `protanopia`, `deuteranopia`, `tritanopia`, and `achromatopsia`.
- The `testing--a11y--colorblind-palette-audit` story renders the default palette through all four simulations; its visual baseline tracks simulation output. `palette-a11y.test.ts` guards measured distance floors and default-threshold results.

The check uses CIE76 distance in simulated Lab space, with a default `minDistance` of 15. This is a heuristic for small categorical marks: it exceeds the roughly 2.3-unit just-noticeable difference and rejects the measured confusable deuteranopia pairs at 7.15 and 12.04, while blue/orange passes all three chromatic simulations. Existing sRGB-distance thresholds must be retuned. See the [color accessibility API](reference/colors.md).

Under the Machado model, tritanopia results are less reliable than protanopia and deuteranopia results.

For guaranteed series identification independent of color, combine palettes with [pattern fills](#pattern-fills).

## WCAG mapping

| WCAG 2.1 criterion | Requirement | openchart behavior |
| --- | --- | --- |
| 1.1.1 Non-text Content | Text alternative for graphics | Automatic alt text; author override via `description` / `a11y.description` |
| 1.3.1 Info and Relationships | Structure available to AT | Screen reader data table; semantic table markup; per-mark ARIA labels |
| 1.4.1 Use of Color | Color not the only visual means | Opt-in `fillPattern: 'auto'`; `strokeDash` for lines; labeled marks |
| 1.4.3 Contrast (Minimum) | 4.5:1 for text | Default theme passes; dev-mode warnings flag failing text tokens |
| 1.4.11 Non-text Contrast | 3:1 for graphical objects | Dev-mode warnings flag failing series pairs and series/background combos |
| 1.4.13 Content on Hover or Focus | Dismissible, hoverable, persistent | Tooltips dismiss on Escape without pointer movement |
| 2.1.1 Keyboard | All functionality via keyboard | Arrow-key mark navigation, Enter/Space for tooltip, Escape to dismiss |
| 2.4.7 Focus Visible | Visible focus indicator | `--oc-focus` outline on container and focused marks, light and dark values |

Sonification and VPAT paperwork are out of scope for the library itself.

## Static output

`renderStaticSVG` returns SVG only. It never generates an HTML data table or keyboard mark navigation. The SVG root uses `role="group"`; its `.oc-graphic` group uses `role="img"` and an `aria-label` from the figure description. Because an image's children are presentational to assistive technology, authored mark descriptions become native `<title>` pointer tooltips instead of per-mark ARIA labels. Static legends, footnotes and note markers have no button roles or tab stops. The host supplies its own finding sentence, caption and accessible HTML table, including row links or details disclosures.

Set `encoding.description: { field: 'rowText' }` for an individual mark, or `{ value: 'Published green rate' }` for constant series text. Strings are preserved; numeric and temporal fields can use `format`. A line/area path represents a series and requires constant description text across that series. Mixed field values warn and omit the path description; add a point layer for per-observation descriptions. Figure text belongs in `a11y.description`, independently of mark descriptions. Authored mark text does not replace generated series metadata or rename series in the figure summary.

Use `a11y: { hidden: true }` for a decorative static cell whose host table already states the value. It sets `aria-hidden` and omits the image role. Static rendering does not add a table even with `a11y.table: true`. On live chart mounts, `a11y.table` defaults to `true`; setting it to `false` suppresses the generated table while keeping mark keyboard navigation available. This supports a host-owned table beside a live island as well as a static fallback. See [static rendering](static-rendering.md) for the complete two-theme pattern.

## Keyboard inspection and host announcements

Live charts prefer authored `encoding.description` text for focusable mark labels. Pass `onMarkFocus` to `createChart` (or the Chart wrapper) to announce the focused observation in a host-owned region. The callback fires when keyboard navigation reaches a different mark.

Its `MarkFocusEvent` includes `datum`, optional `series`, stable `key`, optional `description`, the navigated `SVGElement` and the triggering `FocusEvent | KeyboardEvent`. `description` reads that element's current `aria-label`, so it contains authored text when supplied and otherwise the generated mark label. `element` is selected by `data-mark-id` and can be a wrapper `<g>` for bars, lines or areas rather than the inner data shape. It is separate from mouse `MarkEvent` callbacks.

```html
<div id="chart"></div>
<p id="chart-status" role="status" aria-live="polite"></p>
```

```ts
import type { MarkFocusEvent } from '@opendata-ai/openchart-core';
import { createChart } from '@opendata-ai/openchart-vanilla';

const container = document.querySelector<HTMLDivElement>('#chart')!;
const status = document.querySelector<HTMLParagraphElement>('#chart-status')!;

createChart(container, spec, {
  onMarkFocus: ({ description }: MarkFocusEvent) => {
    status.textContent = description ?? '';
  },
});
```

The example announces the current mark label, including the generated fallback when no authored description exists. Provide `encoding.description` when the host needs specific authored wording. `description` is undefined only when the navigated element lacks an `aria-label`; it is not an indicator of whether the author supplied text. Update `textContent`, as above, to keep the announcement literal. `a11y.hidden: true` disables live navigation; `a11y.table: false` does not.
