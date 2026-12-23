---
title: "Design system"
description: "The default palette, type scale, spacing, mark defaults, interaction language, motion timings and presets."
section: tokens
order: 2
---

# Design system

This page records the defaults every chart, table, map, graph and Sankey diagram ships with: the palette, type scale, spacing and radius ladders, per-mark defaults, hover, legend, tooltip and keyboard behavior, motion timings, the named presets and the dark-mode rules. Every value was read from `packages/core` and `packages/engine`. Change any of them with a [theme](reference/theme.md) or the [CSS tokens](theming-tokens.md).

See it: [Color palettes](https://openchart.steamfield.io/docs/style/color/), [Presets](https://openchart.steamfield.io/docs/style/presets/) and [Dark mode](https://openchart.steamfield.io/docs/style/dark-mode/).

For chart-type selection, editorial writing and annotation guidance, see the [OpenChart skill references](https://github.com/tryopendata/skills/tree/main/plugins/openchart/skills/openchart/references/).

## Principles

Precision and trust (the Stripe/Mercury register) applied to editorial
charts. The same quality bar applies everywhere, but execution is
context-driven: a standalone chart breathes (20px padding, a title roughly
twice the subtitle's size), while tables and dashboard tiles run dense.

Pure neutrals on light backgrounds (`#09090b` ink on white). Every secondary
gray is derived by mixing the theme's text color toward its background,
rather than a fixed zinc ladder, so a custom warm or cool theme gets matching
grays for free. One accent color (blue, slot 1 of the categorical palette)
means "the series the headline is about." Data hues differ in lightness as
well as hue, so slots stay apart under color-vision deficiency; dark mode
uses its own lighter set rather than reusing light hexes. Structure is drawn
with hairlines (14% alpha ink) and gridlines lighter than the hairline (5%
alpha); nothing casts a shadow except the tooltip.

## Color

### Categorical palette

Six slots, blue in slot 1 and ochre in slot 2. Adjacent hues, including the
wrap from slot 6 back to slot 1, differ by at least 80 degrees, and lightness
varies from slot to slot so pairs that lose hue separation under color-vision
deficiency keep a lightness difference. Each slot has a stroke for lines and
points and a fill for bars, areas, slices and cells; the fill is the same hue
and reads quieter beside a line. Dark mode uses its own lighter set.

| Slot | Stroke (light) | OKLCH | Fill (light) | OKLCH | Stroke (dark) | Fill (dark) |
|---|---|---|---|---|---|---|
| 1 | `#0066a7` | 0.496 / 0.130 / 247 | `#2278ae` | 0.549 / 0.115 / 242 | `#75c2f2` | `#67b6e7` |
| 2 | `#9b6d1d` | 0.569 / 0.108 / 76 | `#b08652` | 0.649 / 0.086 / 71 | `#fecf7e` | `#fcc48e` |
| 3 | `#0b4c39` | 0.372 / 0.070 / 168 | `#06593f` | 0.412 / 0.085 / 165 | `#1f9a7c` | `#449171` |
| 4 | `#83628d` | 0.545 / 0.076 / 318 | `#987e9c` | 0.627 / 0.054 / 322 | `#f8d6fa` | `#eacff5` |
| 5 | `#4d5c1d` | 0.448 / 0.089 / 122 | `#5a6725` | 0.488 / 0.091 / 119 | `#9bb272` | `#9aa35d` |
| 6 | `#6e1957` | 0.379 / 0.137 / 341 | `#6c345b` | 0.412 / 0.095 / 340 | `#af639d` | `#a16691` |

Source: `packages/core/src/colors/palettes.ts`: `CATEGORICAL_PALETTE`,
`CATEGORICAL_FILL_PALETTE`, `CATEGORICAL_PALETTE_DARK`,
`CATEGORICAL_FILL_PALETTE_DARK`. Hexes are stored as sRGB so browser, canvas
and headless scales use the same ink; the OKLCH triples above are measured
from those hexes for reference. On white, light strokes reach 4.57:1 to
10.83:1 and light fills 3.29:1 to 9.21:1. On `#09090b`, dark strokes reach
4.83:1 to 15.15:1 and dark fills 4.57:1 to 13.97:1.

A line or area stroke on a light canvas is drawn as given when it clears 3:1
against the surface, and darkened through `adaptForLightLineStroke`
(`packages/core/src/theme/dark-mode.ts`) only when it doesn't
(`adaptSeriesStroke` in `packages/engine/src/charts/utils.ts`). Every default
light stroke clears 3:1, so none is darkened and adjacent slots keep their
measured separation.

### Extended palette (series 7+)

A domain with more than six categorical series extends from a second
six-slot ramp and emits a warning. Six is already the point past which a
chart should bucket the tail (see `other` under Sankey and Waffle below),
facet, or direct-label instead of adding a seventh hue.

| Slot | Light | Dark |
|---|---|---|
| 7 | `#6e9b82` | `#9bd2b4` |
| 8 | `#3c1982` | `#644bb9` |
| 9 | `#cd8219` | `#cd7d0f` |
| 10 | `#8769e6` | `#af7dff` |
| 11 | `#372d05` | `#736437` |
| 12 | `#d71e5f` | `#c896af` |

Source: `CATEGORICAL_EXTENDED_PALETTE` in `packages/core/src/colors/palettes.ts`
for light mode; the dark ramp lives with the overflow logic in
`packages/engine/src/compile/color-scale-range.ts`.

`seriesStrategy: 'accent-neutral'` keeps slot 1 and gives the next series
greys, darkest first on light surfaces (`#44444d`, `#6a6a73`, `#93939c`) and
lightest first on dark ones (`#bcbcc5`, `#888891`, `#5e5e67`).

### Color-vision checks

Machado severity-1.0 simulation uses a heuristic CIE76 threshold of 15 for
small categorical marks. It rejects measured confusable pairs at 7.15 and
12.04, while accepting blue/orange under all three chromatic simulations.
Small marks need more separation than the roughly 2.3-unit just-noticeable
difference; 15 sits between the confusable pairs and the clearly distinct
ones. This is a screening heuristic, not a guarantee of accessibility. Under
the Machado model, tritanopia results are less reliable than protanopia and
deuteranopia results.

Every array passes the three chromatic simulations and fails grayscale
(achromatopsia), where some pairs sit within 1 to 4 units. Below are the
nearest pairs after simulation; a palette passes when its nearest distance is
at least 15.

| Array | Deficiency | Nearest pair | CIE76 distance | Result at 15 |
|---|---|---|---:|---|
| Stroke light | deuteranopia | `#0b4c39` / `#6e1957` | 16.52 | Pass |
| Stroke light | protanopia | `#9b6d1d` / `#4d5c1d` | 15.97 | Pass |
| Stroke light | tritanopia | `#0066a7` / `#0b4c39` | 19.37 | Pass |
| Stroke light | achromatopsia | `#0b4c39` / `#6e1957` | 2.65 | Fail |
| Fill light | deuteranopia | `#06593f` / `#6c345b` | 15.50 | Pass |
| Fill light | protanopia | `#b08652` / `#5a6725` | 16.57 | Pass |
| Fill light | tritanopia | `#2278ae` / `#06593f` | 19.71 | Pass |
| Fill light | achromatopsia | `#06593f` / `#6c345b` | 2.58 | Fail |
| Stroke dark | deuteranopia | `#1f9a7c` / `#af639d` | 18.79 | Pass |
| Stroke dark | protanopia | `#75c2f2` / `#f8d6fa` | 16.04 | Pass |
| Stroke dark | tritanopia | `#fecf7e` / `#f8d6fa` | 16.46 | Pass |
| Stroke dark | achromatopsia | `#fecf7e` / `#f8d6fa` | 3.90 | Fail |
| Fill dark | deuteranopia | `#449171` / `#a16691` | 18.77 | Pass |
| Fill dark | protanopia | `#67b6e7` / `#eacff5` | 16.45 | Pass |
| Fill dark | tritanopia | `#67b6e7` / `#449171` | 21.26 | Pass |
| Fill dark | achromatopsia | `#fcc48e` / `#eacff5` | 3.22 | Fail |
| Extended light | deuteranopia | `#6e9b82` / `#d71e5f` | 15.18 | Pass |
| Extended light | protanopia | `#6e9b82` / `#d71e5f` | 28.27 | Pass |
| Extended light | tritanopia | `#6e9b82` / `#8769e6` | 22.03 | Pass |
| Extended light | achromatopsia | `#6e9b82` / `#cd8219` | 0.77 | Fail |
| Extended dark | deuteranopia | `#9bd2b4` / `#c896af` | 15.09 | Pass |
| Extended dark | protanopia | `#644bb9` / `#af7dff` | 21.61 | Pass |
| Extended dark | tritanopia | `#af7dff` / `#c896af` | 24.53 | Pass |
| Extended dark | achromatopsia | `#cd7d0f` / `#af7dff` | 2.67 | Fail |

Grayscale print still needs a second cue: labels, patterns or dash styles.
`scripts/verification/live/check-publication.mjs` checks the six-slot arrays,
the overflow and accent-neutral ranges, contrast and assignment order against
the built packages, and `packages/core/src/colors/__tests__/palette-a11y.test.ts`
guards the palette's measured distances. See the
[color accessibility API](reference/colors.md) for simulation details and
threshold tuning.

### Sequential blue

The default sequential ramp, `blue`, runs `#e2eff5`, `#b7d8ea`, `#84bbd9`,
`#509bc5`, `#2176a9`, `#08456e` in light mode and `#d4e9f5`, `#afd6ee`,
`#84bbdb`, `#5095be`, `#367da9`, `#1d6591` in dark mode. The other named ramps
are unchanged and use the same stops in both modes unless a theme supplies
pairs.

### Neutral ramp

Every secondary gray (`--oc-gray-100` through `-800`, `--oc-text-secondary`,
`--oc-text-faint`, `--oc-border`) is computed by mixing the theme's `text`
color toward its `background` in sRGB, not read from a fixed zinc ladder. The
mix weight (share of text in the result) per step: 100 → 0.06, 200 → 0.12,
300 → 0.22, 400 → 0.40, 600 → 0.55, 800 → 0.75. `secondary` equals `800`,
`faint` equals `300`, `border` equals `100`.

The ramp also carries `surface`: the opaque color the theme actually paints
on. It is the theme background when that background has a color of its own,
and the mode's `--oc-bg` token (`#ffffff` light, `#09090b` dark) when the
background is transparent. Everything that has to knock a hole in the canvas
reads it, so there is exactly one answer: knockout rings and stacked-segment
seams (`resolveKnockoutColor`), table cell fills (`resolveTableSurface`),
graph node rings (`resolveGraphSurface`), annotation marker/plate fills, and
tilemap label contrast. Authored backgrounds also feed the `--oc-bg` token
stamped by the shared renderer helper (`resolvedSurface`).

Source: `packages/core/src/colors/neutral.ts`: `deriveNeutralRamp(text, bg,
isDark)`. Computed once in `resolveTheme`/`adaptTheme` and carried on
`ResolvedTheme.colors.neutral`. Live mounts write the resolved ramp as
private `--_oc-*` properties, so the public tokens stay available as host
inputs. The
direction is one-way (theme → CSS): engine code reads `theme.colors.neutral.*`
directly and never calls `cssTokenDefault`. When the background is
transparent (the default theme's is) the ramp falls back to the static CSS
token defaults, which is why the default theme and the generated
`tokens.css` never disagree. This fallback is the common path, not an edge
case.

### Semantic colors

| Token | Light | Dark |
|---|---|---|
| `colors.positive` | `#15803d` | `#4ade80` |
| `colors.negative` | `#dc2626` | `#f87171` |
| `colors.gridline` | `rgba(0,0,0,0.05)` | `rgba(255,255,255,0.06)` |
| `colors.hairline` | `rgba(0,0,0,0.14)` | `rgba(255,255,255,0.14)` |
| `colors.axis` | `#71717a` | `#a1a1aa` |
| `colors.annotationLabel` | `#27272a` | `#d1d5db` |
| `colors.annotationMuted` | `#52525b` | `#9ca3af` |
| `colors.annotationLeader` | `#85858a` | `#9aa0a6` |
| `colors.annotationRule` | `#6b6b70` | `#9ca3af` |
| `colors.annotationRangeFill` | `#09090b` | `#fafafa` |
| `colors.annotationMarkerFill` / `annotationPlate` | Resolved neutral surface | Resolved neutral surface |

`axis` is the tick-label ink and must clear WCAG AA (4.5:1) on its
background; the axis domain line is drawn in `hairline`: zinc-500 hits roughly 5.7:1 on white,
zinc-400 roughly 6:1 on `#09090b`. `--oc-positive`/`--oc-negative` are kept
equal to these theme values by the token-theme-parity test, and each has a
10%-color-mix `-tint` variant (`--oc-positive-tint` / `--oc-negative-tint`)
used for delta chip backgrounds.

Source: `packages/core/src/theme/defaults.ts` (`DEFAULT_THEME`),
`packages/core/src/theme/dark-mode.ts` (`adaptTheme`).

## Typography

One weight ladder everywhere: 400 regular (body), 500 medium (eyebrow,
labels, UI chrome, values), 600 semibold (series names, tooltip title,
ranking values), 700 bold (the title, `**bold**` spans or explicit author
emphasis). Annotation
primary text stays regular when a subtitle is present. Tabular numerals apply
to every number, including static SVG chrome.

| Element | Size | Weight | Color |
|---|---|---|---|
| Title | 26px | 700, -0.022em tracking | `#09090b` |
| Subtitle | 15px (14px in Sankey) | 400 | `#71717a` (muted) |
| Eyebrow | 11px | 500 | `#0e7490` light, `#06b6d4` dark |
| Source / byline / footer | 12px | 400 | `#71717a` |
| Body | 13px | 400 | — |
| Axis tick | 13px (12px where a category axis needs it) | 400 | — |
| Small | 12px | 400 | — |
| Ranking value | 14px | 600 | — |
| Column value | 13px, or 10px where labels don't fit | 600 | — |
| Metric label | 11px | 500 | muted |
| Metric value | 22px | 600 | — |

Source: `packages/core/src/theme/defaults.ts` (`fonts.sizes`, `fonts.weights`,
`chrome.*`). Body text uses Inter Variable with the standard system-font
fallback stack. The title puts `"Schibsted Grotesk Variable", "Schibsted
Grotesk"` in front of that stack while no theme or stylesheet sets a family;
any family a publisher sets replaces both unless `chrome.title.fontFamily` is
also set. Nothing is bundled or downloaded: the page loads the faces, or the
text falls back down the stack. The faces are measured as loaded, and a late
font triggers a new layout. Monospace is JetBrains Mono, used by the
`terminal` preset and any mono-family theme.

### Annotations

Callouts use 13px regular text with 1.3 line spacing, a 12px subtitle and weight 700 for `**bold**` spans. The default line width is 14 em (182px), reduced to fit the padded plot down to 4 em. A leader starts 6px from the aligned edge or the first or last line of text. It curves when it departs more than 10 degrees from both axes.

A single line or area within 6px of the point supplies the color of a 4px-radius dot with a 2px surface outline. Ambiguous matches keep an open ring. A scatter ring clears the largest matching point by 3.5px and leaves its center visible.

Reference labels use the small type size (12px) at weight 400. Quantitative scales use 1.4px round dots. Other scales use a solid 1px stroke. Horizontal labels sit at a clear end. Vertical lines extend up beside their labels in rows below the top legend.

Range labels use the small size at weight 500. They start 6px inside the band's left edge and share the rows above the plot when the band is too narrow. The default tint is 6.5% in light mode and 10% in dark mode. A hatch uses 45-degree strokes spaced 6px apart. SVG paints both treatments under the grid unless the range sets `zIndex`. Canvas charts keep the shading above the marks.

Compact charts normally keep one eligible callout inline. Each numbered note retains the point marker and uses a 16px disc in the label color beside it. The list repeats the disc with at least 18px per line. In a fixed `subtract` layout only the list disc shrinks when needed to leave a 2px gap.

## Spacing, lines, and radius

| Token | Default |
|---|---|
| `spacing.padding` | 20px |
| `spacing.chromeGap` | 6px |
| `spacing.chromeToChart` | 16px |
| `spacing.chartToFooter` | 12px |
| `spacing.axisMargin` | 6px |

Hairline vs. gridline is a deliberate two-tier system: the hairline (14%
alpha ink) is structural (axis lines, separators, container borders) and
is heavier than the gridline (8% alpha), which is decoration. A gridline
lighter than the line it's drawn relative to reads as texture, not as a
second line competing with the axis.

Radius ladder:

| Token | Default | Used for |
|---|---|---|
| `--oc-radius-sm` | 2px | mark corners (bar/column value-end, calendar and waffle cells), legend swatches, focus rings |
| `--oc-radius-md` | 6px | inputs, buttons, delta chips |
| `--oc-radius-lg` | `var(--oc-border-radius)` (8px) | tooltip, listbox, panels, graph legend/search |
| `--oc-radius-full` | 999px | pill-shaped chips |

`borderRadius` (the `ThemeConfig` field, default 8px) governs containers and
tooltips only; mark geometry always uses the fixed `--oc-radius-sm` (2px)
regardless of what a theme sets, so `essay` (radius 0) and `wire` (radius 2)
still draw a 2px bar-end radius even though their container corners are
square or nearly square.

## Per-mark defaults

**Bars and columns.** `BAR_CORNER_RADIUS` is 2px, applied only to the value
end (`valueEndCorners(orient, negative)` in `packages/engine/src/charts/utils.ts`).
The baseline end stays square so bars sit flush on the zero line, and a
negative value rounds the opposite pair of corners. A ranking whose values
move to the right-aligned column draws square ends instead, unless
`mark.cornerRadius` is set. Stacked segments stay
square (unrounded) and draw a 1px seam stroke in the resolved background
color so adjacent fills meet WCAG 1.4.11 by separator rather than by hue
contrast alone. Band padding (`DEFAULT_BAND_PADDING`, `packages/engine/src/layout/scales.ts`)
is 0.25, which as a d3 `paddingInner` fraction of the step yields roughly a
one-third gap-to-bar-width ratio.

**Lines.** Stroke width (`LINE_STROKE_WIDTH`) is 2px. Endpoint dot radius is
4px. `stroke-linejoin: round` / `stroke-linecap: round` are set on the path.
A light-mode line stroke below 3:1 against the surface is darkened through
`adaptForLightLineStroke` (see Color above); the default palette needs none.

**Areas.** Solo-series gradient stops fade 20% → 0% opacity top to bottom.
For overlapping areas without `y2`, two series use flat 0.12 fills and three
or more draw lines only. With highlights, muted series have no fill; one
highlight keeps the solo gradient and two or more use flat 0.12 fills. Authors
can override the fill with `markDef.fill` or `markDef.fillOpacity`. Interval
bands with `y2` keep their gradients. Stacked areas render flat at 92%
fill opacity with no gradient, because a vertical gradient inside a stacked band
reads as a value change within the band, so every editorial reference
stacks flat. (Stacked areas do not get the 1px background seam bars use:
`AreaMark` has only one stroke slot, already spoken for by the top edge.)
Sparkline area fill uses the same 20%→0% gradient. Top-edge stroke width
matches `LINE_STROKE_WIDTH`.

**Scatter.** Point stroke width is 1.5px (a knockout stroke that separates
touching dots). Fill opacity is 0.85 for layers under 200 points, 0.6 above
that count (dense layers need the extra transparency to keep overplotting
readable). Trendline color is `colors.axis` (not `colors.text`), dashed
`4 4`.

**Pie / donut.** Slice stroke is background-aware (falls back to `#ffffff`
when the background isn't opaque) at 1.5px. Labels read `"<name> <percent>"`
by default, or the `labels.format` value when set. An opt-in donut center
stat (`markDef.centerLabel: string | { text; subtitle? }`, arc marks only)
renders two stacked decorative text marks on the hole's midpoint: the value
at `metricValue`/600, an optional caption under it at `small`/400. The
number is already represented by the slices, so these marks are decorative
and excluded from the a11y label.

**Calendar.** Cell corner radius 2px, `shape-rendering: crispEdges`. A
recorded zero takes the lightest step of the (default five-class, quantize)
color ramp; a genuinely missing day keeps `annotationFill`, so zero and
missing are visually distinct, the way GitHub's contribution graph
distinguishes them. Gap ladder floors at 2px (not 1px, which antialiases
into the cells). Legend has a compact `Less ▢▢▢▢▢ More` variant, placed
bottom-right.

**Waffle.** Cell corner radius 2px, `crispEdges`. Opt-in `mark.other:
number | { threshold; label? }` merges sub-threshold categories into one
trailing bucket. It is off by default; every category renders individually
unless you opt in.

**Dumbbell / range.** Dot radius (`DOT_RADIUS`) 5.5px, knockout-stroked in
the background. Default (undirected) coloring: a neutral start dot
(`theme.colors.neutral[400]`) and an accent end dot, connector drawn in
`neutral[400]` at 0.6 opacity. Direction reads from which end carries the
accent, without assigning a valence. `markDef.colorByDirection` (opt-in)
colors the connector and end dot by sign instead; it stays opt-in because
red/green is the worst CVD pair and many ranges carry no positive/negative
meaning at all. There's no auto-sort by gap: data order is authorial
intent everywhere in the library; sort explicitly if you want a gap ranking.

**Parliament.** Seat knockout stroke 0.75px in the background. Majority
line label uses `colors.axis`.

**Overlaid bars.** `stack: 'overlay'` bars fill at 0.75, higher than a
histogram's 0.55, because the shorter bar must still match its legend color
over a longer one. The longest bar in a band paints first.

**Histogram and density.** Overlapping distributions are the default, not
grouped or stacked ones: a binned axis exists to compare shapes, and dodging
separates the very thing you're reading. Overlap costs opacity (histogram
bars drop to 0.55 fill, density curves to 0.4), which is enough for two
groups and muddy past three. Density curves also drop the auto gradient for a
flat fill; two stacked gradients read as mud rather than as two curves.

Sources: `packages/engine/src/charts/{utils,line/compute,line/area,scatter/compute,
scatter/trendline,pie/compute,pie/labels,pie/index,calendar/compute,
waffle/compute,range/compute,parliament/compute,binned-bar/compute}.ts`.

## Hover, legend, tooltip, keyboard

One hover language, applied everywhere as a CSS class (never inline style,
so it beats the renderer's `opacity` attributes and loses to the transition
driver's per-frame inline `style.opacity`, the precedence a mid-transition
hover needs). Two registers, picked from the layout's distinct `seriesKey`
count (`createHoverEmphasis`, `packages/vanilla/src/interactions/hover-emphasis.ts`):

- Multi-series charts: hovering a mark or a legend entry raises that series
  (`oc-mark--hover` / `oc-legend-entry--hover`) and drops the rest to
  `--oc-hover-dim` (0.3) over `--oc-hover-duration` (140ms)
  (`oc-mark--dim` / `oc-legend-entry--dim`).
- Single-series charts: dim-the-rest on a twelve-column chart is a wave of
  fades on every pointer move, so the hovered mark gets an outline
  (`oc-mark--hover`, full ink plus a 1px stroke) instead, and nothing else
  dims.
- Legend hover always uses the full dim-the-rest register regardless of
  series count: picking a name off the legend is a deliberate gesture, not
  the incidental sweep mark hover is. Hidden legend entries (carrying
  `opacity="0.3"` as an attribute) are skipped by both the hover and dim
  classes so a toggled-off series stays visibly off rather than brightening.

Maps override the dim amount locally (`--oc-map-hover-dim`, 0.75): dimming
3000 county paths at 0.3 reads as a blackout, so map feature hover uses
outline-and-raise only (no sibling dim), and dim-the-rest applies only on
legend-bin hover.

**Crosshair** (`packages/vanilla/src/interactions/crosshair.ts`, line/area
charts). The nearest series at a snapped x position is raised only when the
pointer is within 18px (`EMPHASIS_PROXIMITY_PX`) of that series' point.
Beyond it the crosshair and tooltip still track, but nothing dims, so
crossing the chart doesn't re-dim it on every pass. Snap dot radius is
4.5px. Stacked bar and (non-normalized) stacked area tooltips get a `Total`
row equal to the formatted stack sum. An overlaid band lists every series in
legend order with the hovered bar's row emphasized.

**Legend** (`packages/vanilla/src/renderers/legend.ts`,
`interactions/legend-interaction.ts`). Entries are `role="button"` with
`aria-pressed` mirroring visibility, inside a `role="group"` parent. Each
entry carries a transparent hit rectangle at least 24px tall
(`LEGEND_HIT_HEIGHT`, WCAG 2.2 SC 2.5.8) as the click/hover/focus target.
Click or Enter/Space toggles series visibility; hover and keyboard focus
hover-link the series in the chart.

**Tooltip** (`packages/core/src/styles/tooltip.css`,
`packages/engine/src/tooltips/compute.ts`). Radius `--oc-radius-lg` (8px),
minimum width 140px. Header padding `8px 10px 6px`, body rows `6px 10px 8px`
(`2px 0` per row). Title weight 600, value weight 400/500 (500 for the
nearest/emphasized row). A `role: 'total'` row gets a top hairline border and
600-weight value. The channel consumed by the tooltip title (temporal/nominal
x for lines and columns, nominal y for bars, color when it is the title) is
skipped from the field list so it isn't repeated as a row; explicit
`encoding.tooltip` channels always render verbatim regardless.

**Keyboard.** Gated on `tooltipDescriptors.size === 0 && crosshairController`
(`packages/vanilla/src/interactions/keyboard-nav.ts`), not on the absence of
`[data-mark-id]`, since line/area groups do carry mark ids. Bar/column/pie/
scatter charts (which have per-mark tooltip descriptors) tab between mark
elements. Line/area charts (whose values live on the snap overlay, not
per-mark descriptors) drive the crosshair instead: ←/→ step snapped x
positions, ↑/↓ cycle the raised series at the current x, Enter/Space
re-shows the current slice, Escape hides everything and clears emphasis.
Legend focus rings draw as a stroke on the 24px hit rect
(`:focus-visible { outline: 2px solid var(--oc-focus) }`).

## Chrome economy

Small containers drop chrome automatically
(`resolveChromeEconomy(width, height)`, `packages/core/src/responsive/breakpoints.ts`):
height under 150px (`HEIGHT_NO_GRID_MAX`) drops gridlines; height under the
existing cramped threshold (200px, `HEIGHT_CRAMPED_MAX`) drops axes entirely;
width at the compact breakpoint caps x-axis tick labels at 3
(`COMPACT_MAX_X_TICKS`). Every drop is a default: an explicit `axis` config
or `axis.grid` on the encoding channel always wins, at any size.

Chrome mode itself (title/subtitle/source visibility, distinct from the
gridline/axis drops above) uses a finer split under 200px: below 100px
(`HEIGHT_MINIMAL_MAX`, `HeightClass: 'minimal'`) chrome is `hidden`; from
100-199px (`HeightClass: 'cramped'`) chrome is `compact` and still renders a
title, just at a smaller size than a full-size compact title so it clears the
min-chart-height guardrail. See `docs/dashboards.md` for the full ladder and
the watermark interaction.

## Motion

Entrance animation is on by default (`animation: false` opts out); the defaults are 800ms
duration, a per-mark gap of `min(80ms, 450ms / (n − 1))` so the whole sweep
stays inside 450ms (`MAX_TOTAL_STAGGER_MS`), annotations starting once the
last mark is 90% of the way plus a 150ms delay, and no overshoot on anything
that encodes a value. Entrances start when a quarter of the chart is in view
(`animation.enter.trigger`, default `'visible'`). Easing defaults to `smooth`, an alias of `glide`
(`cubic-bezier(0.2, 0, 0, 1)`: a gentle start and a long deceleration, about
16% of the way at 10% of the duration and 97% at about 73%). `snappy` settles sooner and
`gentle` is the previous slower ease-out. A `punch` curve that overshoots
to about 1.06 exists in the registry for accent roles only. Update transitions default to 500ms, exit
to 120ms on `gentle` (survivors wait for removed marks to clear).

Secondary elements wait for their mark. Value labels fade in place over 260ms
once their bar reaches 97%. Line points pop in (scale 0.4 to 1 on `punch`, a
dot's size encodes nothing) once their line reaches 97%, cascading left to
right over 240ms. Heatmap, waffle and calendar cells pop in over 400ms on
scattered start times spread across 600ms. Pie and donut slices fade and grow
from the centre over 450ms.

| Phase | Duration | Stagger / delay |
|---|---|---|
| Enter | 800ms | min(80ms, 450ms / (n − 1)) per mark |
| Update | 500ms | — |
| Exit | 120ms | survivors hold until exits finish |
| Annotation delay | — | 150ms after the last mark reaches 90% |

Source: `packages/engine/src/compiler/animation.ts` (`ENTER_DEFAULTS`,
`UPDATE_DEFAULTS`, `EXIT_DEFAULTS`, `MAX_TOTAL_STAGGER_MS`,
`DEFAULT_ANNOTATION_DELAY`), mirrored in `packages/core/src/styles/token-catalog.ts`
(`--oc-animation-duration`, `--oc-animation-stagger`, `--oc-annotation-delay`)
and in `packages/vanilla/src/scatter-canvas/entrance.ts` for the canvas point
layer (which cannot import the engine at runtime, so its `MAX_TOTAL_STAGGER_MS`
is a mirrored literal, not an import). `prefers-reduced-motion` already
suppresses all of this.

## Presets

Four named presets, exported from `@opendata-ai/openchart-core`, alongside the default configuration:

| Preset | Palette | Background | Title | Radius | Notable |
|---|---|---|---|---|---|
| Default (omit theme) | default six-hue | transparent | 26/600 | 8px | Empty `ThemeConfig`; follows the host surface |
| `essay` | default | warm paper `#faf8f5` / `#1a1816` | 28/600 | 0px | Serif feel via larger sizes, generous spacing |
| `wire` | default | `#ffffff` / `#0a0a0a` | 16/600 | 2px | Dense, tight chrome, dashboard feel |
| `broadsheet` | `#1d5f8a #e3120b #7fb0d3 #e0a63b #3a8a6e #8c8680` (dark: the same hues lifted) | warm paper `#fffdf9` / ink-blue night `#12181f` | 24/700 | 0px | Red masthead `rule` (40×3px) and eyebrow; hairline 0.28 alpha |
| `terminal` | dark-mode categorical variants | `#0b0f14` (both modes) | 15/600 | 4px | `seriesStrategy: 'accent-neutral'`, JetBrains Mono available, dense spacing |

`editorial` has been removed; omit `theme` or use `{}` for the default.
`clarity` is deprecated and retains only its background, axis, and eyebrow
colors. `legacyEditorial` retains the v8 typography for migrations. `broadsheet`'s slot-2 red (`#e3120b`, OKLCH chroma 0.232) is a
deliberate deviation from the palette's usual chroma ceiling: it's the one
loud hue in an otherwise quiet ramp (the other five broadsheet slots run
0.011–0.137 chroma), kept because it still clears both CVD checks at a
48.7-unit distance against a 30-unit threshold. `terminal` sets no explicit
dark colors of its own beyond its single background/text pair. It resolves
`isDark: true` even when applied in light mode, because its background is
already dark.

`ThemeConfig.rule` (the short colored bar above the chrome block, the
Economist/FT masthead device) is `null` on every preset except
`broadsheet`. See `docs/theming-tokens.md` for the full field shape and how
it composes with dark mode.

Source: `packages/core/src/theme/presets.ts`. Six full gallery house styles
(`Default`, `Ink`, `Midnight`, `Terminal`, `Field`, `Signal`) built on top of
these presets live in `examples/.ladle/themes.ts` and are a separate,
example-only concept from the five presets above; see the `features--theming`
gallery page.

## Dark mode

`adaptTheme` (`packages/core/src/theme/dark-mode.ts`) swaps in dark
defaults only for colors a spec left at their light default. An explicit
override survives dark-mode adaptation untouched. The categorical and fill
palettes swap to their purpose-built dark variants (see the Color section
above) rather than running the light hexes through contrast-equivalence,
which would mute the hues and shrink their lightness differences. Gridline goes to `rgba(255,255,255,0.06)`,
hairline to `rgba(255,255,255,0.14)`, axis/tick ink to `#a1a1aa` (roughly
6:1 against `#09090b`), positive/negative to `#4ade80`/`#f87171`. The
neutral ramp is re-derived from the dark text/background pair, not
inverted from the light ramp. A non-opaque (e.g. `transparent`) background
keeps its token but still adopts dark text/axis/gridline colors, since the
container hosting it is dark even when the chart canvas itself has no fill
of its own.

## What changed in 8.4.0

Every default below moved in the design refresh release. None is an API
break; each is a value a spec can still override.

| Area | 8.3 | 8.4 |
|---|---|---|
| Categorical palette | 9 saturated hues, same hexes in dark mode | 6 ordered OKLCH hues with separate fill and dark variants; series 7+ draw from the extended ramp with a warning |
| Font weights | 450 / 550 / 590 / 700 | 400 / 500 / 600 / 700 |
| `borderRadius` | 2 (marks and containers) | 8 for containers and tooltips; marks use a fixed 2px on the value end only |
| Gridline alpha | 0.10 light / 0.05 dark | 0.08 / 0.06; `--oc-axis` is now a 0.14 hairline |
| Bar band padding | 0.35 | 0.25 |
| Area fill | 0.35 to 0 gradient | 0.20 to 0 solo gradient; two overlapping series at 0.12, three or more lines only; stacked areas flat |
| Line stroke | 1.5px, 3.5px endpoint dot | 2px, 4px dot, round joins |
| Scatter | 0.7 opacity, 1px stroke | 0.85 under 200 points (0.6 above), 1.5px knockout stroke |
| Pie labels | name only, 10px | name and percent, 11px, theme font |
| Table density | 40px rows, `compact` below 700px | 48px rows; `density`, cards mode below 400px, auto-condense only under column pressure; `compact` deprecated |
| Map classing | quantile, projection from spec | quantize with nice breaks; projection inferred from the topology; legend title and No data swatch |
| Tilemap | 6px radius, 1px strokes | 2px radius, no strokes, label ink from the blended fill |
| Dumbbell | both dots in the series color | neutral start dot, accent end dot; direction color stays opt-in |
| Graph / sankey | darkened node stroke, 0.15 dim, 0.75 dark link opacity | knockout rings, 0.3 dim, blended edges, 0.6 dark link opacity, path hover |
| Motion | 500ms, 80ms stagger capped at 2s, 200ms annotation delay | 450ms, 30ms stagger capped at 300ms, 150ms |
| Hover | none on charts | dim-the-rest at 0.3 over 140ms, legend buttons, tooltip totals, keyboard stepping |
