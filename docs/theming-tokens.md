---
title: "Theming tokens"
description: "ThemeConfig fields, named presets and the CSS custom properties a page can set to restyle charts and tables without changing a spec."
section: tokens
order: 1
---

# Theming tokens

`ThemeConfig` fields (set in a spec, a theme provider or a mount option) and `--oc-*` CSS custom properties (set by the host page) control a chart's colors, type, spacing and surfaces, and they share one set of defaults. This page lists both, with the named presets and the derived color ramps. Set the CSS properties on the element a chart mounts into or on an ancestor. A theme value from the spec, a provider or a mount option takes priority over the stylesheet for that role.

[Theme](reference/theme.md) has the field-by-field reference and the merge order, and [Theme roles](theme-roles.md) lists each CSS input with its typed path and default. For the v10 default changes and a recipe that restores the v9 look, see [Migrating to v10](migrating-v10.md). For removed forms and v8 styling, see [Migrating to v9](migrating-v9.md).

See it: [Theming and tokens](https://openchart.steamfield.io/docs/style/theming/) and [Presets](https://openchart.steamfield.io/docs/style/presets/).

### ThemeConfig fields


```ts
const theme: ThemeConfig = {
  colors: {
    // Existing fields still work as plain strings
    background: '#ffffff',
    text: '#1a1a1a',

    // New: semantic colors
    positive: '#10b981',
    negative: '#e11d48',
    annotationFill: 'rgba(0,0,0,0.05)',
    annotationText: '#555',

    // New: TokenValue pairs for explicit light/dark control
    background: { light: '#fff1e5', dark: '#1a1311' },
    text: { light: '#33302e', dark: '#f2dfce' },
  },

  fonts: {
    // New: weight scale
    weights: { normal: 400, medium: 500, semibold: 600, bold: 700 },
  },

  spacing: {
    // Existing
    padding: 16,
    chromeGap: 4,

    // New
    chromeToChart: 8,
    chartToFooter: 12,
    axisMargin: 4,
  },

  // New: per-element chrome typography (was string-only for color)
  chrome: {
    title: { fontWeight: 700, fontSize: 24, lineHeight: 1.2 },
    subtitle: { fontWeight: 400, lineHeight: 1.4 },
    eyebrow: { color: '#e3120b', fontWeight: 700 },

    // Color-only overrides use the same object form.
    source: { color: '#666' },
  },

  // New: series color assignment strategy
  seriesStrategy: 'accent-neutral',
};
```

### TokenValue: explicit light/dark colors

Any color field in `ThemeConfig` now accepts `TokenValue`:

```ts
type TokenValue = string | { light: string; dark: string };
```

When you pass a `{ light, dark }` pair, `adaptTheme()` uses your explicit dark value instead of computing one algorithmically. Plain strings still work exactly as before.

```ts
// Before: adaptTheme() guesses a dark version of salmon
{ colors: { background: '#fff1e5' } }

// After: you control both modes
{ colors: { background: { light: '#fff1e5', dark: '#1a1311' } } }
```

### SeriesStrategy

Controls how categorical colors are assigned based on series count. Default is `'palette'`, which preserves current behavior exactly.

```ts
// Editorial convention: accent-only for single series,
// accent + neutral grays for 2-4, full palette for 5+
seriesStrategy: 'accent-neutral'
```

The neutral grays are surface-aware: on light backgrounds the second series gets the darkest gray (strongest contrast first), on dark backgrounds the brightest.

### Named presets

Four primary presets exported from `@opendata-ai/openchart-core`:

| Preset | Feel |
|--------|------|
| `essay` | Serif titles, warm background, generous spacing |
| `wire` | Monospace, dense, tight chrome, dashboard feel |
| `broadsheet` | Newspaper editorial: warm paper, red masthead `rule` and eyebrow, 24/700 title, square corners |
| `terminal` | Dense dark product surface, dark in both modes, one cyan accent (`seriesStrategy: 'accent-neutral'`) |

```ts
import { essay, wire } from '@opendata-ai/openchart-core';

// React
<Chart spec={spec} theme={essay} />

// Vanilla
createChart(container, spec, { theme: wire });
```

### categoricalFill and hairline

`ThemeColors` carries two fields beyond `categorical`: `categoricalFill` (the
quieter variant used for area-filling marks: bar, area, arc, waffle,
calendar, rect) and `hairline` (the structural line color for axis lines and
separators, distinct from `gridline`, which is lighter). If you set only
`colors.categorical`, `categoricalFill` is copied from it so a custom palette
never drifts between strokes and fills; set `categoricalFill` explicitly to
control the two independently.

```ts
theme: {
  colors: {
    categorical: ['#1d5f8a', '#e3120b', '#7fb0d3'],
    categoricalFill: ['#3b7097', '#ee493a', '#97c2e2'],
    hairline: 'rgba(0,0,0,0.14)',
  },
}
```

A domain with more series than the palette carries (six by default) extends
from a secondary six-slot ramp and emits a warning. Six categorical series is
already the point where a chart should bucket the tail, facet, or
direct-label instead of adding a seventh hue.

### The derived neutral ramp

Every secondary gray in the system (`--oc-gray-100` through `-800`,
`--oc-text-secondary`, `--oc-text-faint`, `--oc-border`) is computed by
mixing the theme's `text` color toward its `background`, not read from a
fixed zinc ladder. A warm or cool custom theme gets warm or cool grays for
free instead of zinc showing up uninvited beside the palette. The ramp lives
on `ResolvedTheme.colors.neutral` (`100`/`200`/`300`/`400`/`600`/`800`, plus
`secondary` = `800`, `faint` = `300`, `border` = `100`, plus `surface`) and is
computed once in `resolveTheme`/`adaptTheme`. Live mounts write every resolved
role, derived grays included, as private `--_oc-*` properties on their own root. `surface` is the opaque color the theme paints on (the background itself
when it is opaque, otherwise the mode's `--oc-bg` token) and is the single
source for knockout rings, stacked-segment seams, table cell fills, graph node
rings, annotation marker/plate fills, and authored background tokens. When the
background is transparent (the default) the ramp falls back to the static
token defaults, which is why the default theme and the generated `tokens.css`
never disagree.

### Radius ladder and hover tokens

| Token | Default | Used for |
|---|---|---|
| `--oc-radius-sm` | 2px | mark corners (bars, calendar/waffle cells), legend swatches, focus rings |
| `--oc-radius-md` | 6px | inputs, buttons, delta chips |
| `--oc-radius-lg` | `var(--oc-border-radius)` (8px) | tooltip, listbox, panels, graph legend/search |
| `--oc-radius-full` | 999px | pill-shaped chips |
| `--oc-hover-dim` | 0.3 | opacity the rest of a series/legend drops to on hover |
| `--oc-hover-duration` | 140ms | hover fade transition |
| `--oc-map-hover-dim` | 0.75 | map-local override; dimming 3000 county paths at 0.3 reads as a blackout, so maps use a lighter dim and only on legend-bin hover, never on feature hover |
| `--oc-positive-tint` / `--oc-negative-tint` | 10% color-mix toward `--oc-bg` | delta chip backgrounds |

`--oc-border-radius` (8px) drives containers and tooltips. A CSS value on the
host applies when `theme.borderRadius` is omitted. An authored `theme.borderRadius`
takes precedence. Mark geometry uses the fixed `--oc-radius-sm`
regardless, so a theme with `borderRadius: 0` still draws a 2px bar-end
radius.

`--oc-positive`/`--oc-negative` are generated to match
`DEFAULT_THEME.colors.positive`/`.negative` exactly in both modes. A
`token-theme-parity` test asserts this, along with the four weight tokens,
`--oc-gridline`, `--oc-axis`, `--oc-border-radius`, `colors.neutral`, and
`--oc-animation-stagger`, so the JS theme and the generated CSS tokens can't
drift apart.

### The editorial rule

`ThemeConfig.rule` draws a short colored bar above the chrome block: the
Economist/FT masthead device. It is `null` on every theme but `broadsheet`.

```ts
theme: {
  rule: { color: { light: '#e3120b', dark: '#f4463f' }, width: 40, thickness: 3 },
}
```

`color` accepts a `TokenValue`, so it goes through the same light/dark pairing
as `chrome.*.color` and needs no dark-mode branch. `computeChrome` reserves
`thickness + chromeGap` above the eyebrow/title and the renderer draws it as
`<rect class="oc-chrome-rule">`. No top chrome means no rule.

### CSS custom properties

The public `--oc-*` properties are inputs from the page. Defaults live in
`tokens.css` and `dark.css` as fallbacks inside private `--_oc-*` properties, so
setting a public property never fights the library's own declarations. Set
them on the element passed to the mount or on any ancestor:

```css
.publication {
  --oc-title-size: 24px;
  --oc-series-1: #064983;
}
.publication[data-mode="dark"] {
  --oc-series-1: #75c2f2;
}
```

Before it measures, a mount reads each shared role in [Theme roles](theme-roles.md)
from its host's cascade. It accepts px, rem, em and `calc()` lengths, numeric
weights, font lists and any color the browser can resolve, and converts colors
such as `oklch()` to sRGB. A value it can't use is skipped: the role falls back to
the next lower source and the mount reports `theme.invalid-override` at a path
such as `/hostTheme/--oc-title-size` through `onDiagnostic` (or `onWarn` without
it). The resolved values are written as private `--_oc-*` properties on the
chart's root, tooltip and controls; the public properties are never written on a
live chart, so read resolved values from `chart.layout.theme` rather than from
computed style. Use your own selector on the host or an ancestor. A variable set
only on a descendant cannot affect measurement.

The mount follows attribute changes on its host and ancestors (a class, an inline
style, a `data-mode` switch), font loads, and the system color scheme under
`darkMode: 'auto'`. Call `refreshTheme()` after a change it can't observe, such
as a stylesheet that loads or is edited later. Removing a property restores the
next lower source. SVG and raster exports serialize the committed values, so a
detached file needs no page CSS. On a server, pass the same values as `hostTheme`
([Static rendering](static-rendering.md#publisher-defaults-in-a-report)).

Theme layers deep-merge in this order: spec theme, provider theme, component prop
(or mount/compile option). For layered charts, chrome, axes and legend use the
layer theme (or the first leaf's when the layer sets none), and each leaf's marks
use its own theme merged over the layer theme.
Objects merge by leaf; arrays and `{ light, dark }` pairs replace atomically.
`colors: string[]` remains shorthand for `colors.categorical`. `null` replaces:
use `rule: null` to remove a preset rule. Partial rules inherit unspecified
preset values; without a preset, width is 40px, thickness is 3px, and color is
theme text ink. Authored `chrome.<element>.fontSize` overrides the general
`fonts.sizes` scale. Chrome color shorthand is now `{ color: '...' }`.

The default headline is Schibsted Grotesk at 26px and weight 700 over Inter
body text; a theme or stylesheet family replaces both unless
`chrome.title.fontFamily` is set. The subtitle is 15px (14px in Sankey), axis
ticks are 13px (12px where a category axis needs it), and small, source, byline
and footer text is 12px. Padding is 20px, the chrome gap 6px, chrome-to-chart
spacing 16px and chart-to-footer spacing 12px. The background remains
transparent. The empty `editorial` preset was removed (omit `theme` instead).
`clarity` is deprecated and retains only its background, axis, and eyebrow
colors. Use `ThemeConfig` for input and `ResolvedTheme` for output; the `Theme`
alias was removed.


### Annotation tokens

Set each annotation color under `theme.colors` as a single color or a `{ light, dark }` pair. A color on the annotation takes precedence.

| Theme field | Publisher CSS | Light | Dark |
| --- | --- | --- | --- |
| `annotationLabel` | `--oc-annotation-label` | `#27272a` | `#d1d5db` |
| `annotationMuted` | `--oc-annotation-muted` | `#52525b` | `#9ca3af` |
| `annotationLeader` | `--oc-annotation-leader` | `#85858a` | `#9aa0a6` |
| `annotationRule` | `--oc-annotation-rule` | `#6b6b70` | `#9ca3af` |
| `annotationRangeFill` | `--oc-annotation-range-fill` | `#09090b` | `#fafafa` |
| `annotationMarkerFill` | `--oc-annotation-marker-fill` | Surface | Surface |
| `annotationPlate` | `--oc-annotation-plate` | Surface | Surface |

The default range tint uses 6.5% opacity in light mode and 10% in dark mode. An opaque range color supplied through `fill`, the theme or publisher CSS gets 10% in either mode. A translucent color keeps its own alpha. Setting `opacity` on the range replaces the multiplier. For example, `fill: 'rgba(0, 102, 167, 0.3)'` gives a 30% tint, or 15% with `opacity: 0.5`. Hatch lines use twice the multiplier, capped at 1.

Automatic range labels use `annotationMuted`. With a custom fill, the label mixes 45% of the fill color with 55% of `annotationLabel`. Pinned range labels use `annotationLabel`.

An arrow takes the callout's text color. Other leaders use `annotationLeader`. The surface fills an open ring or outlines a series-colored dot. Explicit text backgrounds and horizontal reference labels in the outside gutter can use `annotationPlate`. The generic `annotationText` and `annotationFill` fields retain their other uses.

## Categorical palette slots

`ThemeConfig.colors.categorical` and `categoricalFill` accept arrays of CSS color strings or `{ light, dark }` color pairs. Arrays replace inherited palettes as a whole. Omitted `categoricalFill` inherits the categorical palette, including its pairs; resolved theme colors remain plain strings for the selected mode. Use paired slots when preserving a light palette while retaining a different dark palette. Default v8 migration writes the released v8 colors this way; migration with `{ styling: 'v9' }` adopts the current defaults. The CSS equivalents are `--oc-series-1` through `--oc-series-6` and their `-fill` variants, numbered from one. A stroke alone also supplies its slot's fill; a fill alone leaves the stroke unchanged. An authored `categorical` array without `categoricalFill` replaces the CSS fills too.
