---
title: "Theme"
description: "ThemeConfig fields for colors, fonts, spacing and chrome, and the DarkMode setting."
section: spec
order: 10
---

# Theme

`theme` overrides the default colors, fonts, spacing and chrome styles. The same `ThemeConfig` shape is accepted by the spec, the framework theme providers and the mount options, which merge in that order over the publisher's CSS inputs. `DarkMode` chooses between the light and dark palettes.

See it: [Theming and tokens](https://openchart.steamfield.io/docs/style/theming/), [Presets](https://openchart.steamfield.io/docs/style/presets/) and [Dark mode](https://openchart.steamfield.io/docs/style/dark-mode/).

## ThemeConfig

Public authored theme overrides live in `core/src/types/spec.ts`. Every field is optional. Use `ThemeConfig` for input and `ResolvedTheme` for compiled output; the former public `Theme` alias is removed.

`mergeThemeConfig()` deep-merges authored layers before `resolveTheme()` supplies defaults. From lowest to highest priority the sources are the built-in defaults, the publisher's `--oc-*` CSS properties (or `hostTheme` on a server), the spec's `theme`, the nearest theme provider, and the component prop or mount/compile option. A nested provider replaces the outer one instead of merging with it. In a `LayerSpec`, chrome, axes and legend use the layer theme (falling back to the first leaf's); each leaf's marks use its theme merged over the layer theme. Nested objects merge, arrays and `{ light, dark }` TokenValues replace atomically, and null replaces. `colors: string[]` is shorthand for `colors.categorical`.

```ts
import { broadsheet, mergeThemeConfig } from '@opendata-ai/openchart-core';
import type { ThemeConfig } from '@opendata-ai/openchart-core';

const theme: ThemeConfig = mergeThemeConfig(broadsheet, {
  fonts: { sizes: { small: 12, axisTick: 12 } },
  chrome: { title: { fontSize: 28 } },
  rule: { width: 80 },
});
```

Authored `chrome.<element>.fontSize` takes precedence over propagation from `fonts.sizes`, including across theme layers, and either authored size beats the matching CSS input such as `--oc-title-size`. An authored `colors.categorical` without `categoricalFill` supplies the fills too, replacing the `--oc-series-N-fill` inputs. Theme chrome values are objects such as `{ color: '#333' }`; string color shorthand is removed. Spec chrome text shorthand (`chrome: { title: 'A title' }`) remains valid.

A malformed theme in the spec fails validation at its path, such as `/theme/colors/categorical` for an empty palette or `/theme/chrome/subtitel` for a misspelled key, and the chart doesn't compile. The same mistake in a provider, component prop or mount option is skipped: the field falls back to the next lower source, and the compiler reports `theme.invalid-override` at a path such as `/options/theme/colors/categorical` through `onDiagnostic`. Without that callback, `onWarn` receives `Ignored theme override at <path>: <message>`.

### Color overrides

Single colors accept `TokenValue` (`string | { light: string; dark: string }`). Palette arrays contain color strings. These are light-mode defaults unless a pair is shown:

| Field | Default | Description |
|---|---|---|
| `colors.categorical` | Six colors led by `#0066a7` blue and `#9b6d1d` ochre (dark `#75c2f2`, `#fecf7e`) | Nominal-series stroke palette. [Migrating to v10](../migrating-v10.md#series-colors) lists every slot. |
| `colors.categoricalFill` | Default fill palette; inherits an authored categorical palette when omitted | Quieter fill colors for area-filling marks |
| `colors.sequential` / `diverging` | Named palette maps | Numeric color scales. Each stop is a color string or a `{ light, dark }` pair; dark mode uses the `dark` stop. |
| `colors.defaultSequential` | First merged sequential ramp (`blue`) | Default sequential ramp for numeric chart colors and legends, geo map choropleths and legends, tile map colors and legends, graph node/edge colors and table heatmaps. Omitted, unknown or empty names use the first merged sequential ramp. Non-string names are invalid in specs; option themes fall back. Explicit ranges, schemes, tile map palettes and table palettes take precedence. |
| `colors.background` | `transparent` | Visualization background; opaque surfaces derive from the neutral surface |
| `colors.text` | `#09090b` | Main text ink |
| `colors.gridline` | `rgba(0,0,0,0.05)` | Grid lines |
| `colors.hairline` | `rgba(0,0,0,0.14)` | Axis domain lines and structural separators |
| `colors.axis` | `#71717a` | Tick label text |
| `colors.annotationLabel` | `#27272a` / `#d1d5db` | Callout text and numbered discs |
| `colors.annotationMuted` | `#52525b` / `#9ca3af` | Subtitles and automatic line and range labels |
| `colors.annotationLeader` | `#85858a` / `#9aa0a6` | Leaders without arrowheads and open rings |
| `colors.annotationRule` | `#6b6b70` / `#9ca3af` | Reference line stroke |
| `colors.annotationRangeFill` | `#09090b` / `#fafafa` | Range tint or hatch color before opacity |
| `colors.annotationMarkerFill` / `annotationPlate` | Resolved neutral surface | Open ring interior or series dot outline, and label background |

Generic `annotationFill` and `annotationText` retain their other uses. See [Theming tokens](../theming-tokens.md) for the complete token and dark-mode mapping.

Choose a ramp added by your theme without replacing a built-in palette:

```ts
const theme: ThemeConfig = {
  colors: {
    defaultSequential: 'ocean',
    sequential: {
      ocean: [
        { light: '#eeffff', dark: '#112233' },
        { light: '#003344', dark: '#88ccdd' },
      ],
    },
  },
};
```

`resolveTheme()` resolves `colors.defaultSequential` to a key of the merged ramp record. Dark mode keeps that key and selects the ramp's dark stops. Themes that omit it keep the existing first-ramp behavior. Quantitative tile maps use the ramp's high endpoint in light mode or low endpoint in dark mode for their opacity scale; an explicit `palette` wins.

### Fonts, chrome, and spacing

| Field | Default | Description |
|---|---|---|
| `fonts.family` | Inter Variable, Inter, system sans-serif | Primary font family. Setting it also replaces the default headline face. |
| `fonts.mono` | JetBrains Mono, Fira Code, Cascadia Code, monospace | Tabular/monospace family |
| `fonts.sizes.title` / `subtitle` | 26 / 15 | General title sizes. Sankey uses a 14px subtitle unless one is set. |
| `fonts.sizes.body` / `small` / `axisTick` | 13 / 12 / 13 | Body, small, and tick sizes. A category axis falls back to 12px ticks when 13px would skip or cut a label and the size comes from the default. |
| `fonts.sizes.metricLabel` / `metricValue` | 11 / 22 | Metric row sizes |
| `fonts.weights.normal` / `medium` / `semibold` / `bold` | 400 / 500 / 600 / 700 | Weight ladder |
| `chrome.eyebrow` | 11px, 500, `#0e7490` (dark `#06b6d4`), 1.4 line-height | Eyebrow style |
| `chrome.title` | 26px, 700, `#09090b`, 1.15 line-height, `-0.022em` tracking | Title style |
| `chrome.subtitle` | 15px, 400, `#71717a`, 1.45 line-height | Subtitle style |
| `chrome.source` / `byline` / `footer` | 12px, 400, `#71717a`, 1.4 line-height | Attribution styles |
| `chrome.<element>.fontFamily` | Theme `fonts.family`; the title adds `"Schibsted Grotesk Variable", "Schibsted Grotesk"` in front while no family is set | Font family for one chrome element. Mounts re-lay out once the family finishes loading. OpenChart never downloads a face; load it on the page. |
| `chrome.<element>.align` | `'left'` | `'left'`, `'center'` or `'right'` for one chrome element |
| `chrome.<element>.prefix` | none | Text shown before the element's text (for example `'Source: '`) without changing the authored text; works on every chrome element |
| `spacing.padding` / `chromeGap` | 20 / 6 | Container padding / gap between chrome elements |
| `spacing.chromeToChart` / `chartToFooter` | 16 / 12 | Gaps above and below the chart |
| `spacing.axisMargin` | 6 | Axis margin |
| `borderRadius` | 8 | Containers and tooltips |

### Locale

`locale` sets the number and date format for everything the theme styles: axes, labels, tooltips, tables, legends, readers, maps, playback, races, sankeys and graphs. `spec.locale` overrides it for one spec. Supported tags are `en-US` (default), `en-GB`, `de-DE`, `fr-FR`, `es-ES`, `pt-BR`, `pt-PT`, `it-IT` and `nl-NL`; matching ignores case and accepts bare `de`, `en`, `fr`, `es`, `it`, `nl` and `pt` (`pt-BR`). A locale swaps decimal and group separators, the minus sign, percent spacing and month and day names; it never changes which format a field gets. An unsupported or empty locale falls back to en-US with a warning. Formatting never reads the host's ICU data, so output is the same in every runtime. Generated alt text stays English.

```ts
createChart(el, spec, { theme: { locale: 'de-DE' } }); // 1234.5 reads 1.234,50
```

### Logo

`theme.logo` paints an image in a corner of the chrome, including static output and export. `theme.logo: null` clears an inherited logo. Set `chrome.logo: false` to hide the logo for one spec and release its reserved space. An omitted flag or `chrome.logo: true` shows it when the size rules allow.

Logos require full chrome and a total visualization width of at least 120 px. Charts, including fixed-size charts, use compact chrome at heights from 100 through 350 px and hidden chrome below 100 px. They also reduce chrome when full chrome would squeeze the plot. Compact and hidden chrome omit the logo, so a 400 × 300 chart has none. `display: 'sparkline'` hides chrome by default; explicit spec chrome can keep it. Fixed spec dimensions override the container size before these rules apply.

Geo maps reduce chrome from full to compact to hidden when it would leave the map area below `MIN_GEO_MAP_HEIGHT` (40 px), unless chrome grows outside the height budget. Other spec kinds keep full chrome regardless of height.

| Field | Default | Description |
| --- | --- | --- |
| `logo.src` | required | A `data:image/png;base64,` or `data:image/svg+xml` URL. In a spec's `theme`, any other value is a validation error and compiling throws; in a mount-option `theme`, the logo is dropped. |
| `logo.height` | required | Display height in pixels |
| `logo.width` | from the image's aspect ratio | Display width in pixels. When set, both sizes are used and the image is letterboxed inside them. |
| `logo.position` | `'bottom-right'` | `'top-left'`, `'top-right'`, `'bottom-left'` or `'bottom-right'` |
| `logo.alt` | none | Accessible description |

### The editorial rule

`rule` draws a short colored bar above top chrome. Omission inherits a preset rule, or draws none on the default theme. `rule: null` removes an inherited rule; partial objects preserve unmodified fields.

| Field | Fallback when a rule is authored without a preset | Description |
|---|---|---|
| `rule.color` | Theme text ink | TokenValue color, including light/dark pairs |
| `rule.width` | 40px | Rule length |
| `rule.thickness` | 3px | Rule height; chrome reserves thickness plus chromeGap |

No top chrome means no rule.

The named presets are `essay`, `wire`, `broadsheet`, and `terminal`. Omit `theme` or pass `{}` for the default; `editorial` is removed. `clarity` is deprecated and contains only its background, axis, and eyebrow colors. `legacyEditorial` retains v8 typography for migration.

The `wire` preset uses 12px axis ticks, meeting the `type.small-axis` diagnostic's editorial target while retaining its compact body text and spacing.

Publisher CSS properties are read from the element a chart mounts into and its ancestors, never from the library's own elements. Live mounts write resolved values only as private `--_oc-*` properties, so read them from `layout.theme`. A mount follows attribute changes on its host chain, font loads and, under `darkMode: 'auto'`, the system color scheme; call `refreshTheme()` after other stylesheet changes. An unusable CSS value falls back to the next lower source and is reported as `theme.invalid-override` at `/hostTheme/<name>`. Exports serialize the committed values, so a detached file needs no page CSS. See [Theming tokens](../theming-tokens.md#css-custom-properties).

---

## DarkMode

Controls dark mode rendering. Source: `core/src/types/spec.ts`.

```ts
type DarkMode = "auto" | "force" | "off";
```

| Value     | Behavior                                                                                 |
| --------- | ---------------------------------------------------------------------------------------- |
| `'auto'`  | Checks `window.matchMedia('(prefers-color-scheme: dark)')` and restyles as soon as the system preference changes. |
| `'force'` | Always render in dark mode.                                                              |
| `'off'`   | Always render in light mode. This is the default.                                        |

Live mounts resolve `DarkMode` to a boolean for the engine's `CompileOptions.darkMode`. When calling a family compiler directly, pass `true` for dark or `false` for light. The compiler uses `resolveThemeScope` to combine the mode defaults, publisher settings, spec theme and option theme. Explicit colors stay fixed unless you supply a light and dark pair.

You don't need to define a separate dark theme. The engine handles the color transformations automatically.
