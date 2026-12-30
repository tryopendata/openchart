# Test map

Where every test lives and what runs it. Find a feature in "Find tests by feature", open the folders it names, then search inside them by the behavior's visible text or the function name. To add a test, put it in the folder that already covers the feature, at the layer `.claude/rules/testing.md` picks.

`scripts/__tests__/test-layout.test.mjs` keeps this page true. It runs in `bun run test:scripts` and fails when:

- a folder holds tests and is missing from "Every folder", or a listed folder holds none;
- no runner runs a test file, two runners run it, or the one that runs it is not the one its folder and suffix call for (below, under "How files are laid out"), such as a `*.node.test.ts` file collected by vanilla's happy-dom project;
- a runner runs a file outside the tree this page covers, a runner that runs tests is missing from "Runners", or a listed runner runs none;
- a test or `*.test-support.*` file is over 800 lines;
- two test files in one package share a name, unless each is named for a module beside it (`charts/bar/__tests__/compute.test.ts` and `charts/line/__tests__/compute.test.ts` cover `charts/bar/compute.ts` and `charts/line/compute.ts`);
- a test is a sidecar named for when its cases were found (`*-regressions`, `*-review`);
- a `*.test-support.*` file sits in a folder that holds no tests.

It reads the filesystem, not git, so it sees new files before they are added and also runs in a synced copy without `.git` or `.claude`. It asks each runner which files it runs, without running them: `vitest list --filesOnly` for the root projects, vanilla's static config and the two site configs, `playwright test --list` for the root and the site (the site with `E2E_SHARD=1/1`, so a spec counts only if CI's shards pick it up), and the `node --test` files of `test:scripts` and `make -n deploy-check`. Playwright projects that share a folder are one runner, named for the folder. Run `bun install` first and put `make` on PATH. Discovery works without a build or browser installation and adds a few seconds to `test:scripts`. It skips `node_modules`, build output (`dist`, `build`, `coverage`, Playwright reports), dot folders other than `examples/.ladle` (the svelte build copies its tests into `packages/svelte/.svelte-kit`), and ignored scratch output (`examples/tmp`, `.site-probe-*`).

## How files are laid out

- In `packages/*/src` a test sits in the `__tests__` folder beside the code it covers (`engine/src/legend/__tests__` covers `engine/src/legend`), named for the module or the behavior. A few sit directly beside their module (`vanilla/src/graph/shell.test.ts`).
- In `site/src` a test sits beside its module or component. `site/tests` holds the acceptance tests over the built `dist/`. `site/e2e` and the folders under root `e2e` hold only Playwright specs; each root `e2e` folder is one Playwright project's `testDir`.
- `scripts/__tests__` holds the repo checks run with `node --test`: package exports, consumers, schemas, the release script and this layout check.
- No file is over 800 lines. A feature with more cases has several files that share its name as a prefix, one per group of behaviors: `map-lines-transition`, `map-lines-transition-paint`, `map-lines-transition-zoom`. Search for the prefix to see them all.
- Setup that several of a feature's files share is in `<feature>.test-support.ts` beside them.
- There are no `*-regressions` or `*-review` files. A case found in review goes in the file for the behavior it covers.

Suffixes say how a file runs. `*.test.ts(x)` is Vitest: Node in core and engine, happy-dom in vanilla, the adapters, examples and site. `*.node.test.ts` is Vitest in Node in vanilla, and so is vanilla's `__tests__/site-contract.test.ts`. `*.dist.test.ts` tests vanilla's built `dist/` (`bun run build` first). `*.spec.ts` is Playwright. `*.test.mjs` is `node --test`.

## Runners

| Runner | Command | Files | CI |
| --- | --- | --- | --- |
| `core` | `bun run test` | `packages/core/src/**/*.test.ts` | ci.yml |
| `engine` | `bun run test` | `packages/engine/src/**/*.test.ts` | ci.yml |
| `vanilla` | `bun run test` | `packages/vanilla/src/**/*.test.ts` except `*.node`, `*.dist` and `site-contract` | ci.yml |
| `vanilla-node` | `bun run test` | `packages/vanilla/src/**/*.node.test.ts`, `site-contract.test.ts` | ci.yml |
| `vanilla-static` | `bun run build && bun run test:static` | `packages/vanilla/src/**/*.dist.test.ts` | ci.yml |
| `react` | `bun run test` | `packages/react/src/**/*.test.{ts,tsx}` | ci.yml |
| `svelte` | `bun run test` | `packages/svelte/src/**/*.test.ts` | ci.yml |
| `vue` | `bun run test` | `packages/vue/src/**/*.test.ts` | ci.yml |
| `examples` | `bun run test` | `examples/src/**/*.test.ts`, `examples/.ladle/**/*.test.ts` | ci.yml |
| `scripts` | `bun run test:scripts` | `scripts/__tests__/*.test.mjs` (not nested folders) | ci.yml |
| `playwright a11y` | `bunx playwright test --project=a11y` | `e2e/a11y` | ci.yml |
| `playwright invariants` | `bun run test:invariants` | `e2e/invariants`, at desktop, Pixel 7, 360px Chromium and iPhone WebKit | ci.yml, except WebKit |
| `playwright annotation-invariants` | `--project=annotation-invariants --project=annotation-invariants-webkit` | `e2e/annotation-invariants` | manual |
| `playwright chart-map-design` | `--project=chart-map-design --project=chart-map-design-webkit` | `e2e/chart-map-design` | manual |
| `playwright motion` | `--project=motion --project=motion-webkit` | `e2e/motion` | manual |
| `playwright gif` | `--project=gif` | `e2e/gif` | manual |
| `playwright perf` | `bun run test:perf` | `e2e/perf` | manual |
| `playwright visual` | `bun run test:visual` | `e2e/visual/stories.spec.ts`, `stories-mobile.spec.ts` | manual (`visual-regression.md`) |
| `site unit` | `cd site && make test` | `site/src/**/*.test.{ts,tsx}` | site.yml |
| `site build` | `cd site && make build` | `site/tests/**/*.test.ts`, over the built `dist/` | site.yml |
| `site deploy` | `cd site && make deploy-check` | `site/tests/deploy.test.mjs` | site.yml |
| `site browser` | `cd site && make e2e` | `site/e2e/*.spec.ts` (CI shards only top-level specs) | site.yml, four shards |

## Find tests by feature

For the v10 authoring contract, run `bun run test -- regional-totals inline-measures inline-grouping transform-ranking effective-positions shared-coordinates guide-visibility renderer-lifetime`. The shared literals in `scripts/verification/consumers/fixtures/authored-inputs.mts` run through schema and runtime checks in `scripts/__tests__/authored-schema.test.mjs` and installed declarations in `scripts/__tests__/packed-consumers.test.mjs`. The latter also checks registration and disposal through all three framework entry points.

| Feature | Unit | Rendered (happy-dom) | Browser | Build and packages |
| --- | --- | --- | --- | --- |
| Spec validation and diagnostics | `packages/engine/src/compiler`, `packages/engine/src/compiler/validation`, `packages/engine/src/compiler/authored`, `packages/engine/src/design` | `packages/vanilla/src/__tests__` (`strict-update`, `specialized-authored-mistakes`, `mount-on-warn`) | | `scripts/__tests__` (`authored-schema`, `rule-generation`) |
| Compiling charts and layers | `packages/engine/src/__tests__` (`compile-*`, `layout-*`, `dimensions*`), `packages/engine/src/compile`, `packages/engine/src/layout` | `packages/vanilla/src/__tests__` (`svg-renderer*`, `static*`) | `e2e/invariants` | |
| Bar, column, line, area, pie and other marks | `packages/engine/src/charts/*`, `packages/engine/src/data` | `packages/vanilla/src/__tests__` (`stack-reveal`, `total-label*`) | `e2e/invariants` (`pie-labels`, `rendered-invariants`) | |
| Axes and ticks | `packages/engine/src/__tests__` (`axes`, `axis-*`, `scales`), `packages/engine/src/layout` | `packages/vanilla/src/__tests__` (`svg-renderer-axes`) | `e2e/invariants` | |
| Legends | `packages/engine/src/legend`, `packages/engine/src/__tests__` (`legend`, `dimensions-legend`), `packages/engine/src/geo` (`legend-*`) | `packages/vanilla/src/__tests__` (`continuous-legend`, `known-bugs-render`) | `e2e/invariants` (`known-bugs`) | |
| Annotations and edit mode | `packages/engine/src/annotations`, `packages/engine/src/__tests__` (`annotation-*`) | `packages/vanilla/src/__tests__` (`annotation-*`, `edit-*`, `placement*`, `deferred-*`) | `e2e/annotation-invariants`, `e2e/a11y` (`placement-click`) | |
| Endpoint labels | `packages/engine/src/endpoint-labels` | `packages/vanilla/src/__tests__` (`endpoint-*`) | | |
| Chrome: titles, notes, logos | `packages/core/src/layout`, `packages/engine/src/__tests__` (`chrome-economy`, `compile-footnotes`) | `packages/vanilla/src/__tests__` (`chrome-*`, `svg-renderer-chrome`) | `e2e/invariants` (`chrome-*`) | |
| Themes, palettes and tokens | `packages/core/src/theme`, `packages/core/src/colors`, `packages/core/src/styles`, `packages/engine/src/__tests__` (`theme-*`) | `packages/vanilla/src/theme`, `packages/vanilla/src/__tests__` (`set-theme*`, `theme-*`, `publisher-*`) | `e2e/invariants` (`publisher-*`, `set-theme`) | `scripts/__tests__` (`theme-*`, `token-payload`) |
| Entrance motion and transitions | `packages/core/src/motion`, `packages/engine/src/compiler` (`animation*`) | `packages/vanilla/src/__tests__` (`animation*`, `entrance-*`, `transition*`), `packages/vanilla/src/transition`, `packages/vanilla/src/motion` | `e2e/motion`, `e2e/a11y` (`reduced-motion`) | `scripts/__tests__` (`motion-payload`) |
| Maps | `packages/engine/src/geo`, `packages/engine/src/playback` (`map-*`) | `packages/vanilla/src/__tests__` (`map*`, `static-map-*`) | `e2e/chart-map-design` | |
| Tables | `packages/engine/src/tables` | `packages/vanilla/src/__tests__` (`table-*`, `static-table`) | `e2e/invariants` (`table-*`) | |
| Graphs | `packages/engine/src/graphs` | `packages/vanilla/src/graph`, `packages/vanilla/src/graph-3d` | `e2e/invariants` (`graph-*`) | |
| Sankey, tile map and bar list | `packages/engine/src/sankey`, `packages/engine/src/tilemap`, `packages/engine/src/barlist` | `packages/vanilla/src/__tests__` (`sankey*`, `tilemap*`, `barlist-*`) | | |
| Race, playback and sequences | `packages/engine/src/race`, `packages/engine/src/playback`, `packages/engine/src/sequence` | `packages/vanilla/src/race`, `packages/vanilla/src/playback`, `packages/vanilla/src/sequence`, `packages/vanilla/src/story` | `e2e/motion` (`sequence`), `e2e/a11y` (`sequence-keyboard`) | `scripts/__tests__` (`sequence-package`) |
| Accessibility and alt text | `packages/core/src/accessibility`, `packages/engine/src/__tests__` (`locale-accessibility-values`) | `packages/vanilla/src/a11y`, `packages/vanilla/src/__tests__` (`a11y-*`, `selection-a11y`, `keyboard-nav`) | `e2e/a11y` | |
| Export: SVG, PNG and GIF | | `packages/vanilla/src/__tests__` (`export*`, `static-png*`, `gif-encode`) | `e2e/gif`, `e2e/perf` (`canvas-export`) | `packages/vanilla/src/__tests__` (`*.dist.test.ts`) |
| Canvas marks | | `packages/vanilla/src/scatter-canvas`, `packages/vanilla/src/__tests__` (`canvas-*`) | `e2e/perf`, `e2e/invariants` (`canvas-alpha-parity`) | |
| React, Vue and Svelte wrappers | | `packages/react/src/__tests__`, `packages/vue/src/__tests__`, `packages/svelte/src/__tests__` | | `scripts/__tests__` (`consumer-libs`, `svelte-package`, `packed-consumers`) |
| Locale and number formats | `packages/core/src/locale`, `packages/engine/src/format`, `packages/engine/src/__tests__` (`locale-*`) | `packages/vanilla/src/__tests__` (`locale-*`) | | |
| Migration from earlier majors | `packages/engine/src/migration`, `packages/engine/src/__tests__` (`migrate-spec-*`) | `examples/src/__tests__` (`migration-*`) | `e2e/invariants` (`migration-recipe`) | `scripts/__tests__` (`migration-v9`, `import-migration`) |
| Visual baselines | | | `e2e/visual` | |
| Public API, bundles and release | | | | `scripts/__tests__` (`public-api`, `subpaths`, `*-boundaries`, `import-graph`, `mixed-consumer`, `release`) |
| Site pages, demos and playground | `site/src/lib`, `site/src/scripts`, `site/src/scripts/playground` | `site/src/components/*`, `site/src/demos/*` | `site/e2e` | `site/tests` |

## Every folder

### packages/core (Node)

| Folder | Covers |
| --- | --- |
| `packages/core/src/accessibility/__tests__` | Alt text, its locale forms, and ARIA labels. |
| `packages/core/src/colors/__tests__` | Palettes, contrast, colorblind simulation and palette accessibility. |
| `packages/core/src/helpers/__tests__` | Deep merge, JSON pointers, edit transactions and spec builders. |
| `packages/core/src/labels/__tests__` | Label collision detection. |
| `packages/core/src/layout/__tests__` | Chrome layout (title, subtitle, notes, logo, attribution), empty and themed chrome, legacy geometry and text measurement. |
| `packages/core/src/locale/__tests__` | Number and date formats, locale definitions, the tag cache and supported locales. |
| `packages/core/src/motion/__tests__` | Entrance choreography, curves, pacing, stagger, sweep, sampling and sequence time. |
| `packages/core/src/responsive/__tests__` | Breakpoints and responsive metrics. |
| `packages/core/src/schema/__tests__` | The JSON schema, the sequence schema and the generated artifacts. |
| `packages/core/src/styles/__tests__` | Reduced-motion selectors and token-to-theme parity in the CSS partials. |
| `packages/core/src/theme/__tests__` | Theme defaults, presets, resolution, scope modes and sources, dark mode, muted colors, ramps and palette modes, and v9 contracts. |
| `packages/core/src/theme/validation/__tests__` | Theme override and host-default validation. |
| `packages/core/src/types/__tests__` | Encoding, gradient and spec types. |

### packages/engine (Node)

| Folder | Covers |
| --- | --- |
| `packages/engine/src/__tests__` | Cross-cutting compile behavior: `compile-*` entry points, layers and facets, axes and ticks (`axes`, `axis-*`), dimensions, legends, layout invariants and fuzzing, spec sugar and immutability, theme precedence, locale surfaces (`locale-*`), migration (`migrate-spec-*`), keyed snapshots and `known-bugs` expected failures. |
| `packages/engine/src/annotations/__tests__` | Annotation compute, placement and its fuzzing, collisions, connectors, ranges, reference lines, rich text, thinning and responsive hiding. |
| `packages/engine/src/barlist/__tests__` | Compiling bar lists, including static output. |
| `packages/engine/src/charts/__tests__` | The chart registry, post-processing, knockout colors and shared utilities. |
| `packages/engine/src/charts/_shared` | Mark metadata, beside its module. |
| `packages/engine/src/charts/_shared/__tests__` | Density and highlight filters. |
| `packages/engine/src/charts/bar/__tests__` | Bar marks: compute, stacking, mirror layout, value labels (`label*`, `bar-label-rows`), capacity, ranking, gradients and theme fonts, arrangement (`bar-arrangement`) |
| `packages/engine/src/charts/beeswarm/__tests__` | Beeswarm compute and dodge. |
| `packages/engine/src/charts/binned-bar/__tests__` | Binned bar compute. |
| `packages/engine/src/charts/calendar/__tests__` | Calendar compute. |
| `packages/engine/src/charts/column/__tests__` | Column compute, labels and label fit. |
| `packages/engine/src/charts/dot/__tests__` | Dot compute and labels. |
| `packages/engine/src/charts/errorbar/__tests__` | Error bar compute. |
| `packages/engine/src/charts/line/__tests__` | Line and area marks: compute, curves, highlights, overlap fill, density areas, isolated points and strokes. |
| `packages/engine/src/charts/parliament/__tests__` | Parliament compute. |
| `packages/engine/src/charts/pie/__tests__` | Pie compute, radii and slice labels. |
| `packages/engine/src/charts/range/__tests__` | Range compute. |
| `packages/engine/src/charts/rect/__tests__` | Rect marks and publication heatmaps. |
| `packages/engine/src/charts/scatter/__tests__` | Scatter compute, publication points and trend lines. |
| `packages/engine/src/charts/text/__tests__` | Text marks. |
| `packages/engine/src/charts/tick/__tests__` | Tick marks. |
| `packages/engine/src/charts/waffle/__tests__` | Waffle compute. |
| `packages/engine/src/compile/__tests__` | Compile stages: color and size scales, facets, layered facets, fill patterns, headless paint, shared axis domains, series summaries, playback warnings, unplaced annotations and document inspection (`inspect*`). |
| `packages/engine/src/compiler/__tests__` | Normalizing and validating specs (`validate-*`), effective encodings, keys and kinds, mark options, animation resolution and authored-rule parity. |
| `packages/engine/src/compiler/authored/__tests__` | Authored rule kinds and unions. |
| `packages/engine/src/compiler/validation/__tests__` | Validation of colors, CSS text, image URLs, time, mirror, race and playback options, theme ramps and map label ids. |
| `packages/engine/src/data/__tests__` | Area stack order and date-only values. |
| `packages/engine/src/design/__tests__` | Design diagnostics: annotations, domains, stacked areas and reader slices. |
| `packages/engine/src/endpoint-labels/__tests__` | Endpoint labels: compute, placement, fit budget, affixes, precision, muted names and sources. |
| `packages/engine/src/format/__tests__` | Field formats. |
| `packages/engine/src/generation/__tests__` | Compact schemas for model output: requests, decoding, encoding and provider limits. |
| `packages/engine/src/geo/__tests__` | Map compile: projections and views, joins, color scales and domains, legends (`legend-*`, `lines-legend*`), labels, flow lines (`lines-*`), points and shapes, insets, territories and GeoJSON. |
| `packages/engine/src/graphs/__tests__` | Graph compile, encoding, communities, resolvers and publication edges. |
| `packages/engine/src/layout/__tests__` | Scales and domains, axis defaults, category fit, tick steps, budgets, metrics and the locale and chrome theme sweeps. |
| `packages/engine/src/legend/__tests__` | Legend kinds: continuous, size, line size, quantize classes, redundancy and suppression. |
| `packages/engine/src/migration/__tests__` | Spec migration: area order, curve arrows, v8 styling, race timing and circle marks. |
| `packages/engine/src/paint/__tests__` | Paint normalization. |
| `packages/engine/src/playback/__tests__` | Chart and map playback: frames, periods, interpolation, trails, overlays, tooltips, validation and errors. |
| `packages/engine/src/race/__tests__` | Race preparation, normalization, layouts (bar, line, table), timing, ranks, ticks, colors and accessibility. |
| `packages/engine/src/sankey/__tests__` | Sankey compile, layout, node sort and labels, overrides and publication links. |
| `packages/engine/src/sequence/__tests__` | Sequence grammar, validation, targets, annotations, fit, paint and rates. |
| `packages/engine/src/tables/__tests__` | Table compile: cells, sorting, search, pagination, heatmaps, bar columns, sparklines and design. |
| `packages/engine/src/tilemap/__tests__` | Tile map compile and publication tiles. |
| `packages/engine/src/tooltips/__tests__` | Tooltip descriptors, semantic fields and axis affixes. |
| `packages/engine/src/transforms/__tests__` | Data transforms: aggregate, bin, calculate, filter, fold, window, time units, density and downsampling. |

### packages/vanilla (happy-dom unless the file is `*.node` or `*.dist`)

| Folder | Covers |
| --- | --- |
| `packages/vanilla/src/__tests__` | The mounts and the SVG renderer: chart, table, map (`map*`), sankey, tilemap and bar list mounts, lifecycle contracts, entrance and transitions (`entrance-*`, `transition*`), editing (`edit-*`, `annotation-*`, `placement*`), selection and keyboard, themes (`set-theme*`, `theme-*`, `publisher-*`), export (`export*`, `static-png*`), static rendering (`static*`, `*.node`, `*.dist`) and the site contract. |
| `packages/vanilla/src/a11y/__tests__` | Focusable mark helpers. |
| `packages/vanilla/src/graph` | The graph shell and its canvas shell, beside their modules. |
| `packages/vanilla/src/graph/__tests__` | Graph mount, simulation, camera, zoom, search, keyboard, hover, entrance and the canvas renderer. |
| `packages/vanilla/src/graph-3d/__tests__` | The 3D graph: scene, camera, entrance, labels, links, forces, fit and side effects. |
| `packages/vanilla/src/interactions/__tests__` | The slice index: which series and x position a pointer over a trend chart means. |
| `packages/vanilla/src/motion/__tests__` | Element tweens for non-chart mounts. |
| `packages/vanilla/src/playback/__tests__` | Playback sessions, clock, controls, frames, overlays, trails, tooltips, the announcer and GIF export. |
| `packages/vanilla/src/race/__tests__` | The race mount: playback, controls, clock, updates, layout, renderers, export and accessibility. |
| `packages/vanilla/src/renderers/__tests__` | Entrance geometry. |
| `packages/vanilla/src/scatter-canvas/__tests__` | The canvas scatter layer: renderer, entrance, hit testing, interactions and state. |
| `packages/vanilla/src/sequence/__tests__` | Sequence host, player, renderer, segments, projection, export and static output. |
| `packages/vanilla/src/story/__tests__` | Chart stories: scroll driver, camera, crossfade and tween math. |
| `packages/vanilla/src/theme/__tests__` | Theme host, paint, appearance fonts and subscription delivery and scope. |
| `packages/vanilla/src/transition/__tests__` | Interrupted point fades and exits, and style reconciliation. |

### Framework adapters (happy-dom)

| Folder | Covers |
| --- | --- |
| `packages/react/src/__tests__` | React components and hooks: Chart, DataTable, GeoMap, Graph, Race, Sankey, TileMap, BarList, ChartStory, theme context, lifecycle and strict updates. |
| `packages/vue/src/__tests__` | Vue components and composables, matching the React set. |
| `packages/svelte/src/__tests__` | Svelte components and bindings, matching the React set. |

### examples

| Folder | Covers |
| --- | --- |
| `examples/src/__tests__` | Authored example contracts: dashboard theme, migration parity and v9 editorial examples. |
| `examples/src/components/__tests__` | Copy buttons. |
| `examples/src/custom-marks/__tests__` | The box plot recipe in `docs/custom-marks.md`: expansion, statistics, errors, live host, exports, and the guide's code and stated limits. |
| `examples/src/gallery/__tests__` | The gallery's agents player and replay, and themes. |

### site

| Folder | Covers |
| --- | --- |
| `site/e2e` | Playwright on the built site: landing sections (`landing-*`), playground (`playground-*`), blog, docs, gallery, catalog, maps, dashboards, search and analytics. Helpers sit beside the specs (`*.test-support.ts`, `axe.ts`, `layout.ts`). |
| `site/tests` | Acceptance over `dist/` (`build-*`) and the deploy checks (`deploy.test.mjs`). |
| `site/src/components/blog` | The post list and lead tile. |
| `site/src/components/docs/home` | The docs home copy and spec panels. |
| `site/src/components/gallery` | Gallery wall layout, neighbours, kind words and spec notes. |
| `site/src/components/landing/agents` | Landing: the agent session and its script. |
| `site/src/components/landing/edit` | Landing: edit state, static layout and callout drag. |
| `site/src/components/landing/hero` | Landing: hero desk state, headline words and spec excerpts. |
| `site/src/components/landing/publish` | Landing: export status and screen-reader output. |
| `site/src/components/landing/responsive` | Landing: the resize frame, its width and scrolling. |
| `site/src/components/landing/start` | Landing: framework tabs. |
| `site/src/components/landing/story` | Landing: the story rail, steps, playback state and motion spec. |
| `site/src/components/landing/styles` | Landing: house styles and the preset scrub. |
| `site/src/components/landing/vocabulary` | Landing: the vocabulary wall and its tiles. |
| `site/src/components/shared` | Shared components: figure frame, still notes, install command and first input. |
| `site/src/components/shared/tiles` | Tile files, filters, markup, specs and SVG. |
| `site/src/content` | Content collection schemas. |
| `site/src/dashboards` | Dashboard pages and their fixture. |
| `site/src/demo/player` | The demo player's scripts and targets. |
| `site/src/demos` | The demo registry, catalog, sources, provenance and section pages. |
| `site/src/demos/blog` | Each blog post's demo figures, one file per post. |
| `site/src/demos/comparison` | The comparison bar demo. |
| `site/src/demos/composition` | The two axes page demos. |
| `site/src/demos/gallery` | Gallery demos. |
| `site/src/demos/landing` | The landing playback demo. |
| `site/src/demos/maps` | Map demos: choropleths, districts, flows, symbols and the earthquake tour. |
| `site/src/demos/output` | The canvas output demo. |
| `site/src/demos/style` | Theming and temperature style demos. |
| `site/src/integrations` | The playground CSP integration. |
| `site/src/landing` | Landing spec lines. |
| `site/src/layouts` | The animated brand mark. |
| `site/src/lib` | Site logic: analytics (`analytics-*`) and consent, blog, docs and repo Markdown, gallery, OG images, outbound links and the search index. |
| `site/src/lib/dashboard` | Dashboard code fences. |
| `site/src/lib/demo` | Demo figures, controls, code tabs, snippets, static SVG, validation and playground links. |
| `site/src/lib/search` | Search state, results, groups and shortcuts. |
| `site/src/scripts` | Page scripts: demo mounts and controls, gallery, landing events and anchors, reader scroll and live dashboards. |
| `site/src/scripts/motion` | Motion scripts and page-height refresh. |
| `site/src/scripts/playground` | The playground: spec checks, editor, stage, saved links (`link-codec*`, `share-*`), drafts and problems. |
| `site/src/styles` | Design tokens. |

### Root

| Folder | Covers |
| --- | --- |
| `e2e/a11y` | Accessibility in Chromium: mixed trends, placement clicks, reduced motion, selection focus and sequence keys. |
| `e2e/annotation-invariants` | Annotation layout, notes, curves and gestures in Chromium and WebKit. |
| `e2e/chart-map-design` | Map design in Chromium and WebKit: attribution, flow lines, labels, views, region clicks and the reader. |
| `e2e/gif` | GIF export produces an animated multi-frame file. |
| `e2e/invariants` | Layout invariants across viewports: chrome, fonts, legends (`known-bugs`), pie labels, tables, graphs, publisher themes and canvas parity. |
| `e2e/motion` | Entrance choreography, defaults, exits and sequences in Chromium and WebKit. |
| `e2e/perf` | Canvas scatter frame pacing and canvas export. |
| `e2e/visual` | Screenshot baselines for desktop and mobile stories. |
| `scripts/__tests__` | Repo checks: public API and subpaths, packed consumers (`packed-consumers`, and `mixed-consumer` for an app with several families), bundle and renderer boundaries, schema and rule generation, migrations, payloads, the release script, site workflow and shards, the inspection guide example (`inspect-guide`), and this layout check. |
