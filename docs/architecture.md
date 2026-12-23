# Architecture

How the openchart packages fit together, what the compilation pipeline does, and why the library is structured this way. Intended for contributors and anyone curious about the internals.

## Package dependency graph

```
                              ┌── react
core  <──  engine  <──  vanilla  <──┤── vue
                              └── svelte
```

| Package | Responsibility | DOM? |
|---------|---------------|------|
| `core` | Types, theme engine, color system, accessibility, locale, text measurement | No |
| `engine` | Headless compiler. Spec in, layout out. Pure math and data transformation. | No |
| `vanilla` | Imperative DOM rendering. SVG charts, HTML tables, canvas graphs, tooltips, resize observer. | Yes |
| `react` | Thin React wrappers around vanilla with lifecycle management. | Yes |
| `vue` | Vue 3 components with composition API. Same contract as react, different reactivity system. | Yes |
| `svelte` | Svelte 5 components using rune-based reactivity. Same contract as react, different framework. | Yes |

Dependencies are strictly one-directional. Core imports from nothing. Engine imports from core. Vanilla imports from engine and core. The framework packages (react, vue, svelte) import from vanilla, engine, and core. If you find yourself importing upstream, the design is wrong.

Each package re-exports core types for consumer convenience, so users typically only import from one package.

### Import rules

`bun run check:boundaries` holds production sources in `packages/*/src` to that direction. It reads imports, re-exports, `import()`, `require()` and import types from TypeScript files and Svelte script blocks. It needs no build.

| Source | Allowed OpenChart dependencies |
|--------|--------------------------------|
| `core` | None |
| `engine` | `core` |
| `vanilla` | `core`, `engine` |
| `react`, `vue`, `svelte` | `core`, `engine`, `vanilla` |

- Import a sibling package by its name (`@opendata-ai/openchart-core`). A path that leaves the package folder fails, even toward an allowed package, and so does a tsconfig alias that maps outside the package.
- Type-only imports follow the same table.
- Modules must not import one another at startup. The check prints the shortest cycle with the line of each import. Type-only imports do not count. A cycle that closes through an `import()` is printed as a notice and does not fail.
- Within the engine, `compile.ts` picks between a static map frame and playback. Playback imports the map frame compilers (`geo/compile-geo-map.ts`, `tilemap/compile-tilemap.ts`), so they must not import the playback coordinator back.
- Production code must not load a test or fixture file, because the check does not read those.

Each failure names the file and line, the rule and what to import instead. The rules are in `scripts/import-graph/check.mjs`. Test folders and `*.test`, `*.spec`, `*.bench` and `*.test-support` files are left out; the list is at the top of `scripts/import-graph/scan.mjs`. An `import()` or `require()` with a computed module name is not checked.

### Shared renderer code

Core and engine each expose a version-locked `/internal` entry for sibling packages. The compiler reserves space using the same pixel metrics that vanilla uses to place marks. The renderer recomputes connector and map geometry during interaction with the same functions that produce the layout. Keep these entries as explicit named re-exports so registration, compilation and rendering share one implementation. The release workflow pins sibling dependencies to the same version.

Publishers can read the plot area, axes and map paths from compiled layouts and use the public annotation preview API for editing. See [migrating to v10](./migrating-v10.md) for the import audit. When changing exports, build all six packages and run `node scripts/verification/api/cli.mjs check`. Review each difference against the existing inventory and add the exact change and rationale to `scripts/verification/api/approved-changes.json`. Keep the original inventory intact for the release comparison.

## Separate authoring product

[OpenStudio](https://github.com/tryopendata/openstudio) is a separate browser application that consumes published core, engine and vanilla packages. It owns authoring controls, imports, project persistence, reference data, assets and GitHub Pages hosting. OpenChart owns the reusable spec, diagnostics, recommendations, identity, motion and rendering contracts. The library never imports application code or product dependencies. Library CI checks that boundary in source manifests and a bundled consumer.

## Compilation pipeline

The engine is the heart of the library. It takes a raw spec (plain JSON object) and produces a fully resolved layout object with computed positions, colors, and marks ready for rendering.

### Chart compilation

`validateSpec` returns the authored document in `spec` on success and a list of errors with JSON Pointers on failure. A validated chart may wrap rows in `data.values`, and descendants may inherit channels. Discriminator guards identify a family. They cannot validate an unknown payload. Use `compileChart` for the whole chart or layer. `inspectSpec` (`compile/inspect.ts`) runs the compiler's own flattening, breakpoint merge and expansion, then returns every leaf with [pointers to its authored sources](reference/layer-spec.md#inspect-a-document). The `compile` inspection helper returns a single normalized leaf and warns when a layer contains more.

```mermaid
graph LR
  subgraph Input
    A[ChartInput or LayerInput]
  end

  subgraph Compiler
    B[Validate authored input] --> C[Prepare observations per leaf]
  end

  subgraph Theme
    D[Resolve theme] --> E[Dark mode adapt]
  end

  subgraph Layout
    F[Compute legend] --> G[Compute dimensions]
    G --> H[Compute scales]
    H --> I[Compute axes]
    I --> J[Compute gridlines]
  end

  subgraph Marks
    K[Chart renderer] --> L[Compute marks]
    L --> EL[Compute endpoint labels]
    EL --> MB[Compute metric bar]
    MB --> SUP[Apply suppression truth table]
    SUP --> M[Compute annotations]
    M --> N[Compute tooltips]
    N --> O[Compute a11y]
  end

  subgraph Output
    P[ChartLayout]
  end

  A --> B
  C --> D
  E --> F
  O --> P

  style A fill:#4a6fa5,color:#fff
  style P fill:#4a6fa5,color:#fff
```

Step by step:

1. **Validate the input as written.** The generated rules check closed objects, types and allowed values. The compiler adds data and mark checks, migration guidance and spelling suggestions. Each error points to the original field with a JSON Pointer. The generic validator and the family compilers share these checks.
2. **Prepare observations.** Resolve inherited rows, transforms and channels, then merge the active breakpoint before expanding shorthand. The column analysis checks every authored override without running data transforms. Preparation executes the chosen pipeline once. It runs authored transforms first, derives bins and time units, ranks categories before splitting by series, and computes the inline measures in one grouped step. Normalized histograms divide by the total for each series in each panel. A second layout measurement uses the same prepared observations.
3. **Resolve theme**: Deep-merge authored layers with `mergeThemeConfig`, then resolve defaults into `ResolvedTheme`. Leaf themes override their parent and mount/compile options override the spec.
4. **Dark mode adapt**: If dark mode is active, transform colors (lighten backgrounds, adjust palette brightness, swap text colors).
5. **Measure the guides.** Color and size can have separate keys. A channel’s null legend removes just its own key. Figure `legend.show: false` removes both. Layers collect eligible entries before the figure applies row and symbol limits. A faceted figure omits a shared key for any channel with independent panel scales.
6. **Compute dimensions**: Account for chrome (title, subtitle, source, footer), legend, axis labels. Produce the chart area `Rect`.
7. **Compute scales.** Use numeric, temporal and categorical scales for the prepared fields. Layers combine domains and share the mapping to pixels, including the primary padding and band centers. Two leaves can keep separate y mappings or separate x mappings, with a second axis on the right or the top. Quantitative color and size domains use visible, transformed values across layers. Circle area and text height use separate size scales. A layer with multiple marks cannot also facet.
8. **Compute axes**: Generate tick positions, labels, and format strings from the scales. Responsive strategy controls label density.
9. **Compute gridlines**: Position gridlines aligned to y-axis ticks.
10. **Chart renderer**: Look up the registered renderer for the chart type. Compute mark positions (line paths, bar rects, arc segments, etc.).
11. **Compute endpoint labels**: For line/area charts with `layout.endpointLabels` enabled, place a chip+swatch label at each series' trailing point. A capped iterative sweep (`endpoint-labels/compute.ts`) resolves vertical overlaps and clamps to the chart edges so the tail label never falls off-canvas.
12. **Compute metric bar**: When `chrome.metrics` is set, lay out the chrome metric pills (label + value + delta) so the renderer can paint them above the chart area.
13. **Apply suppression truth table**: A single source of truth (`legend/suppression.ts`) decides what disappears for each hidden series — endpoint label, leader line, dot annotation, and series-anchored text annotations all consult the same table so legend toggles, `hiddenSeries`, and runtime hides never disagree.
14. **Compute annotations**: Resolve reference lines, ranges, and text callouts using the scales. Automatic placement follows priority/source order and scores leader crossings; compact thinning creates source-numbered rich notes. Resolved note bands participate in figure growth.
15. **Compute tooltips**: Build tooltip content descriptors keyed by mark ID.
16. **Compute accessibility.** Generate alt text, ARIA labels and a screen-reader table from the prepared observations. For layers, keep repeated rows within one series, remove duplicate overlays and preserve distinct measures without guessing how to join their rows.

The output is a `ChartLayout` with everything the renderer needs: positioned marks, resolved chrome, axes, gridlines, annotations, tooltips, accessibility metadata, and the resolved theme.

### Geographic label compilation

GeoMap place labels and callouts are optional. The compiler measures their complete text and fixed authored callout-note capacity before the single projection fit. `geo/labels.ts` builds stable candidates from explicit text channels and typed anchors. `geo/label-geometry.ts` captures projected components and holes through the same projection stream as feature paths, retaining only candidate geometry within a bounded vertex budget.

The portable `GeoMapLayout.labels` bundle contains measured text, projected geometry, obstacles, note slots and the initial overlay. It contains no DOM nodes or projection functions. The pure `resolveGeoOverlay` applies a camera affine transform, validates visible interior anchors and places labels deterministically. Camera settlement and export share this resolver; neither refits the topology.

The vanilla adapter paints constant-screen-size text in a sibling of the transformed camera group. During movement it projects accepted anchors and culls offscreen boxes; settlement recomputes placement. The separate inventory controller owns a hidden accessible list and an optional disclosure in a host-supplied container. It cannot reserve SVG space or change camera state. Framework wrappers forward the runtime option and reconcile container replacement without remounting.

### Table compilation

Tables follow a similar validate-normalize-theme pipeline, then run a different set of computations:

1. Column resolution (match columns to data, apply defaults)
2. Search filtering (if search is active)
3. Sorting (by active column and direction)
4. Pagination (slice to current page)
5. Cell formatting (number/date format strings)
6. Visual enhancement computation (heatmap scales, bar widths, sparkline data)

The output is a `TableLayout` with resolved columns, formatted rows, cell styles, pagination state, and sort state.

### Graph compilation

Graphs follow the same validate-normalize-theme pipeline as charts, then run a different set of computations:

1. Node visual resolution (size, color from encoding with optional explicit scale, label text)
2. Community assignment (grouping nodes by clustering field for spatial layout)
3. Community coloring (only when no `nodeColor` encoding is set; encoding takes precedence)
4. Edge visual resolution (width, color, style)
5. Simulation config (charge strength, link distance, clustering parameters)
6. Legend, tooltips, and a11y metadata

The key difference from charts: the engine output does **not** include x/y positions. Node positioning is handled by a force simulation running in a web worker inside the vanilla adapter. The engine resolves visual properties and simulation parameters, then the adapter runs the physics at runtime.

The output is a `GraphCompilation` with resolved nodes, edges, simulation config, legend, tooltip descriptors, and the resolved theme. The vanilla adapter creates a canvas element and an animation loop driven by simulation ticks.

### Graph renderer registry

`createGraph()` builds a shared shell (the `.oc-graph-wrapper`, the chrome band, the legend slot, the tooltip manager, and the resize wiring; `packages/vanilla/src/graph/shell.ts`) and then dispatches on `compilation.numDimensions`. 2D is built in and mounts a `<canvas>` into the shell. 3D is registered from the `@opendata-ai/openchart-vanilla/graph-3d` subpath, which calls `registerGraphRenderer(3, factory)` as an import side effect (`packages/vanilla/src/graph/renderer-registry.ts`). The subpath exists so three.js, `3d-force-graph` and `three-spritetext` stay optional peers and never enter the default bundle. `createGraph()` deliberately does not dynamically import the renderer: mount is synchronous because every framework wrapper assumes it is, so a `dimensions: 3` spec mounted without the import throws with the import line in the message. The renderer is chosen once, at mount, so a dimension change is a wrapper remount rather than an `update()`.

Graphs use a separate compilation function (`compileGraph`) rather than the chart registry. The chart registry handles the mark types that all share the same scale/axis/mark pipeline. Graphs have fundamentally different input (nodes + edges instead of rows + encoding) and output (simulation config instead of positioned marks), so they get their own path.

## Why headless

The engine knows nothing about the DOM, React, or any rendering target. This is intentional:

- **SSR**: The engine runs in Node.js. `renderStaticSVG()` from `@opendata-ai/openchart-vanilla/static` generates standalone SVG strings with a per-call element tree and ID scope; it needs no DOM shim. See [static rendering](static-rendering.md).
- **Testing**: Engine output is pure data. Test chart layout math without a browser.
- **Multiple renderers**: The same spec and layout can be rendered by the vanilla SVG adapter, the React wrapper, the Vue wrapper, the Svelte wrapper, or a hypothetical Canvas/WebGL renderer.
- **LLM generation**: Specs are plain JSON. An LLM writes data, the engine does the math, an adapter renders. A JSON Schema for the full spec is published from core's `./schema` subpath (with `additionalProperties: false`, so hallucinated fields and unknown marks are rejected when the schema constrains a model's tool output), and a `llms.txt` summary ships at the repo root. Both are generated from the TS spec types, and a CI check fails the build if either drifts from the types.

The boundary between "compute" and "render" is the layout type. Everything before it is engine territory. Everything after is adapter territory.

## Compile warnings

Each invocation owns a warning scope. Preparation, layout and playback keep the warning code, authored path, leaf and occurrence together until delivery. Repeated passes over one observation report it once. A second field, leaf or series can produce the same message independently. The next invocation starts fresh even if the caller reuses its logger.

Callbacks still receive strings. The engine uses `console.warn` when no callback is supplied. The deprecated tile map `valueFormat` alias warns once per callback. Returned warning arrays remain local to the operation. Validation errors and design diagnostics have separate channels.

## Interaction layers

A few features add runtime interactivity on top of a rendered chart. These live in the vanilla adapter (not the engine, which stays headless) and are wired through `mount.ts` with a create/update/destroy lifecycle that mirrors the chart itself:

- **seriesSearch**: a "find your series" search box over a dense multi-series line chart. Matching series highlight, the rest mute.
- **youDrawIt**: an NYT-style draw-then-reveal. The reader draws their guess for the hidden portion of a line, then reveals the real data. Reports the drawn values in data coordinates via an `onReveal` callback.
- **scrollytelling story API**: a separate vanilla subpath export (`@opendata-ai/openchart-vanilla/story`) that drives a chart through a sequence of narrative steps, each a cumulative patch on a base spec, with camera moves and morph/crossfade transitions between steps. Kept out of the main bundle so charts that don't need it don't pay for it.

Because these are adapter-level, all three framework wrappers inherit them through vanilla. Where two interaction layers would conflict (for example youDrawIt and edit mode), the adapter resolves the conflict explicitly at mount time and warns once.

### Why three framework packages?

React, Vue, and Svelte all wrap the same vanilla adapter. The framework packages are thin: they manage lifecycle (mount, update, destroy), wire up reactivity, and provide framework-idiomatic APIs (React hooks, Vue composables, Svelte actions). The rendering logic lives entirely in vanilla. If vanilla gets a new feature, all three frameworks get it automatically.

## Chart registry pattern

The compiler selects a renderer key after expanding shorthand. `engine/src/charts/builtin.ts` lists the immutable defaults. `registry.ts` looks up the newest live override first. Each registration returns a disposer for that call alone. Clearing overrides leaves every built-in available. An unknown key from the compiler is an invariant failure. The registry belongs to the engine module instance, so avoid per-request overrides in a shared server process. See the [dispatch table](../packages/engine/README.md).

```mermaid
graph TB
  C["bar, line, scatter and other chart modules"] -->|"export renderers"| B["charts/builtin.ts"]
  B -->|"builtinRenderers"| E[Registry Map]

  F["compileChart()"] -->|"requireChartRenderer(key)"| E

  style E fill:#4a6fa5,color:#fff
```

This decouples chart-type logic from the compile pipeline. Adding a new chart type means creating a directory under `charts/`, exporting its renderer, and adding it to `builtinRenderers` in `charts/builtin.ts`. The compile pipeline doesn't change.

## Import-time purity

Every package entry is free of import-time side effects, which is what lets a consumer import one visualization type and ship only that type (see [bundle size](bundle-size.md)). Entry points can share chunks. Bundlers keep top-level statements whose purity they cannot establish. Three rules follow. A module-level constant built by a call carries `/* @__PURE__ */`, or sits inside an annotated IIFE when it needs more than one statement. Registries are literal tables or install lazily; nothing registers itself on import. Each specialized compile entry (`compileSankey`, `compileTable`, `compileGraph` and the rest) checks the authored input with `assertAuthoredKind()` and passes the prepared input to `normalizeCheckedKind()` with its own `SpecKind` (`engine/src/compiler/kind.ts`), so it references only its own validator and normalizer, never the generic `validateSpec()` that knows every type. Chart preparation uses `assertChartInput()` and `normalizeCheckedChart()` in `engine/src/compiler/chart-kind.ts`. It shares validation order with the generic compiler while importing only chart and layer rules.

`bun run check:tree-shaking` (`scripts/check-tree-shaking.mjs`, run in CI) enforces this: a bare import of each entry may leave at most 1 kB of the package's own code behind, each single-import bundle has a size budget, and a non-chart bundle fails if chart renderers or another type's compiler appear in it.

Each chart renderer receives `(spec, scales, chartArea, strategy)` and returns `Mark[]`. A `Mark` is a discriminated union (line marks, rect marks, arc marks, point marks, text marks, rule marks) with all positions and colors computed. Higher-level marks compose from these primitives rather than inventing new geometry: for example, `parliament` (a hemicycle seat chart) emits point marks for the seats, a rule mark for the majority line, and text marks for labels; `waffle` emits a grid of rects.

Two mark types never reach a renderer at all. `histogram` and `density` are spec sugar: `expandSpecSugar` rewrites them into the canonical Vega-Lite form (a bar over a bin plus a count aggregate, and an area over a density transform) before validation, so the dispatch, the encoding rules, and the transition gate all see the underlying mark. One code path, two spellings.

Some marks are axisless: arc, waffle, calendar, and parliament compute their own internal geometry and have no positional x/y scales, axes, or gridlines. The single predicate `isAxislessMark()` gates the axis/gridline/dimension code paths for all of them, so the pipeline skips axis space and tick computation uniformly rather than special-casing each mark.

## Table pipeline

Tables use a different pattern. Instead of a registry, the table compiler directly orchestrates the column resolution, sort/search/pagination, and cell enhancement pipeline. Cell types are a discriminated union on `cellType` (text, heatmap, bar, sparkline, image, flag, category).

Visual features are computed per-column based on the column config: heatmap builds a color scale from the column's numeric values, bar computes widths relative to a max value, sparkline extracts array data from a related field.

## Rendering strategy

The vanilla adapter compiles a candidate layout before committing an update. Rejected chart, graph, map, tile map, bar list, Sankey, race and table specifications leave the last valid view and its interactions usable. Cartesian charts reconcile compatible SVG scenes by stable mark keys; incompatible scenes and specialized renderers rebuild from their compiled layouts. This keeps the engine independent of DOM lifetime.

A chart keeps a private copy of its accepted inputs. While the caller's rows are unchanged, the reader can still use their original references to distinguish duplicate keys. When an in-place edit fails, the mount detaches affected rows. Readers recognize the saved copies as the same data revision, so a resize keeps the existing pins and CSV uses the accepted values.

React, Vue and Svelte pass the current props to `createMountBinding`. It compares them with a snapshot of the accepted inputs. A change to the spec and appearance travels in one update. A theme change alone restyles the instance. Changing a structural option such as the chart renderer requires a replacement, so the binding checks a new draft before teardown and carries forward the entrance state. For a sequenced chart, the binding checks the companion with its base before replacing either. A refused family switch retains both. A rejected draft remains on hold while callbacks and subsequent theme changes reach the accepted view.

`composeMountTheme` checks the provider and component separately. A malformed component leaf leaves a valid provider value intact. The mounted view reports the issue with its original path after accepting the layout. React's optional `onInvalidSpec` handles spec rejection in place. Without it, the error follows React's error boundary behavior. Vue and Svelte use their native error channels.

Line and area geometry can morph when point identity and path topology permit it. Paths with missing-observation breaks use an opacity crossfade of the canonical paths, including interrupted updates, so motion never connects absent evidence. Entrance completion releases the resize gate and replays any deferred resize. Motion is on by default for every spec type (`animation: false` opts out): the engine resolves an omitted `animation` to the default config, and entrances play when the chart is first seen rather than at mount. A resize cancels an in-flight update tween and snaps.

Scatter charts past a point-count threshold (or mounted with the `renderer: 'canvas'` option) render their dots on a `<canvas>` instead (see [canvas mark mode](reference/marks.md#canvas-mark-mode)). The canvas is a sibling inserted *before* the SVG and painting the background, gridlines and marks; the SVG keeps axes, trendline, annotations and chrome. The engine only records the decision as `ChartLayout.markRenderMode` -- the renderer keys strictly on its own `canvasMarks` option, so any caller that omits it (SSR, exports) gets a complete SVG regardless of what the layout says.

For tables, it creates HTML elements (table, thead, tbody, etc.) with interactivity wired up: sort headers, search input, pagination controls, keyboard navigation. Logical row/column focus survives rebuilds; typed row keys prevent collisions between `1` and `"1"`. Duplicate or missing authored keys receive revision-local identifiers and a warning. DOM row IDs are opaque implementation details.

Maps, tile maps, bar lists and Sankey diagrams share mark keyboard navigation. Arrows inspect marks, Enter/Space invoke existing activation callbacks, Escape dismisses inspection and Tab follows the page's native focus order. Focus restores by mark identity after a rebuild, with a chart-root fallback for removed or ambiguous marks. Tooltip visibility is independent from callback wiring. Tables leave nested links and disclosure controls in charge of their own keys.

Static chart exports render the terminal layout rather than serializing hover or in-flight geometry. Map exports retain the current camera, authored focus and zoom viewport clipping. Font embedding resolves inline styles before presentation attributes and inherits font declarations for text spans, including detached export scenes. Table CSV exports use all filtered/sorted rows, independently of the displayed page.

Both adapters use `ResizeObserver` to detect container size changes and trigger recompilation at the new dimensions; every mount takes `autoResize: false` to opt out. The responsive system uses breakpoints to adjust layout strategy (label density, legend position, annotation placement).

### Timed chart sequences

A `SequenceSpec` accompanies one SVG line chart. Core checks its absolute intervals and evaluates the easing once per sample. The engine prepares the chart at the requested dimensions and resolves every destination independently from that base. Each destination retains the paths that cross its plot boundary. Only observations inside the current window contribute to inspection, accessible tables and endpoint values. A point annotation binds to exactly one of those observations.

The optional vanilla `/sequence` entry creates a binding. The chart stages a candidate against the measured viewport before replacing a working session. A resize or theme change rebinds the session at its current time. A failed proposal leaves the last good view available and reports the authored path. A chart with period playback already has a clock and cannot accept a sequence.

The player installs a settled layout during a hold. During a transition it prepares a source and destination SVG, binds their marks once and paints the requested progress synchronously. Only the player schedules frames. CSS handles the note’s local scale and offset using sampled variables so a seek can stop partway through a reveal. Readers resume at the next settled view. The controller’s `exportSVG(id)` and the static entry’s `renderSequenceStepSVG` draw a prepared destination without moving the clock. Ordinary chart exports use the base.

### Update flow

```mermaid
sequenceDiagram
  participant User
  participant React as Chart component
  participant Vanilla as createChart()
  participant Engine as compileChart()
  participant DOM as SVG element

  User->>React: spec change
  React->>Vanilla: chart.update(spec)
  Vanilla->>Engine: compileChart(spec, options)
  Engine-->>Vanilla: ChartLayout
  Vanilla->>DOM: Reconcile compatible scene or replace specialized view
  Vanilla->>DOM: Restore valid focus and wire interactions
```

## Annotation editing and figure ownership

The engine owns resolved annotation geometry and frozen edit contexts. Vanilla
previews gestures from that geometry and emits one `EditTransaction` through
`onEdit` at commit. Core's `applyEditTransaction` validates all operations before
returning a new spec and inverse; cancelled gestures emit nothing. Internal
gesture payloads are not public editing APIs. Framework wrappers forward the
same transaction contract.

Omitted `chromeLayout` grows only the note band, by the notes actually drawn, so a
chart that folds no callout keeps its height. Edit mode passes `stableNoteBand`,
which reserves every text annotation's note lines up front so a gesture never
resizes the figure. `subtract` preserves exact outer
height and always reserves; `grow` keeps the full plot budget and adds all chrome. Layers and facets
report `chrome.grownHeight` once, and mounts consume final `dimensions.height`
without double counting. Notes preserve source identity across thinning and
facet instances. Their linked marker emphasis is transient renderer state.

## Theme resolution

A theme is resolved once per scope from every source, in a fixed order from lowest to highest priority: built-in defaults, publisher defaults, the spec's `theme`, the nearest provider, and component props or mount options.

1. **Publisher defaults** (`readHostTheme()` in `vanilla/src/theme/host.ts`): Before measuring, a browser mount reads the public `--oc-*` roles from its host element's cascade, resolves them with isolated probes (lengths to px, colors to concrete sRGB) and keeps only valid values as a sparse `HostThemeDefaults` snapshot. Invalid values are left out and reported as `theme.invalid-override` at `/hostTheme/<name>`. Servers pass the same snapshot as the `hostTheme` compile option. It never enters the spec.
2. **Authored composition** (`ThemeConfig`, `mergeThemeConfig`): Adapters merge provider and component themes; the engine merges them over the spec theme. Each source is checked before merging: a bad spec theme fails validation, a bad option leaf falls back. Arrays and TokenValues are atomic; null replaces. In a layer, the root scope (chrome, axes, legend) uses the layer theme, falling back to the first leaf's theme when the layer has none; each leaf's marks use the leaf theme merged over the layer theme.
3. **Resolution** (`resolveCompileTheme()` in `engine/src/compile/theme-sources.ts`, `resolveSources()` in `core/src/theme/resolution/pipeline.ts`): Starts from the mode's base (`darkBase()` swaps in the dark palette and dark defaults), lays the host snapshot and then the authored layers over it, and derives neutral ink, ramps and dependent roles from the final values. Authored chrome sizes beat general sizes, and either beats a host size; an authored palette alone supplies the fills. The default headline face is added only while no source sets a family. `resolveTheme()` and `adaptTheme()` remain as entry points over the same role logic.

The default theme uses a Schibsted Grotesk 700 headline over Inter body text, a 15px subtitle, 13px ticks, 12px small text, 20px padding, 16px/12px chrome gaps, and a blue-led categorical palette checked by `scripts/verification/live/check-publication.mjs`. Background remains transparent. `clarity` is deprecated and retains only its remaining colors; `legacyEditorial` provides v8 typography. The public `Theme` alias and empty `editorial` preset are removed.

The layout carries the resolved theme, and paint, legends, tooltips, focus and export all read from it. Live mounts write it as private `--_oc-*` properties on their own roots, tooltips and controls, never as public `--oc-*` properties, so page styles stay inputs. A per-document registry (`vanilla/src/theme/observers/`) watches attribute changes on each host's ancestor chain, font loads and the color scheme, batches them to one sample per frame and restyles only mounts whose inputs changed; `refreshTheme()` samples on demand. Exports serialize the committed theme, so detached files need no page CSS.

## Accessibility

The engine generates accessibility metadata as part of compilation:

- **Alt text**: Auto-generated description of the chart (type, data summary, encoding).
- **Data table fallback**: A screen-reader-only HTML table with the chart's data.
- **ARIA labels**: Role, roledescription, and label attributes for the SVG container.
- **Keyboard navigation**: Arrow keys navigate between marks. Enter/Space shows tooltip. Escape hides it. In edit mode (`interaction: 'edit'`) arrows nudge the selected annotation instead.

The vanilla adapter creates a visually-hidden data table alongside the SVG, and wires keyboard event handlers on the container. React components inherit this through the vanilla adapter.
