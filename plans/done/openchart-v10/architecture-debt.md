# Architectural debt to address in v10

Take work into the release when it removes a demonstrated problem on a path the redesign already changes, avoids another consumer migration or keeps a new contract enforceable. Keep each fix independently reviewable. The comparisons below use the v9.18.1 build at `8a29753`.

| Priority | Work | Delivery |
| --- | --- | --- |
| Major release refactors | Separate public imports from internals and enforce the authored grammar across all spec kinds | Prove independently in 0A and 0B, recheck in 6 |
| Required for the new theme contract | Validate before merge, report fallback paths, align affected schema fields, keep hooks current, reconcile updates consistently and react to OS mode changes | Slices 1–3 |
| Measured savings | Compact token payload and reuse endpoint rows | Measure in 0 and land separately in 1 |
| Compatibility and release | Headless types, public import checks and explicit export failure behavior | Baseline in 0, changes in 0A and 3, review in 6 |
| Conditional optimization | Pool resize observers or cache final predicted sizes | Only after additional profiling and parity checks |

## Prepare endpoint rows once within a compile

**Slices 0–1, small, internal.** [Frame reservation](../../../packages/engine/src/layout/frame.ts) and the [layout plan](../../../packages/engine/src/layout/plan.ts) ask for endpoint label dimensions during several fit attempts. Their [predictor](../../../packages/engine/src/endpoint-labels/predict.ts) repeats [filtering, ordering and grouping](../../../packages/engine/src/endpoint-labels/source.ts) on the same input. CSS refreshes and late font loads multiply that work.

In an in-memory Node 24 experiment with the built engine, a 680 × 400 temporal line chart with 1,000 ISO dates, six series, title, subtitle and endpoint labels prepared rows eight times. Reusing rows by normalized spec identity within that compile cut preparation to once. Median wall time over 25 paired runs after warm-up fell from 37.9 to 31.4 ms on this machine. For the 282 static captures, a fresh cache per render reduced preparations from 196 to 42 with byte-identical SVG output. The render experiment includes multi-compile paths. Measure the final compile-scoped implementation separately.

Create a lazy per-compile lookup at the layout planning boundary. Pass it to the frame and prediction helpers. Reuse groups only for the same immutable normalized input, including the effective endpoint rows. Obtain a fresh entry for different layers, facets, clipping, stacking or highlights. Keep the cache out of authored specs, public layouts and module state. Recompute final measurement when scale type, names-only fitting, locale, font or geometry varies. Avoid sharing across auto-height recompiles or font changes.

Record the baseline before optimization. Compare all frozen output, label contents, plot bounds and control visibility at both ends, including gaps, clipping, hidden series, tiny widths, temporal precision and stacked marks. Require reproducible savings on dense data and no meaningful regression for simple bars. Keep this as a separate performance change that can be reverted without changing the design.

## Validate themes before combining sources

**Highest priority, slices 0–1, medium.** A bar chart with a title and `fonts.sizes.title: 'big'` fails as a spec theme with `INVALID_VALUE`. The same option theme produced nonfinite plot coordinates and 21 occurrences of `NaN` in a 400 × 300 static SVG. Fixing the option path is suitable for a separate v9 patch if that line remains active.

Put the common value checks in core alongside the registry. Apply them to each source before merging. A malformed component override must expose the valid provider value, and a bad provider value must expose the spec or host default. Keep the source and pointer for diagnostics. Check the root shape, finite numbers and role bounds, colors, font lists, valid clears and paired values. Treat an invalid array or light/dark pair as one invalid override. Keep existing specialized validation for ramps, logos, structural paint traversal and nested layers. Retire duplicate lists in [theme-css-numbers.ts](https://github.com/tryopendata/openchart/blob/core-v9.18.1/packages/engine/src/compiler/validation/theme-css-numbers.ts) only after all their cases have equivalent coverage.

Use the same checks in public compile and static options, browser mounts, providers, components and explicit export inputs. Validate the normalized CSS snapshot as data. In a caller-supplied resolved export theme, fall back to the corresponding committed value when invalid. Never splice unchecked strings into a detached style block. Preserve valid sibling leaves. A bad spec still fails before commit with the authored path and suggestion. For non-spec inputs drop the invalid override and issue a warning. No new failures for valid portable themes.

**Acceptance.** Exercise every new shared role through the registry's valid and invalid fixtures. For all eight families, replay the title case, malformed paint, invalid arrays and unsafe declarations with a lower-priority override. Assert finite bounds, readable values, original input, pointers, fallback and no unsafe style content. Include updates and every supported export. Compare against a control with only the offending leaf removed.

## Make fallback diagnostics usable at every entry point

**Slices 1–3, medium, additive.** Forward the existing [DesignDiagnostic](../../../packages/core/src/types/design.ts) shape via `onDiagnostic` for theme issues from compilation, mounts, adapters and supported static paths. Preserve the required viewport, origin and status fields. Buffer issues discovered before layout until the owning compile has the viewport. Use a stable code such as `theme.invalid-override` with severity `warning`, status `failed` for a failed input check, origin `author` and a pointer such as `/options/theme/fonts/sizes/title`. Use distinct prefixes for provider, component and host inputs. Keep spec errors in `validateSpec`. Preserve existing diagnostics, codes, return types and `onWarn`. Use the string callback as a fallback for the new warning if there is no structured listener.

Avoid losing a new warning in [static chart](../../../packages/vanilla/src/static-render.ts) or [static table](../../../packages/vanilla/src/static-table.ts) no-op sinks. Report once per source, path and code per accepted update. Test connected and detached output, repeated layout passes, nested layers and the two callbacks together. For a render failure return or throw the existing error with path context. Keep the engine free of new console side effects.

## Enforce strict validation across all visualization types

**Slices 0B, 1 and 6.** Follow the [generated validation and migration plan](public-contracts.md#0b-enforce-the-spec-grammar-at-runtime). Extend the same tests as theme roles change. Require strict validation for closed spec objects. Open data records keep their arbitrary field names. Validate option and host layers separately so invalid overrides still fall back predictably.

## Keep headless TypeScript consumers independent of the DOM

**Slice 0A, small, source compatible.** Fix the published type boundary before moving exports. Extend this test to the new host inputs in slice 1. [Core event types](../../../packages/core/src/types/events.ts) name `MouseEvent`, `SVGElement`, `FocusEvent` and `KeyboardEvent` directly. With `lib: ["ES2024"]`, `types: []`, strict checking and `skipLibCheck: false`, each of core, engine, vanilla/static and vanilla/static-png produced the same five missing-name errors. The [Node consumer check](../../../scripts/__tests__/sequence-package.test.mjs) exercises runtime imports. A TypeScript consumer needs a separate check.

Keep `MarkEvent`, `MarkFocusEvent` and `ChartEventHandlers` available from their current entry points. In core, resolve the four browser types through a private conditional type that looks up the corresponding constructor prototype on `typeof globalThis`, with `unknown` when missing. No global shims, runtime branches or DOM lib reference. An in-memory declaration experiment removed all five errors while preserving the exact browser types of all four affected fields and callback parameters.

Test built package imports twice in `test:scripts` with the repository's TypeScript compiler. Without DOM libraries, compile a portable spec, theme, layout and static render without ambient browser types. With DOM libraries, assert exact callback parameter and element types, including the annotation click handler. Verify the declarations emitted by the real build. Keep the same checks on the new host defaults type.

## Separate token documentation from the runtime payload

**Slice 1, small, source compatible.** The existing [bundle check](../../../scripts/check-tree-shaking.mjs) passes, but `createChart` is already at 906,140 of 906,240 minified bytes. [Token definitions](../../../packages/core/src/styles/token-definitions.ts) include sections, comments and consumer instructions. The runtime lookup map and [detached exports](../../../packages/vanilla/src/theme-style-block.ts) pull those strings into chart bundles. Adding richer documentation directly to this array would charge every chart for it.

Generate the compact lookup and the full public `CSS_TOKENS` metadata independently from one source. Keep the public shape, but have `cssTokenDefault` and internal iteration use only the needed values or names. Keep the full metadata independently removable by a bundler. An in-memory esbuild comparison using the built packages, keeping the full public export and substituting compact internal consumption, saved 3,101 minified bytes per sampled entry across chart, table, tile map and static SVG. Chart gzip fell by 1,468 bytes. This measures the opportunity before adding v10 features.

Compare the runtime projection against every published token and both modes. Assert representative documentation strings disappear from consumer bundles and remain when explicitly importing the catalog. Record deltas at slices 1, 2 and 3. Keep the existing forbidden imports and residue checks. If real features exceed a budget after trimming, explain the measured cost for that entry and review a targeted adjustment separately.

## Share host change notifications within each document

**Slice 2, medium, behavior change.** [resolveDarkMode](../../../packages/vanilla/src/resolve-dark-mode.ts) samples the system preference on demand. It does not subscribe to OS changes. A chart set to `auto` can retain the old palette until another render.

Keep one subscription per mount backed by a lazy vanilla registry keyed by the owning document. Share a color-scheme listener for `auto` clients, targeted mutation observation of publisher scopes and a frame queue. Use the owning window. Avoid a document-wide subtree watch. Track affected mounts by observed ancestor. Maintain registrations on reparent and removal, rebuilding observer targets when needed. Batch dirty host reads before applying any chart writes. Recheck liveness and generation before each commit. Preserve synchronous explicit refreshes, pending entrances, font invalidation and drag deferrals. Disconnect the last listener and cancel queued work when the last subscriber leaves.

Keep [resize delivery](../../../packages/vanilla/src/resize-observer.ts) unchanged at first. The purported resize savings need profiling. Compare one and twelve charts, isolated publishers, nested scopes and two documents. Flip emulated OS mode without resizing. Only `auto` should change from the OS signal. Verify no stale frames on destroy, no callbacks into replaced mounts and no cross-document style leakage. If pooling resize work proves worthwhile, preserve first delivery, measurement at delivery time, same-size deduplication, `autoResize: false` and `admitResize()`.

## Share the decision to update, restyle or recreate

**Slice 3, medium, one prop behavior change.** Across eight families and three frameworks the same decision can be implemented 24 ways. [React Sankey](../../../packages/react/src/Sankey.tsx), [tile map](../../../packages/react/src/TileMap.tsx) and [bar list](../../../packages/react/src/BarList.tsx) currently key mount effects on theme identity. A fresh equivalent inline object can recreate a figure. React also conditionally installs the chart reveal handler at creation. A handler supplied later can be missed.

Add a small typed vanilla binding following the [reader binding](../../../packages/vanilla/src/reader-binding.ts) precedent. Share the decision and accepted snapshot. Frameworks retain reactivity, callback forwarding, refs and cleanup. Mounts retain family state, transitions and rendering. Pass in family-specific create, update, restyle and teardown operations. Keep the helper independent of concrete renderers so a table import cannot pull in chart code.

| Change | Action |
| --- | --- |
| Equivalent inputs, including an inline theme | Keep the active instance and state. Stable handlers read current callbacks. |
| Appearance alone | Replace explicit appearance via `setTheme`. A CSS notification refreshes the host snapshot only. |
| Spec, revision, companion or update options | Use one `update` with appearance when it also changed. Preserve explicit clears and controlled highlights. |
| Rejected update | Retain last committed snapshot, view and export. A corrected input with the same pending appearance must retry. |
| Structural options change | Validate candidate before teardown. Preserve supported reader state. Transfer entrance status once, keeping a waiting entrance armed and suppressing a completed one. |

The chart's [public mount options](../../../packages/vanilla/src/mount-types.ts) lack the graph's entrance handoff, even though the repository guidance describes it as present. Implement a narrow handoff using the existing entrance lifecycle for affected recreation paths. A local render flag alone cannot carry state between instances. Cover changed renderer, selection color, chart row hover and hook auto-resize options where they trigger recreation.

Use `undefined` for uncontrolled highlights and `null` for explicit clear. Removing the prop alone stops issuing overrides. The next spec update uses the incoming authored highlight. This aligns Vue with React and Svelte. Keep callbacks current even if absent at first mount. Test all eight families through all three frameworks for equivalent inline themes, a changed provider, a rejected combined update followed by retry and preserved focus. For charts add controlled highlight removal, late reveal callbacks, structural changes during waiting and completed entrances, and sequence rebinds. Cover the hooks as well as components.

## Keep framework layouts current after a vanilla reflow

**Slices 2–3, medium, additive.** In a Vue harness using the built `useChart`, calling `chart.value.setTheme` changed the SVG title and instance size from 26px to 40px. The exposed `layout.value` still reported 26px. After `resize()` the instance reported 350 × 420 while the composable still reported 600 × 400. Scoped CSS and late fonts create the same kind of update without a prop change. Hosts positioning labels or controls using that layout would drift.

[Vue](../../../packages/vue/src/composables/useChart.ts) and [Svelte](../../../packages/svelte/src/composables/useChart.svelte.ts) copy layouts during their own updates. [React](../../../packages/react/src/hooks.ts) reads a getter but an external layout change alone cannot schedule a render. Publish a committed layout from [vanilla](../../../packages/vanilla/src/mount.ts) through one optional chart mount callback for the hooks. Use the full render completion and settled sequence paths already responsible for layout notifications. Keep frame sampling on the existing playback and `sampleLayout` APIs. Do not attach a reader controller, add another resize observer or drive a framework render for every animation frame.

Read the initial layout after mount. On later commits publish the accepted layout after state and geometry agree, including resize, late font, explicit and automatic restyles, and a deferred drag flush. Replace independent hook snapshot writes with this path. Ignore callbacks from replaced mounts. Avoid feedback from a hook rerender with an equivalent inline spec or sequence. Preserve each framework's existing reactive conventions.

Test a consumer rendering the title size and bounds from the hook in all three frameworks. Compare those values with the instance and the actual rendered result, accounting for responsive title scaling. Repeat after rejected updates, resize, font resolution, CSS removal, sequence settlement, replacement and teardown. A rejected update must leave the previous layout visible. Check for a render loop and unwanted sequence restarts.

## Give settled exports a consistent result

**Slice 3, small, breaking for invalid requests.** [Chart](../../../packages/vanilla/src/chart-export.ts) and [Sankey](../../../packages/vanilla/src/sankey-mount.ts) throw for missing output or unknown format. [Bar list](../../../packages/vanilla/src/barlist-mount.ts), [tile map](../../../packages/vanilla/src/tilemap-mount.ts) and [geo map](../../../packages/vanilla/src/map-mount.ts) return an empty string, even on paths typed as promises. The [bar list test](../../../packages/vanilla/src/__tests__/barlist-mount.test.ts) explicitly pins the old behavior.

Share the guard, detached theme preparation and encoding dispatch for the five SVG-based mounts. Each mount still prepares its settled geometry, camera, canvas conversion and animation state. Preserve bar list track `currentColor`, explicit theme precedence, graph and table boundaries, chart CSV, lazy GIF paths and playback-specific encoding. Keep the encoder's existing `ExportFormatUnsupportedError` for browser format substitution.

For missing output and unknown formats, throw a proposed `ExportRequestError` synchronously before dispatch with stable `NOT_READY` or `UNKNOWN_FORMAT` codes. Check format first. Keep supported successful return types and asynchronous encoder failures intact. Test before readiness, after destroy and with invalid formats, unresolved CSS, explicit overrides and valid fallbacks across all five mounts. Assert correctly typed results and the visible detached output. Do not treat valid empty CSV as an error.

## Separate the public API from renderer internals

**Slices 0A and 6.** Follow the [public API audit and package tests](public-contracts.md#0a-define-the-supported-public-api). Move renderer-only helpers behind the new internal entry points. Keep known external uses supported or supply a tested replacement. Recheck the export diff when slice 5 retires constants.

## Scope to leave out

Defer wholesale diagnostic renaming, a common mount superclass and splitting the spec file by size. Keep the isolated graph stagger cleanup conditional on its own repair and parity tests. Keep automatic CSS updates in the reference pilot. Accept them only after measuring bulk restyles and teardown. An explicit-only release would change the agreed publisher experience.

Retain existing framework change detection semantics, including Vue shallow-ref notifications, until profiling shows a reason to change them. Avoid a broad `JSON.stringify` replacement, generic `setOptions` or changing the async table export API. None is required to fix the demonstrated issues.


## Phase 5 entry sizes

The per-source checks and role resolver are shared by the affected entries. The projection now shares role descriptors, resolution and validation share field lists, and both core entries leave zero bytes on a bare import. Removing the earlier targeted diagnostics would save about 4.2 KiB and lose 33 tested errors or suggestions. Keep those messages. All unrelated limits, excluded symbols and lazy boundaries stay in place.

Within the existing budgets, createChart grew 10.8 KiB, its wrappers 10.8–10.9 KiB, chartSequence 10.7 KiB and renderSequenceStepSVG 10.9 KiB. About 4.7 KB of host role handling already ships in mounts through the compiler. The static renderers use it here. The live mounts first pass those inputs in phases 6 and 7.

The table uses KiB. The old build is the phase 4 control. The new build is 0edc3895. Only entries over their limit move, rounded up to the next whole KiB from the measured bytes.

| Entry | Phase 4 | Phase 5 | Gzip increase | Old limit | New limit |
| --- | ---: | ---: | ---: | ---: | ---: |
| renderStaticSVG from vanilla/static | 979.3 | 990.8 | 4.0 | 990 | 991 |
| renderStaticPNG from vanilla/static-png | 988.7 | 1000.2 | 4.1 | 1000 | 1001 |
| createSankey from vanilla | 208.8 | 217.4 | 3.7 | 214 | 218 |
| createTable from vanilla | 195.8 | 204.4 | 3.6 | 201 | 205 |
| createBarList from vanilla | 204.4 | 212.9 | 3.7 | 209 | 213 |
| createGraph from vanilla | 241.3 | 249.8 | 3.6 | 245 | 250 |
| createTileMap from vanilla | 264.5 | 273.1 | 3.9 | 266 | 274 |
| createGeoMap from vanilla | 546.2 | 554.9 | 3.9 | 550 | 555 |
| Sankey from react | 211.8 | 220.4 | 3.6 | 217 | 221 |
| DataTable from react | 199.2 | 207.7 | 3.5 | 205 | 208 |
| Sankey from vue | 211.5 | 220.0 | 3.7 | 217 | 221 |

## Phase 6 entry sizes

The chart and table now include the document subscription, CSS measurement and transactional updates. The other mounts share font generation tracking and chrome measurement. Static entries gain the signed tracking roles and palette-aware race preparation. Limits increase only on failed imports, based on exact bytes rounded up to the next KiB. The residue, lazy dependency and forbidden import checks stay in place.

| Entry | Previous KiB | Current KiB | Gzip change in KiB | Previous limit | New limit |
| --- | ---: | ---: | ---: | ---: | ---: |
| chartSequence from vanilla/sequence | 635.2 | 636.2 | +0.6 | 690 | unchanged |
| renderSequenceStepSVG from vanilla/static | 600.0 | 601.1 | +0.5 | 670 | unchanged |
| renderStaticSVG from vanilla/static | 990.8 | 992.7 | +0.6 | 991 | 993 |
| renderStaticPNG from vanilla/static-png | 1000.3 | 1002.3 | +0.6 | 1001 | 1003 |
| createFontMeasure from vanilla/static-png | 4.1 | 4.4 | +0.1 | 4.5 | unchanged |
| createSankey from vanilla | 217.4 | 220.0 | +0.8 | 218 | 221 |
| createTable from vanilla | 204.4 | 216.6 | +4.7 | 205 | 217 |
| createBarList from vanilla | 213.0 | 215.6 | +0.8 | 213 | 216 |
| createGraph from vanilla | 249.8 | 252.4 | +0.9 | 250 | 253 |
| createTileMap from vanilla | 273.1 | 275.7 | +0.8 | 274 | 276 |
| createGeoMap from vanilla | 554.9 | 557.5 | +0.9 | 555 | 558 |
| createChart from vanilla | 834.3 | 846.9 | +5.0 | 885 | unchanged |
| Sankey from react | 220.4 | 223.0 | +0.9 | 221 | 224 |
| DataTable from react | 207.8 | 220.0 | +4.7 | 208 | 220 |
| Chart from react | 881.7 | 894.3 | +5.1 | 925 | unchanged |
| Sankey from vue | 220.1 | 222.7 | +0.8 | 221 | 223 |
| Chart from vue | 881.1 | 893.8 | +5.0 | 925 | unchanged |
| Chart from svelte | 879.3 | 892.0 | +5.0 | 925 | unchanged |

## Phase 7 entry sizes

Publisher changes now reach the remaining live mounts. Source maps attribute about 7.5 KiB on those paths to the reader and subscription, 3.7 KiB to browser paint and measurement probes, 8.5 KiB across entries to the shared paint traversal and expression resolver and 2.8 KiB to compiler fallbacks. These are gross contributions. Removed checks and local rendering code offset roughly 3.7 KiB, depending on the entry. The settled export path also serializes the accepted theme and validates explicit overrides. Static output shares paint and export code, without the host reader. The table below gives net changes against phase 6. Only measured overruns move to the next whole KiB. Lazy import boundaries, validator exclusions and residue limits stay fixed.

| Entry | Previous KiB | Current KiB | Gzip change in KiB | Previous limit | New limit |
| --- | ---: | ---: | ---: | ---: | ---: |
| chartSequence from vanilla/sequence | 636.2 | 646.8 | +3.9 | 690 | unchanged |
| renderSequenceStepSVG from vanilla/static | 601.1 | 610.6 | +3.6 | 670 | unchanged |
| renderStaticSVG from vanilla/static | 992.7 | 1004.1 | +3.9 | 993 | 1005 |
| renderStaticPNG from vanilla/static-png | 1002.2 | 1013.6 | +4.0 | 1003 | 1014 |
| createSankey from vanilla | 220.0 | 243.2 | +8.8 | 221 | 244 |
| createTable from vanilla | 216.5 | 227.1 | +4.0 | 217 | 228 |
| createBarList from vanilla | 215.5 | 238.9 | +8.9 | 216 | 239 |
| createGraph from vanilla | 252.3 | 273.4 | +8.1 | 253 | 274 |
| createTileMap from vanilla | 275.7 | 299.2 | +8.9 | 276 | 300 |
| createGeoMap from vanilla | 557.4 | 581.3 | +8.8 | 558 | 582 |
| createChart from vanilla | 846.9 | 860.7 | +4.8 | 885 | unchanged |
| Sankey from react | 222.9 | 246.2 | +8.9 | 224 | 247 |
| DataTable from react | 219.9 | 230.5 | +4.1 | 220 | 231 |
| Chart from react | 894.3 | 908.1 | +4.9 | 925 | unchanged |
| Sankey from vue | 222.6 | 245.9 | +8.8 | 223 | 246 |
| Chart from vue | 893.7 | 907.6 | +5.0 | 925 | unchanged |
| Chart from svelte | 891.9 | 905.8 | +5.0 | 925 | unchanged |

## Phase 8 entry sizes

Compared with the phase 7 build, the shared update binding contributes about 4.8 KiB minified to React and Vue entries. The local adapters add about 1 to 2 KiB before subtracting the replaced effects. Vanilla flow mounts pick up about 1.3 KiB of detached-theme resolution, 0.8 KiB of checked appearance comparison and 0.8 KiB of font and publisher handling. Playback isolation adds about 0.4 KiB on tile and geographic maps. All live entries include about 0.5 KiB of paint and discriminator checks, plus 0.2 KiB of export errors where supported. These changes and 0.6 KiB of font and publisher handling account for most of the table and graph increases. Static entries grow about 1 KiB from typed export errors, shared Race styles and safer paint and discriminator handling. They remain independent of the browser theme reader. The table includes entries that still fit. Only the eleven overruns move to the next whole KiB above their measured byte count. The residue limits and forbidden imports are unchanged.

| Entry | Previous KiB | Current KiB | Gzip change in KiB | Previous limit | New limit |
| --- | ---: | ---: | ---: | ---: | ---: |
| chartSequence from vanilla/sequence | 646.8 | 647.2 | +0.1 | 690 | unchanged |
| renderSequenceStepSVG from vanilla/static | 610.6 | 611.2 | +0.2 | 670 | unchanged |
| renderStaticSVG from vanilla/static | 1004.1 | 1005.0 | +0.3 | 1005 | 1006 |
| renderStaticPNG from vanilla/static-png | 1013.6 | 1014.6 | +0.2 | 1014 | 1015 |
| createSankey from vanilla | 243.2 | 247.1 | +1.4 | 244 | 248 |
| createTable from vanilla | 227.1 | 228.6 | +0.5 | 228 | 229 |
| createBarList from vanilla | 238.9 | 242.8 | +1.1 | 239 | 243 |
| createGraph from vanilla | 273.4 | 274.5 | +0.4 | 274 | 275 |
| createTileMap from vanilla | 299.2 | 303.5 | +1.7 | 300 | 304 |
| createGeoMap from vanilla | 581.3 | 585.6 | +1.7 | 582 | 586 |
| createChart from vanilla | 860.7 | 863.3 | +0.8 | 885 | unchanged |
| Sankey from react | 246.2 | 255.2 | +3.2 | 247 | 256 |
| DataTable from react | 230.5 | 238.2 | +2.6 | 231 | 239 |
| Chart from react | 908.1 | 915.6 | +2.5 | 925 | unchanged |
| Sankey from vue | 245.9 | 254.7 | +3.2 | 246 | 255 |
| Chart from vue | 907.6 | 916.1 | +2.9 | 925 | unchanged |
| Chart from svelte | 905.8 | 914.4 | +2.8 | 925 | unchanged |

## Phase 9 entry sizes

The publication changes add about 2 KiB of layout and 1.2 KiB of mark logic to charts, including measured value columns, tick fitting and scatter contrast. Static SVG also carries about 0.7 KiB for map boundaries and 0.6 KiB of shared contrast checks. Headline and subtitle wrapping adds about 0.4 KiB across renderers. Sankey label placement and leader drawing add about 1.2 KiB. Ribbon contrast adds another 0.9 KiB after the compiler simplification. Geo and tile maps share about 0.8 KiB of color and contrast work. Graph adds stronger thin links, about 0.6 KiB of core color utilities and 0.2 KiB from d3-array extent. Edge contrast, shell and headline work add about 0.8 KiB, offset in part by simpler graph encoding. Table and wrapper changes also include the state-preserving row listener updates. Only the eleven measured overruns move up to the next KiB. Import boundaries and residue budgets stay fixed.

| Entry | Previous KiB | Current KiB | Gzip change in KiB | Previous limit | New limit |
| --- | ---: | ---: | ---: | ---: | ---: |
| chartSequence from vanilla/sequence | 647.2 | 651.0 | +2.0 | 690 | unchanged |
| renderSequenceStepSVG from vanilla/static | 611.2 | 615.0 | +2.0 | 670 | unchanged |
| renderStaticSVG from vanilla/static | 1005.0 | 1010.6 | +2.8 | 1006 | 1011 |
| renderStaticPNG from vanilla/static-png | 1014.6 | 1020.2 | +2.8 | 1015 | 1021 |
| createSankey from vanilla | 247.1 | 249.4 | +1.1 | 248 | 250 |
| createTable from vanilla | 228.6 | 229.3 | +0.4 | 229 | 230 |
| createBarList from vanilla | 242.8 | 243.2 | +0.2 | 243 | 244 |
| createGraph from vanilla | 274.5 | 276.7 | +0.9 | 275 | 277 |
| createTileMap from vanilla | 303.5 | 305.0 | +0.6 | 304 | 306 |
| createGeoMap from vanilla | 585.6 | 587.5 | +1.0 | 586 | 588 |
| createChart from vanilla | 863.3 | 867.4 | +2.1 | 885 | unchanged |
| Sankey from react | 255.2 | 257.7 | +1.1 | 256 | 258 |
| DataTable from react | 238.2 | 239.2 | +0.5 | 239 | 240 |
| Chart from react | 915.6 | 920.0 | +2.2 | 925 | unchanged |
| Sankey from vue | 254.7 | 257.3 | +1.2 | 255 | 258 |
| Chart from vue | 916.1 | 920.6 | +2.2 | 925 | unchanged |
| Chart from svelte | 914.4 | 919.1 | +2.3 | 925 | unchanged |

## Phase 10 entry sizes

Shared theme resolution adds about 1.8 KiB per entry, plus 0.2 KiB for explicit colors, palettes and tokens. Resolution includes 0.8 KiB to keep malformed direct overrides from hiding valid values and 0.5 KiB for headline family precedence. In the chart entries, fitting range labels adds 1.5 KiB, playback name placement 0.6 KiB, and tick recovery and explicit time ticks together 0.5 KiB. Further changes include grouped bar fitting, preserving the first drag offset and fitting endpoint text contrast. The static paths share the layout work. Sankey keeps its 14px subtitle for dense diagrams at a cost of 293 bytes. Map borders scale with projected regions. Graph uses the core color parser so its named colors cost no second copy of d3-color. Only the fourteen measured overruns move to the next whole KiB. All import, lazy-loading and residue checks remain in force.

| Entry | Previous KiB | Current KiB | Gzip change in KiB | Previous limit | New limit |
| --- | ---: | ---: | ---: | ---: | ---: |
| chartSequence from vanilla/sequence | 651.1 | 656.3 | +1.7 | 690 | unchanged |
| renderSequenceStepSVG from vanilla/static | 615.1 | 620.3 | +2.0 | 670 | unchanged |
| renderStaticSVG from vanilla/static | 1010.8 | 1017.0 | +2.4 | 1011 | 1017 |
| renderStaticPNG from vanilla/static-png | 1020.3 | 1026.5 | +2.2 | 1021 | 1027 |
| createSankey from vanilla | 249.4 | 251.7 | +1.0 | 250 | 252 |
| createTable from vanilla | 229.3 | 231.2 | +1.0 | 230 | 232 |
| createBarList from vanilla | 243.2 | 245.2 | +1.1 | 244 | 246 |
| createGraph from vanilla | 276.7 | 278.8 | +1.1 | 277 | 279 |
| createTileMap from vanilla | 305.0 | 307.0 | +1.1 | 306 | 307 |
| createGeoMap from vanilla | 587.5 | 589.6 | +0.8 | 588 | 590 |
| createChart from vanilla | 867.5 | 874.0 | +2.3 | 885 | unchanged |
| Sankey from react | 257.7 | 260.0 | +1.1 | 258 | 260 |
| DataTable from react | 239.2 | 241.0 | +1.0 | 240 | 241 |
| Chart from react | 920.2 | 926.6 | +2.4 | 925 | 927 |
| Sankey from vue | 257.3 | 259.5 | +1.0 | 258 | 260 |
| Chart from vue | 920.7 | 927.2 | +2.4 | 925 | 928 |
| Chart from svelte | 919.3 | 925.7 | +2.4 | 925 | 926 |
