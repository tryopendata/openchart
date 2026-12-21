---
title: "Theme roles"
description: "Publisher inputs, typed theme paths, default values, limits and CSS utilities."
section: tokens
order: 3
---

# Theme roles

<!-- GENERATED FILE — do not edit. Source: packages/core/src/styles/theme-role-catalog.ts. Regenerate: bun run generate:tokens -->

Each shared role maps a publisher CSS variable to a typed theme setting.
For server rendering, pass the concrete values for the selected mode as
`hostTheme`. The spec takes priority over these defaults. Use numbers in CSS
pixels for lengths. An input without a stylesheet default stays unset until
the publisher supplies it.

## Shared roles

| CSS name | Typed path | Kind and bounds | Stylesheet default (light / dark) | Typed default (light / dark) | Affects | Clear | Derivation | Consumers |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `--oc-font-family` | `fonts.family` | family | `"Inter Variable", Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif` | `"Inter Variable", Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif` | layout | Omit to use the next lower source. No null clear. | Mode independent. | `vanilla/src/theme-tokens.ts`<br>`vanilla/src/theme-style-block.ts`<br>`vanilla/src/measure-text.ts` |
| `--oc-font-mono` | `fonts.mono` | family | `"JetBrains Mono", "Fira Code", "Cascadia Code", monospace` | `"JetBrains Mono", "Fira Code", "Cascadia Code", monospace` | layout | Omit to use the next lower source. No null clear. | Mode independent. | `vanilla/src/theme-tokens.ts`<br>`vanilla/src/theme-style-block.ts` |
| `--oc-title-size` | `chrome.title.fontSize` | length 1–512 | `26px` | `26px` | layout | Omit to use the next lower source. No null clear. An authored fonts.sizes.title also beats a host size. | Mode independent. | `core/src/layout/chrome.ts`<br>`vanilla/src/theme-tokens.ts`<br>`vanilla/src/theme-style-block.ts` |
| `--oc-title-weight` | `chrome.title.fontWeight` | weight 1–1000 | `700` | `700` | layout | Omit to use the next lower source. No null clear. | Mode independent. | `core/src/layout/chrome.ts`<br>`vanilla/src/theme-tokens.ts`<br>`vanilla/src/theme-style-block.ts` |
| `--oc-subtitle-size` | `chrome.subtitle.fontSize` | length 1–512 | `15px` | `15px` | layout | Omit to use the next lower source. No null clear. An authored fonts.sizes.subtitle also beats a host size. | Mode independent. | `core/src/layout/chrome.ts`<br>`vanilla/src/theme-tokens.ts`<br>`vanilla/src/theme-style-block.ts` |
| `--oc-subtitle-weight` | `chrome.subtitle.fontWeight` | weight 1–1000 | `400` | `400` | layout | Omit to use the next lower source. No null clear. | Mode independent. | `core/src/layout/chrome.ts`<br>`vanilla/src/theme-tokens.ts`<br>`vanilla/src/theme-style-block.ts` |
| `--oc-eyebrow-size` | `chrome.eyebrow.fontSize` | length 1–512 | `11px` | `11px` | layout | Omit to use the next lower source. No null clear. | Mode independent. | `core/src/layout/chrome.ts`<br>`vanilla/src/theme-tokens.ts`<br>`vanilla/src/theme-style-block.ts` |
| `--oc-eyebrow-weight` | `chrome.eyebrow.fontWeight` | weight 1–1000 | `500` | `500` | layout | Omit to use the next lower source. No null clear. | Mode independent. | `core/src/layout/chrome.ts`<br>`vanilla/src/theme-tokens.ts`<br>`vanilla/src/theme-style-block.ts` |
| `--oc-source-size` | `chrome.source.fontSize` | length 1–512 | `12px` | `12px` | layout | Omit to use the next lower source. No null clear. An authored fonts.sizes.small also beats a host size. | Mode independent. | `core/src/layout/chrome.ts`<br>`vanilla/src/theme-tokens.ts`<br>`vanilla/src/theme-style-block.ts` |
| `--oc-source-weight` | `chrome.source.fontWeight` | weight 1–1000 | `400` | `400` | layout | Omit to use the next lower source. No null clear. | Mode independent. | `core/src/layout/chrome.ts`<br>`vanilla/src/theme-tokens.ts`<br>`vanilla/src/theme-style-block.ts` |
| `--oc-body-size` | `fonts.sizes.body` | length 1–512 | `13px` | `13px` | layout | Omit to use the next lower source. No null clear. | Mode independent. | `engine/src/layout/axes.ts`<br>`vanilla/src/theme-tokens.ts`<br>`vanilla/src/theme-style-block.ts` |
| `--oc-axis-tick-size` | `fonts.sizes.axisTick` | length 1–512 |  | `13px` | layout | Omit to use the next lower source. No null clear. | Mode independent. | `engine/src/layout/axes.ts`<br>`engine/src/layout/plan.ts` |
| `--oc-endpoint-label-size` | `fonts.sizes.endpointLabel` | length 1–512 | `13px` | `13px` | layout | Omit to use the next lower source. No null clear. | Mode independent. | `engine/src/endpoint-labels/compute.ts`<br>`vanilla/src/theme-tokens.ts` |
| `--oc-endpoint-value-size` | `fonts.sizes.endpointValue` | length 1–512 | `12px` | `12px` | layout | Omit to use the next lower source. No null clear. | Mode independent. | `engine/src/endpoint-labels/compute.ts`<br>`vanilla/src/theme-tokens.ts` |
| `--oc-endpoint-entry-gap` | `spacing.endpointEntryGap` | length 0–4096 | `6px` | `6px` | layout | Omit to use the next lower source. No null clear. | Mode independent. | `engine/src/endpoint-labels/compute.ts`<br>`vanilla/src/theme-tokens.ts` |
| `--oc-endpoint-value-gap` | `spacing.endpointValueGap` | length 0–4096 | `4px` | `4px` | layout | Omit to use the next lower source. No null clear. | Mode independent. | `engine/src/endpoint-labels/compute.ts`<br>`vanilla/src/theme-tokens.ts` |
| `--oc-endpoint-column-gap` | `spacing.endpointColumnGap` | length 0–4096 | `18px` | `18px` | layout | Omit to use the next lower source. No null clear. | Mode independent. | `engine/src/endpoint-labels/compute.ts`<br>`engine/src/layout/frame.ts`<br>`vanilla/src/theme-tokens.ts` |
| `--oc-border-radius` | `borderRadius` | length 0–4096 | `8px` | `8px` | paint | Omit to use the next lower source. No null clear. | Mode independent. | `vanilla/src/theme-tokens.ts`<br>`vanilla/src/theme-style-block.ts` |
| `--oc-bg` | `reference surface` | surface | `#ffffff` / `#09090b` | `#ffffff` / `#09090b` | paint | Omit to use the next lower source. No null clear. An opaque authored colors.background takes priority for contrast. | Opaque reference surface for neutral ink and knockouts. Never paints the canvas; colors.background keeps its own paint and transparency. | `engine/src/charts/utils.ts`<br>`vanilla/src/theme-tokens.ts`<br>`vanilla/src/theme-style-block.ts` |
| `--oc-text` | `colors.text` | color | `#09090b` / `#f7f8f8` | `#09090b` / `#f7f8f8` | paint | Omit to use the next lower source. No null clear. | Light default from the theme; dark mode adapts it unless a { light, dark } pair is authored. | `core/src/theme/resolution/roles.ts`<br>`vanilla/src/theme-tokens.ts`<br>`vanilla/src/theme-style-block.ts`<br>`engine/src/legend/compute.ts` |
| `--oc-text-muted` | `colors.axis` | color | `#71717a` / `#a1a1aa` | `#71717a` / `#a1a1aa` | paint | Omit to use the next lower source. No null clear. | Light default from the theme; dark mode adapts it unless a { light, dark } pair is authored. | `core/src/theme/resolution/roles.ts`<br>`vanilla/src/theme-tokens.ts`<br>`vanilla/src/theme-style-block.ts`<br>`engine/src/layout/axes.ts` |
| `--oc-gridline` | `colors.gridline` | color | `rgba(0, 0, 0, 0.05)` / `rgba(255, 255, 255, 0.06)` | `rgba(0,0,0,0.05)` / `rgba(255,255,255,0.06)` | paint | Omit to use the next lower source. No null clear. | Light default from the theme; dark mode adapts it unless a { light, dark } pair is authored. | `core/src/theme/resolution/roles.ts`<br>`vanilla/src/theme-tokens.ts`<br>`vanilla/src/theme-style-block.ts`<br>`engine/src/layout/axes.ts` |
| `--oc-axis` | `colors.hairline` | color | `rgba(0, 0, 0, 0.14)` / `rgba(255, 255, 255, 0.14)` | `rgba(0,0,0,0.14)` / `rgba(255,255,255,0.14)` | paint | Omit to use the next lower source. No null clear. | Light default from the theme; dark mode adapts it unless a { light, dark } pair is authored. | `core/src/theme/resolution/roles.ts`<br>`vanilla/src/theme-tokens.ts`<br>`vanilla/src/theme-style-block.ts` |
| `--oc-gridline-zero` | `colors.gridlineZero` | color | `rgba(0, 0, 0, 0.22)` / `rgba(255, 255, 255, 0.24)` | `rgba(0,0,0,0.22)` / `rgba(255,255,255,0.24)` | paint | Omit to use the next lower source. No null clear. | Light default from the theme; dark mode adapts it unless a { light, dark } pair is authored. | `core/src/theme/resolution/roles.ts`<br>`vanilla/src/theme-tokens.ts` |
| `--oc-positive` | `colors.positive` | color | `#15803d` / `#4ade80` | `#15803d` / `#4ade80` | paint | Omit to use the next lower source. No null clear. | Light default from the theme; dark mode adapts it unless a { light, dark } pair is authored. | `core/src/theme/resolution/roles.ts`<br>`vanilla/src/theme-tokens.ts`<br>`vanilla/src/theme-style-block.ts`<br>`engine/src/compiler/sparkline-defaults.ts` |
| `--oc-negative` | `colors.negative` | color | `#dc2626` / `#f87171` | `#dc2626` / `#f87171` | paint | Omit to use the next lower source. No null clear. | Light default from the theme; dark mode adapts it unless a { light, dark } pair is authored. | `core/src/theme/resolution/roles.ts`<br>`vanilla/src/theme-tokens.ts`<br>`vanilla/src/theme-style-block.ts`<br>`engine/src/compiler/sparkline-defaults.ts` |
| `--oc-annotation-label` | `colors.annotationLabel` | color | `#27272a` / `#d1d5db` | `#27272a` / `#d1d5db` | paint | Omit to use the next lower source. No null clear. | Light default from the theme; dark mode adapts it unless a { light, dark } pair is authored. | `core/src/theme/resolution/roles.ts`<br>`vanilla/src/theme-tokens.ts` |
| `--oc-annotation-muted` | `colors.annotationMuted` | color | `#52525b` / `#9ca3af` | `#52525b` / `#9ca3af` | paint | Omit to use the next lower source. No null clear. | Light default from the theme; dark mode adapts it unless a { light, dark } pair is authored. | `core/src/theme/resolution/roles.ts`<br>`vanilla/src/theme-tokens.ts` |
| `--oc-annotation-leader` | `colors.annotationLeader` | color | `#85858a` / `#9aa0a6` | `#85858a` / `#9aa0a6` | paint | Omit to use the next lower source. No null clear. | Light default from the theme; dark mode adapts it unless a { light, dark } pair is authored. | `core/src/theme/resolution/roles.ts`<br>`vanilla/src/theme-tokens.ts` |
| `--oc-annotation-rule` | `colors.annotationRule` | color | `#6b6b70` / `#9ca3af` | `#6b6b70` / `#9ca3af` | paint | Omit to use the next lower source. No null clear. | Light default from the theme; dark mode adapts it unless a { light, dark } pair is authored. | `core/src/theme/resolution/roles.ts`<br>`vanilla/src/theme-tokens.ts` |
| `--oc-annotation-range-fill` | `colors.annotationRangeFill` | color | `#09090b` / `#fafafa` | `#09090b` / `#fafafa` | paint | Omit to use the next lower source. No null clear. | Light default from the theme; dark mode adapts it unless a { light, dark } pair is authored. | `core/src/theme/resolution/roles.ts`<br>`vanilla/src/theme-tokens.ts` |
| `--oc-annotation-marker-fill` | `colors.annotationMarkerFill` | color | `#ffffff` / `#09090b` | `#ffffff` / `#09090b` | paint | Omit to use the next lower source. No null clear. | Light default from the theme; dark mode adapts it unless a { light, dark } pair is authored. | `core/src/theme/resolution/roles.ts`<br>`vanilla/src/theme-tokens.ts` |
| `--oc-annotation-plate` | `colors.annotationPlate` | color | `#ffffff` / `#09090b` | `#ffffff` / `#09090b` | paint | Omit to use the next lower source. No null clear. | Light default from the theme; dark mode adapts it unless a { light, dark } pair is authored. | `core/src/theme/resolution/roles.ts`<br>`vanilla/src/theme-tokens.ts` |
| `--oc-map-no-data-fill` | `colors.mapNoDataFill` | color | `#f0f0f0` / `#171719` | `#f0f0f0` / `#171719` | paint | Omit to derive from neutral[100] of the active theme. | Light default from the theme; dark mode adapts it unless a { light, dark } pair is authored. | `engine/src/geo/compile-geo-map.ts` |
| `--oc-map-no-data-hatch` | `colors.mapNoDataHatch` | color | `#c9c9c9` / `#3d3e3f` | `#c9c9c9` / `#3d3e3f` | paint | Omit to derive from neutral[300] of the active theme. | Light default from the theme; dark mode adapts it unless a { light, dark } pair is authored. | `engine/src/geo/compile-geo-map.ts` |
| `--oc-map-interior-border` | `colors.mapInteriorBorder` | color | `rgba(0, 0, 0, 0.14)` / `rgba(255, 255, 255, 0.18)` | `rgba(0,0,0,0.14)` / `rgba(255,255,255,0.18)` | paint | Omit to use the next lower source. No null clear. | Light default from the theme; dark mode adapts it unless a { light, dark } pair is authored. | `core/src/theme/resolution/roles.ts`<br>`engine/src/geo/compile-geo-map.ts` |
| `--oc-map-outline-border` | `colors.mapOutlineBorder` | color | `rgba(0, 0, 0, 0.4)` / `rgba(255, 255, 255, 0.38)` | `rgba(0,0,0,0.40)` / `rgba(255,255,255,0.38)` | paint | Omit to use the next lower source. No null clear. | Light default from the theme; dark mode adapts it unless a { light, dark } pair is authored. | `core/src/theme/resolution/roles.ts`<br>`engine/src/geo/compile-geo-map.ts` |
| `--oc-series-1` | `colors.categorical[0]` | color |  | `#0066a7` / `#75c2f2` | paint | Omit to use the next lower source. No null clear. A stroke supplies this slot's fill unless a fill is supplied. | Dark mode uses the dark palette slot unless an authored pair applies. | `core/src/theme/resolution/host.ts` |
| `--oc-series-1-fill` | `colors.categoricalFill[0]` | color |  | `#2278ae` / `#67b6e7` | paint | Omit to use the next lower source. No null clear. A fill alone leaves the slot's stroke unchanged. | Dark mode uses the dark fill slot unless an authored pair applies. | `core/src/theme/resolution/host.ts` |
| `--oc-series-2` | `colors.categorical[1]` | color |  | `#9b6d1d` / `#fecf7e` | paint | Omit to use the next lower source. No null clear. A stroke supplies this slot's fill unless a fill is supplied. | Dark mode uses the dark palette slot unless an authored pair applies. | `core/src/theme/resolution/host.ts` |
| `--oc-series-2-fill` | `colors.categoricalFill[1]` | color |  | `#b08652` / `#fcc48e` | paint | Omit to use the next lower source. No null clear. A fill alone leaves the slot's stroke unchanged. | Dark mode uses the dark fill slot unless an authored pair applies. | `core/src/theme/resolution/host.ts` |
| `--oc-series-3` | `colors.categorical[2]` | color |  | `#0b4c39` / `#1f9a7c` | paint | Omit to use the next lower source. No null clear. A stroke supplies this slot's fill unless a fill is supplied. | Dark mode uses the dark palette slot unless an authored pair applies. | `core/src/theme/resolution/host.ts` |
| `--oc-series-3-fill` | `colors.categoricalFill[2]` | color |  | `#06593f` / `#449171` | paint | Omit to use the next lower source. No null clear. A fill alone leaves the slot's stroke unchanged. | Dark mode uses the dark fill slot unless an authored pair applies. | `core/src/theme/resolution/host.ts` |
| `--oc-series-4` | `colors.categorical[3]` | color |  | `#83628d` / `#f8d6fa` | paint | Omit to use the next lower source. No null clear. A stroke supplies this slot's fill unless a fill is supplied. | Dark mode uses the dark palette slot unless an authored pair applies. | `core/src/theme/resolution/host.ts` |
| `--oc-series-4-fill` | `colors.categoricalFill[3]` | color |  | `#987e9c` / `#eacff5` | paint | Omit to use the next lower source. No null clear. A fill alone leaves the slot's stroke unchanged. | Dark mode uses the dark fill slot unless an authored pair applies. | `core/src/theme/resolution/host.ts` |
| `--oc-series-5` | `colors.categorical[4]` | color |  | `#4d5c1d` / `#9bb272` | paint | Omit to use the next lower source. No null clear. A stroke supplies this slot's fill unless a fill is supplied. | Dark mode uses the dark palette slot unless an authored pair applies. | `core/src/theme/resolution/host.ts` |
| `--oc-series-5-fill` | `colors.categoricalFill[4]` | color |  | `#5a6725` / `#9aa35d` | paint | Omit to use the next lower source. No null clear. A fill alone leaves the slot's stroke unchanged. | Dark mode uses the dark fill slot unless an authored pair applies. | `core/src/theme/resolution/host.ts` |
| `--oc-series-6` | `colors.categorical[5]` | color |  | `#6e1957` / `#af639d` | paint | Omit to use the next lower source. No null clear. A stroke supplies this slot's fill unless a fill is supplied. | Dark mode uses the dark palette slot unless an authored pair applies. | `core/src/theme/resolution/host.ts` |
| `--oc-series-6-fill` | `colors.categoricalFill[5]` | color |  | `#6c345b` / `#a16691` | paint | Omit to use the next lower source. No null clear. A fill alone leaves the slot's stroke unchanged. | Dark mode uses the dark fill slot unless an authored pair applies. | `core/src/theme/resolution/host.ts` |
| `--oc-title-tracking` | `chrome.title.letterSpacing` | length -16–64 | `-0.022em` |  | layout | Omit to use the next lower source. No null clear. | The default scales with the rendered font. Explicit lengths use CSS pixels. | `core/src/layout/chrome.ts`<br>`vanilla/src/theme-tokens.ts`<br>`vanilla/src/theme-style-block.ts`<br>`vanilla/src/renderers/svg-dom.ts` |
| `--oc-eyebrow-tracking` | `chrome.eyebrow.letterSpacing` | length -16–64 | `0.08em` |  | layout | Omit to use the next lower source. No null clear. | The default scales with the rendered font. Explicit lengths use CSS pixels. | `core/src/layout/chrome.ts`<br>`vanilla/src/theme-tokens.ts`<br>`vanilla/src/theme-style-block.ts`<br>`vanilla/src/renderers/svg-dom.ts` |

## Derived roles

Computed from other roles. Hosts and authors set the sources instead.

| CSS name | Stylesheet default (light / dark) | Resolved mirror | Mirror default (light / dark) | Derivation | Consumers |
| --- | --- | --- | --- | --- | --- |
| `--oc-text-secondary` | `#3f3f46` / `#d0d6e0` | `colors.neutral.secondary` | `#3f3f46` / `#d0d6e0` | Neutral ramp step from text and the reference surface. | `core/src/colors/neutral.ts`<br>`vanilla/src/theme-tokens.ts`<br>`vanilla/src/theme-style-block.ts` |
| `--oc-text-faint` | `#d4d4d8` / `#52525b` | `colors.neutral.faint` | `#d4d4d8` / `#52525b` | Neutral ramp step from text and the reference surface. | `core/src/colors/neutral.ts`<br>`vanilla/src/theme-tokens.ts`<br>`vanilla/src/theme-style-block.ts` |
| `--oc-border` | `rgba(0, 0, 0, 0.08)` / `rgba(255, 255, 255, 0.1)` | `colors.neutral.border` | `rgba(0, 0, 0, 0.08)` / `rgba(255, 255, 255, 0.1)` | Neutral border from text and the reference surface. | `core/src/colors/neutral.ts`<br>`vanilla/src/theme-tokens.ts`<br>`vanilla/src/theme-style-block.ts` |
| `--oc-gray-100` | `#f0f0f0` / `#171719` | `colors.neutral[100]` | `#f0f0f0` / `#171719` | Mix of text toward the reference surface. | `core/src/colors/neutral.ts`<br>`vanilla/src/theme-tokens.ts` |
| `--oc-gray-200` | `#e1e1e2` / `#262627` | `colors.neutral[200]` | `#e1e1e2` / `#262627` | Mix of text toward the reference surface. | `core/src/colors/neutral.ts`<br>`vanilla/src/theme-tokens.ts` |
| `--oc-gray-300` | `#c9c9c9` / `#3d3e3f` | `colors.neutral[300]` | `#c9c9c9` / `#3d3e3f` | Mix of text toward the reference surface. | `core/src/colors/neutral.ts`<br>`vanilla/src/theme-tokens.ts` |
| `--oc-gray-400` | `#9d9d9d` / `#68696a` | `colors.neutral[400]` | `#9d9d9d` / `#68696a` | Mix of text toward the reference surface. | `core/src/colors/neutral.ts`<br>`vanilla/src/theme-tokens.ts` |
| `--oc-gray-600` | `#787879` / `#8c8c8d` | `colors.neutral[600]` | `#787879` / `#8c8c8d` | Mix of text toward the reference surface. | `core/src/colors/neutral.ts`<br>`vanilla/src/theme-tokens.ts` |
| `--oc-gray-800` | `#474748` / `#bcbcbd` | `colors.neutral[800]` | `#474748` / `#bcbcbd` | Mix of text toward the reference surface. | `core/src/colors/neutral.ts`<br>`vanilla/src/theme-tokens.ts` |
| `--oc-legend-text` | `#3f3f46` / `#d0d6e0` | `colors.neutral.secondary` | `#3f3f46` / `#d0d6e0` | Equals neutral.secondary for the default theme. Exports write the mode default. | `vanilla/src/theme-style-block.ts`<br>`vanilla/src/renderers/svg-dom.ts` |
| `--oc-tooltip-text` | `#09090b` / `#f7f8f8` | `colors.text` | `#09090b` / `#f7f8f8` | Equals colors.text for the default theme. | `core/src/styles/tooltip.css` |
| `--oc-positive-tint` | `color-mix(in srgb, var(--oc-positive) 10%, var(--oc-bg))` |  |  | color-mix of --oc-positive into --oc-bg. | `core/src/styles/table.css` |
| `--oc-negative-tint` | `color-mix(in srgb, var(--oc-negative) 10%, var(--oc-bg))` |  |  | color-mix of --oc-negative into --oc-bg. | `core/src/styles/table.css` |
| `--oc-accent-strong` | `#0891b2` / `#06b6d4` |  |  | Darkened --oc-accent for line strokes on light surfaces. | `vanilla/src/theme-tokens.ts`<br>`vanilla/src/theme-style-block.ts` |
| `--oc-space-2` | `8px` |  |  | Stamped as twice spacing.chromeGap when that leaf is authored. | `vanilla/src/theme-tokens.ts`<br>`vanilla/src/theme-style-block.ts` |
| `--oc-space-4` | `16px` |  |  | Stamped from spacing.padding when that leaf is authored. | `vanilla/src/theme-tokens.ts`<br>`vanilla/src/theme-style-block.ts` |

## Interface utilities (CSS only)

Interactive and decorative styling. Never measured, never in the typed theme or a host snapshot.

| CSS name | Stylesheet default (light / dark) | Resolved mirror | Mirror default (light / dark) | Derivation | Consumers |
| --- | --- | --- | --- | --- | --- |
| `--oc-accent` | `#06b6d4` |  |  | Interface accent. Stamped from colors.categorical[0] when a palette is authored; never sets the data palette. | `vanilla/src/theme-tokens.ts`<br>`vanilla/src/theme-style-block.ts` |
| `--oc-card` | `#ffffff` / `#111113` |  |  | Stylesheet only; no typed counterpart. | `core/src/styles/series-search.css` |
| `--oc-secondary` | `#f4f4f5` / `#27272a` |  |  | Stylesheet only; no typed counterpart. | `core/src/styles/series-search.css` |
| `--oc-radius-sm` | `2px` |  |  | Stylesheet only; no typed counterpart. | `core/src/styles/base.css` |
| `--oc-radius-md` | `6px` |  |  | Stylesheet only; no typed counterpart. | `core/src/styles/table.css` |
| `--oc-radius-lg` | `var(--oc-border-radius)` |  |  | Follows --oc-border-radius. | `core/src/styles/tooltip.css` |
| `--oc-radius-full` | `999px` |  |  | Stylesheet only; no typed counterpart. | `core/src/styles/table.css` |
| `--oc-focus` | `#3b82f6` / `#60a5fa` |  |  | Stylesheet only; no typed counterpart. | `core/src/styles/interaction.css` |
| `--oc-focus-ring` | `rgba(59, 130, 246, 0.1)` |  |  | Static; not derived from --oc-focus and the same in both modes. | `core/src/styles/table.css` |
| `--oc-focus-ring-strong` | `rgba(59, 130, 246, 0.25)` |  |  | Static; the same in both modes. | `core/src/styles/graph.css` |
| `--oc-editable-hover` | `rgba(79, 70, 229, 0.35)` |  |  | Stylesheet only; no typed counterpart. | `core/src/styles/interaction.css` |
| `--oc-hover-dim` | `0.3` |  |  | Stylesheet only; no typed counterpart. | `core/src/styles/interaction.css` |
| `--oc-map-hover-dim` | `0.75` |  |  | Stylesheet only; no typed counterpart. | `core/src/styles/interaction.css` |
| `--oc-hover-bg` | `rgba(0, 0, 0, 0.025)` / `rgba(255, 255, 255, 0.05)` |  |  | Stylesheet only; no typed counterpart. | `core/src/styles/table.css` |
| `--oc-tooltip-bg` | `rgba(255, 255, 255, 0.88)` / `rgba(17, 17, 19, 0.92)` |  |  | Stylesheet only; no typed counterpart. | `core/src/styles/tooltip.css` |
| `--oc-tooltip-border` | `rgba(0, 0, 0, 0.08)` / `rgba(255, 255, 255, 0.08)` |  |  | Stylesheet only; no typed counterpart. | `core/src/styles/tooltip.css` |
| `--oc-tooltip-shadow` | `0 2px 8px rgba(0, 0, 0, 0.08), 0 0 1px rgba(0, 0, 0, 0.12)` / `0 2px 8px rgba(0, 0, 0, 0.3), 0 0 1px rgba(0, 0, 0, 0.4)` |  |  | Stylesheet only; no typed counterpart. | `core/src/styles/tooltip.css` |

## Motion

Entrance and hover timing. Outside the measured theme.

| CSS name | Stylesheet default (light / dark) | Resolved mirror | Mirror default (light / dark) | Derivation | Consumers |
| --- | --- | --- | --- | --- | --- |
| `--oc-ease-smooth` | `linear( 0 0%, 0.006 2.5%, 0.0285 5%, 0.0764 7.5%, 0.1562 10%, 0.2556 12.5%, 0.3506 15%, 0.4318 17.5%, 0.5 20%, 0.5577 22.5%, 0.6072 25%, 0.6503 27.5%, 0.6881 30%, 0.7216 32.5%, 0.7514 35%, 0.7782 37.5%, 0.8023 40%, 0.824 42.5%, 0.8438 45%, 0.8616 47.5%, 0.8778 50%, 0.9059 55%, 0.9291 60%, 0.948 65%, 0.9633 70%, 0.9755 75%, 0.9849 80%, 0.9918 85%, 0.9965 90%, 0.9991 95%, 1 100% )` |  |  | Mode independent. | `vanilla/src/animation-vars.ts`<br>`core/src/styles/animation.css` |
| `--oc-ease-snappy` | `linear( 0 0%, 0.2926 2%, 0.4806 4%, 0.6111 6%, 0.7061 8%, 0.7772 10%, 0.8315 12%, 0.8735 14%, 0.9061 16%, 0.9314 18%, 0.951 20%, 0.966 22%, 0.9773 24%, 0.9855 26%, 0.9913 28%, 0.995 30%, 0.9971 35%, 0.9985 40%, 0.9994 45%, 0.9998 50%, 1 55%, 1 60%, 1 80%, 1 100% )` |  |  | Mode independent. | `vanilla/src/animation-vars.ts` |
| `--oc-ease-gentle` | `linear( 0, 0.157, 0.438, 0.64, 0.766, 0.85, 0.906, 0.941, 0.964, 0.978, 0.988, 0.994, 0.998, 1 )` |  |  | Mode independent. | `vanilla/src/animation-vars.ts` |
| `--oc-ease-snap` | `linear( 0 0%, 0.1876 2%, 0.3469 4%, 0.4773 6%, 0.582 8%, 0.6656 10%, 0.7325 12%, 0.7862 14%, 0.8296 16%, 0.8647 18%, 0.8931 20%, 0.9161 22%, 0.9346 24%, 0.9494 26%, 0.961 28%, 0.97 30%, 0.9768 35%, 0.9825 40%, 0.987 45%, 0.9906 50%, 0.9934 55%, 0.9956 60%, 0.9971 65%, 0.9983 70%, 0.999 75%, 0.9995 80%, 0.9998 85%, 0.9999 90%, 1 95%, 1 100% )` |  |  | Mode independent. | `core/src/styles/animation.css` |
| `--oc-ease-punch` | `linear( 0 0%, 0.1714 2.5%, 0.3321 5%, 0.4776 7.5%, 0.605 10%, 0.7132 12.5%, 0.8029 15%, 0.8757 17.5%, 0.9336 20%, 0.9787 22.5%, 1.0127 25%, 1.0373 27.5%, 1.0539 30%, 1.0636 32.5%, 1.0673 35%, 1.0659 37.5%, 1.06 40%, 1.0509 42.5%, 1.0428 45%, 1.0358 47.5%, 1.0296 50%, 1.0196 55%, 1.0122 60%, 1.0069 65%, 1.0033 70%, 1.0011 75%, 0.9999 80%, 0.9995 85%, 0.9996 90%, 0.9998 95%, 1 100% )` |  |  | Mode independent. | `core/src/styles/animation.css` |
| `--oc-ease-glide` | `linear( 0 0%, 0.006 2.5%, 0.0285 5%, 0.0764 7.5%, 0.1562 10%, 0.2556 12.5%, 0.3506 15%, 0.4318 17.5%, 0.5 20%, 0.5577 22.5%, 0.6072 25%, 0.6503 27.5%, 0.6881 30%, 0.7216 32.5%, 0.7514 35%, 0.7782 37.5%, 0.8023 40%, 0.824 42.5%, 0.8438 45%, 0.8616 47.5%, 0.8778 50%, 0.9059 55%, 0.9291 60%, 0.948 65%, 0.9633 70%, 0.9755 75%, 0.9849 80%, 0.9918 85%, 0.9965 90%, 0.9991 95%, 1 100% )` |  |  | Mode independent. | `core/src/styles/animation.css` |
| `--oc-animation-duration` | `800ms` |  |  | Mode independent. | `vanilla/src/animation-vars.ts`<br>`core/src/styles/animation.css` |
| `--oc-animation-stagger` | `80ms` |  |  | Mode independent. | `vanilla/src/animation-vars.ts`<br>`core/src/styles/animation.css` |
| `--oc-annotation-delay` | `150ms` |  |  | Mode independent. | `vanilla/src/animation-vars.ts`<br>`core/src/styles/animation.css` |
| `--oc-hover-duration` | `140ms` |  |  | Mode independent. | `core/src/styles/interaction.css` |
