# Plan: open issues and area-chart feedback (Dec 2026)

Skill: deliver. Profile: deliver. On resume, re-read shared/lane-dag.md before anything else.
plan_graph: /Users/riley/.claude/plugins/cache/claude-essentials/ce/6.1.4/shared/scripts/plan_graph.py
Started: 2026-12-04. Timebox: none. Landing branch: deliver/issues-dec-2026.
Gate: `bun run lint && bun run typecheck && bun run test && bun run build && bun run check:generated` (49s). Filtered tests: `bunx vitest run <paths>`. Typecheck: `bun run --filter '<pkg>' typecheck`.
Runner: plain commands.
Worktree setup: `bun install --frozen-lockfile && bun run build` (passed to foreman `--setup`).
Executor: every lane, including scaffold and docs work, is a Codex run through foreman: `foreman start <slug>-<phase><lane> --new-worktree --from <scaffold sha> --setup "<worktree setup>" --contract <file> --write --model <model>`, waited on in the background. Models: `gpt-6.2-sol` for lanes marked sol (judgment), `gpt-6.1-terra` for lanes marked terra (settled rules). Contracts are built from the briefs below with `foreman guide contract` (test-authoring parts with `foreman guide contract tests`); every contract tells Codex to load the `writing-tests` skill and to write the regression tests first and see them fail. Claude (orchestrator) answers delegate questions, reads each diff, runs `plan_graph.py check-lane`, dispatches the `ce:code-reviewer` lane review, merges, and runs the gate. Fixes from reviews go back to the same foreman run with `foreman followup`.

## Context

Eleven GitHub issues are open (#155, #157, #164, #167, #168, #169, #170, #171, #172, #173, #174) plus one feedback file, `plans/requests/area-charts-stacked-and-overlap.md` (stacked areas hide change; overlapping areas turn to mud). Goal: fix every one, landed on `main` as one reviewed branch. Plan reviewed by two devil's-advocate passes (design/UX/product and technical/architecture); their accepted findings are folded in below and listed in the Log.

## Spec

In scope:

- #164, #174 timeUnit: when `utc` is unset, default it to `isDateOnlyField(rows, field)` (the same test `resolveTemporalScaleType` in `engine/src/layout/scales.ts:154-160` uses to pick a UTC axis). Date-only ISO text then groups the same in every timezone and agrees with the chart's own axis; datetimes, `Date` objects and numbers stay local; explicit `utc: true|false` wins. Survey behind the decision: Plot and Highcharts default to UTC, ECharts parses date-only strings as local, Vega-Lite parses as UTC but extracts in local time (the mismatch these issues report). Pending the user's confirmation at plan approval.
- #173 annotation opacity: refline and text annotations honor `opacity`, applied once to the whole annotation.
- #172 nested-interactive: no focusable element inside a `role="img"` element, on every SVG root the library renders, including after mounts wire keyboard navigation; the chart's alt text stays reachable as a graphic.
- #170 table sort: clicking the column the reader sees sorted flips its direction; announcements use the column label.
- #168 table years: integer year columns render "2015".
- #169 CSP: interactive and editable charts emit no `<style>` elements and no inline `style` attributes.
- #157 edit selection a11y: selection changes are announced through a polite live region.
- #155 WebKit static table parity within 1px.
- #167 static-png Inter hyphens drawn tight.
- #171 + feedback 1.3: stacked-area endpoint labels fit inside the viewBox.
- Feedback 1.4: plain stacked areas direct-label bands by default, with legend fallback on width and height.
- Feedback 1.1-1.2: `encoding.order` on areas; with `color.highlight`, highlighted series stack first. No order and no highlight keeps today's order (user decision).
- Feedback 1.5: design diagnostic `area.stacked-flat`.
- Feedback 2: overlap areas draw fewer, flatter fills (rules in phase 2).

Out of scope: d3 named stack orders (`insideOut`), `encoding.order` on bars and columns, CI running `invariants-webkit-mobile`, `utc`-prefixed unit names, React `useTableState`/`useTable` initial sort, deciding the release version (changelog is drafted under `[Unreleased]` with opt-outs; minor vs major is decided at release time).

Assumptions (override at approval):
- `migrateSpecV8` keeps stripping `encoding.order` (v8 ignored it, so honoring it would reorder v8 stacks); v9 specs keep it.
- Table year detection requires a year-like column name (`/year/i` on key or label) in addition to the axis rule, so calorie or price columns in 1500-2500 keep separators.

Error model: no new thrown errors. `encoding.order` written directly on a non-area mark is a spec validation error at `/encoding/order` ("encoding.order applies to area marks"); inherited from a layer parent onto a non-area child it is ignored. Unknown order field uses the existing unknown-field validation (`compiler/validation/chart.ts:427`). Annotation opacity is passed through as authored, like range annotations today (`resolve-range.ts:119`).

## Contracts (scaffold commits)

Phase 1 scaffold (orchestrator, small): the plan file, plus `packages/vanilla/src/a11y/focusable.ts` exporting `FOCUSABLE_SELECTOR` (`a[href], button, [tabindex], [role="button"], [data-navigation-key]`, so roving `tabindex="-1"` marks count) and `hasFocusableDescendant(el: Element): boolean`, implemented with tests in `packages/vanilla/src/a11y/__tests__/focusable.test.ts`. Lanes d and e both use it.

Phase 2 scaffold (terra run, reviewed before dispatch):
- `packages/core/src/types/spec.ts`: `AreaEncoding.order?: OrderEncoding` (on `AreaEncoding` at ~:2050, not the base `Encoding`), `interface OrderEncoding { field: string; type?: FieldType; sort?: 'ascending' | 'descending' }` (Vega-Lite shape, `type` accepted).
- `packages/engine/src/data/area-stack-order.ts` (new): `resolveAreaStackOrder(encoding: { order?: OrderEncoding; y?: { stack?: unknown } }, highlight: string[] | undefined, rows: DataRow[]): ((firstSeen: string[]) => string[]) | undefined`. Stub returns `undefined` in every case.
- `computeAreaStack` (`data/area-stack.ts:26`) gains a trailing `orderSeries?: (firstSeen: string[]) => string[]` applied to the keys it already collects (x-sorted first-seen), guarded so the result is a permutation of `firstSeen` (missing keys appended in first-seen order, unknown keys dropped). Cache key adds the order field, sort and highlight list. Callers `layout/scales.ts:~1150`, `charts/line/area.ts:~301`, `design/domain-diagnostic.ts:~39` call the resolver (normalized spec passes `spec.highlight`; the domain diagnostic passes `encoding.color?.highlight`) and pass the result. `layout/__tests__/area-stack-cache.test.ts` updated for the new parameter.
- `packages/engine/src/design/stacked-area-diagnostic.ts` (new): `stackedAreaDiagnostics(spec, layout): DesignDiagnostic[]` returning `[]`, wired into `diagnoseChart` beside `outsideDomainDiagnostics`.
- Regenerate `packages/core/schema/*.json` (`bun run generate:schema`) so `check:generated` stays green.

## Phases

### Phase 1: a11y, edit mode and tables (MVP)

Scaffold: 5bffb4e8a8d62a35d4d1270236f8c2266d171ac6
Tag: deliver-issues-dec-2026-phase-1

Demo: build, then `bun run dev`; on a default line chart, sankey and geo map, Tab reaches the watermark, legend and marks, and VoiceOver reads the chart as one graphic with its alt text; table story: first click on the sorted column flips it, and the year column reads 2015; an edit-mode story announces selections.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| b | M | packages/vanilla/src/table-mount.ts, packages/engine/src/tables/format-cells.ts, packages/engine/src/tables/compile-table.ts, packages/engine/src/tables/search.ts, packages/vanilla/src/__tests__/table-sort-regressions.test.ts, packages/engine/src/tables/__tests__/year-format.test.ts, packages/engine/src/index.ts | packages/core/src/locale/format.ts | | sol | merged | foreman/issues-1b | table tests pass |
| c | S | packages/vanilla/src/chart-editing.ts, packages/vanilla/src/interactions/selection.ts, packages/core/src/styles/base.css, packages/vanilla/src/__tests__/selection-a11y.test.ts | packages/vanilla/src/interactions/placement.ts | | sol | merged | foreman/issues-1c | selection a11y tests pass |
| d | L | packages/vanilla/src/svg-renderer.ts, packages/vanilla/src/renderers/legend.ts, packages/vanilla/src/renderers/chrome.ts, packages/vanilla/src/renderers/brand.ts, packages/vanilla/src/race/static-svg.ts, packages/vanilla/src/race/shell.ts, packages/vanilla/src/race/a11y-dom.ts, packages/vanilla/src/race-mount.ts, packages/vanilla/src/__tests__/locale-map-race.test.ts, packages/vanilla/src/__tests__/a11y-chart-root.test.ts, packages/vanilla/src/__tests__/mount.test.ts, packages/vanilla/src/__tests__/canvas-mode.test.ts, packages/vanilla/src/__tests__/svg-renderer.test.ts, packages/vanilla/src/__tests__/site-contract.test.ts, packages/vanilla/src/__tests__/static-parity.test.ts, packages/vanilla/src/__tests__/__snapshots__/static/, packages/vanilla/src/__tests__/static.node.test.ts, packages/vanilla/src/__tests__/static-platform.test.ts, packages/vanilla/src/race/__tests__/, packages/react/src/__tests__/Race.test.tsx, packages/vue/src/__tests__/Race.test.ts, packages/svelte/src/__tests__/Race.test.ts, site/src/demos/blog/server-side-chart-rendering-static-svg.test.ts, packages/vanilla/src/export.ts, packages/vanilla/src/transition/chrome-tweens.ts, packages/vanilla/src/interactions/annotation-notes.ts, packages/vanilla/src/__tests__/annotation-notes.test.ts | packages/vanilla/src/a11y/focusable.ts, packages/vanilla/src/interactions/placement.ts | | sol | merged | foreman/issues-1d | chart root a11y tests pass; `bun run test:visual` passes with no baseline updates |
| e | L | packages/vanilla/src/table-svg-renderer.ts, packages/vanilla/src/sankey-renderer.ts, packages/vanilla/src/sankey-mount.ts, packages/vanilla/src/tilemap-renderer.ts, packages/vanilla/src/tilemap-mount.ts, packages/vanilla/src/map-renderer.ts, packages/vanilla/src/map-mount.ts, packages/vanilla/src/barlist-renderer.ts, packages/vanilla/src/barlist-mount.ts, packages/vanilla/src/interactions/mark-navigation.ts, packages/vanilla/src/__tests__/a11y-mount-roots.test.ts, packages/vanilla/src/__tests__/table-mount.test.ts, packages/vanilla/src/__tests__/static-barlist.test.ts, site/e2e/axe.ts | packages/vanilla/src/a11y/focusable.ts | | sol | merged | foreman/issues-1e | mount root a11y tests pass; site axe specs pass with the allowlist entry removed |

(Lane ids b-e keep the review's references; #173, first drafted as lane a here, moved to phase 3 to keep phase 1 at four lanes.)

#### Shared #172 contract (lanes d and e)

Root `<svg>`: `role="group"`, no `aria-label` of its own. Inside it, one `<g class="oc-graphic" role="img" aria-label="<alt text>">` holding every non-interactive layer (marks, axes, gridlines, chrome text, annotations without controls). Interactive things sit outside `.oc-graphic` as siblings: brand link `a.oc-chrome-ref`, linked source `a.oc-chrome-link`, the interactive legend, footnote markers and footnote text with `tabindex`, and any marks container that a mount makes navigable. A root with nothing interactive still gets the same structure (one shape for every chart; the graphic stays in screen readers' graphics list). No `aria-hidden` walk. Invariant, asserted after full mount (not only after render) and after a resize, `update()` and theme change: `document.querySelectorAll('[role="img"]')` contains no element matching `FOCUSABLE_SELECTOR`, and no `[aria-hidden="true"]` ancestor holds one. Rendered pixels must not change: `bun run test:visual` passes with no baseline updates, which rules out paint-order changes. Each lane greps for CSS selectors and JS queries that depend on the old parent (`svg > g`, `:scope >`, `.parentNode`, `firstChild`) in the files it owns and in `packages/core/src/styles/` (read-only; report a needed CSS change instead of editing). Unit tests asserting root `role="img"` move to the new shape. Also replace inline `style` attributes: `legend.ts:362` (lane d) and `sankey-renderer.ts:162` (lane e) set `cursor: pointer` through `el.style.cursor` or a class (CSP, #169).

#### Lane b brief (#170, #168, sol)

- #170: in `table-mount.ts`, `handleSortClick` (:602-623) and keyboard `onSort` (:511-527) read the drawn sort, `currentLayout.sort` (as `drawnState()` :801-804 does). Rule: clicking the drawn sort's column flips its direction. When the table has an authored or default sort (spec `sort`, or the engine's default bar-column sort, `compile-table.ts:403-414`), there is no unsorted state: another column cycles asc, desc, then back to the default sort, announced "Default order". With no default sort, today's cycle (none, asc, desc, none) stays. Announcements: `Sorted by <label> ascending|descending`, label from `currentLayout.columns.find(c => c.key === column)?.label ?? column` (:519, :615).
- Entry points: mount; `update()` with a changed spec sort (:737-769 incl. `dropReaderSort`); controlled mode (`externalState`, `setState` :838-874, host `onStateChange`); keyboard path (`table-keyboard.ts:245`).
- #168: build `Map<columnKey, FieldFormatContext>` at step 1b, before the search index (step 2, :517-519), from `typeof v === 'number'` values only, via `computeFieldFormatContext` (`core/src/locale/format.ts:307`), for columns with no `format` whose key or label matches `/year/i`. `formatCell(value, column, locale, context?)` and `formatValueForSearch(...)` (`format-cells.ts:97,159`) spread it into `defaultNumberFormatter({ ...context, surface: 'table', locale })`. `buildCell` and `buildSearchIndex` pass it; `buildTotalRow` (:453) does not.
- Invalid inputs: numeric strings mixed in; all-null column; values outside 1500-2500; non-integers; explicit `format` wins; a "population" column in 1500-2500 keeps separators.
- Mutations: cycle from `state.sort`; keyboard path unfixed; desc default sort cleared by first click; totals row formatted as a year; search index still "2,015"; context built from numeric strings.
- Done when: new tests plus `bunx vitest run packages/vanilla/src/__tests__/table-mount.test.ts packages/vanilla/src/__tests__/table-keyboard.test.ts packages/engine/src/tables` pass. (Lane e owns `table-mount.test.ts` for role edits; lane b adds its cases to its own regressions file and doesn't edit it.)

#### Lane c brief (#169, #157, sol)

- #169: delete `EDITABLE_HOVER_CSS` and the `<style>` insertion in `makeEditable` (`chart-editing.ts:37-55`), and the now-unused `cssTokenDefault` import (:19); keep `tabindex`. `base.css:82-86` selector becomes `.oc-editable-hover:not([data-axis])` (axis case stays in `interaction.css:2-8`). Test: an editable chart's SVG has no `<style>` element.
- #157: one polite live region (`div.oc-sr-only[aria-live="polite"][aria-atomic="true"]`) appended to the session `container` on first use (pattern: `interactions/placement.ts:211-215`), removed on destroy. Announce `Selected <label>` on select; switching from one selection to another announces only the new one; Escape or Tab off the end announces `Selection cleared`; re-selecting the same element announces nothing. Labels: chrome keys as "Title", "Subtitle", "Source", "Byline", "Footer"; annotation "Annotation: <text, 60 chars>" or "Annotation <n>"; series "Series: <name>"; "Legend"; "Legend entry: <label>"; "X axis" / "Y axis" / "Right Y axis". Also stamp `data-selected="true"` on the target as a styling and test hook (not ARIA: inside the graphic it can't reach assistive tech), restored by `attach()` (:520-540) on re-render and cleared on deselect.
- Entry points: `selectElement` (:150-168), `deselectElement`, Tab (:423-445), Escape (~:412), `attach()` after resize/update/theme change, public `select`/`deselect` (:551-560), destroy.
- Invalid inputs: `select()` with a ref that matches nothing (no stamp, no announcement, no throw).
- Mutations: stamp not restored after re-render; previous element keeps the stamp; a second live region per selection; region left after destroy; "Selection cleared" announced between two selections.
- Done when: `selection-a11y.test.ts` plus `selection-events`, `select-axis-series`, `public-edit-api`, `keyboard-nav` tests pass.

#### Lane d brief (#172 chart and race roots, sol)

Apply the shared contract to `svg-renderer.ts:108-109` (chart, SVG and canvas mark modes), `race/static-svg.ts:241` and the live race shell (`race/shell.ts:145`, watermark at :45-52). Late focusables in chart mounts: placement surface (`placement.ts:197-209`, appended to the root, stays outside `.oc-graphic`), annotation notes (`annotation-notes.ts:7-13`), footnote markers (`annotations.ts:200-203`, read-only here: if they need to move, report it). Edit mode's root `tabindex="0"` is on the root itself, which is fine. Update the owned snapshot files and the site static-SVG test (`:75`, role and gzip band) to the new output after checking the diff is only the role structure. Mutations: link left inside `.oc-graphic`; structure applied on first render but not after `update()`; alt text moved off the graphic; legend moved changes pixels.

#### Lane e brief (#172 table, sankey, maps, bar list, sol)

Apply the shared contract to `table-svg-renderer.ts:156`, `sankey-renderer.ts:522`, `tilemap-renderer.ts:347`, `map-renderer.ts:351`, `barlist-renderer.ts:219` (keep `role="list"` semantics for the interactive list, outside `.oc-graphic`). `wireMarkNavigation` (`mark-navigation.ts:34-38`) already switches img to group and stamps roving `tabindex`: make it operate on the new structure so navigable marks live outside `.oc-graphic` (or the graphic wraps only non-mark layers when navigation is wired), and assert the invariant after `createSankey`, `createMap`, `createTileMap`, `createBarList` mount with the watermark on, after arrow-key navigation, and after `restoreMarkFocus`. Also `map-zoom.ts:631` (read: report if it needs a change). Remove `"nested-interactive"` from `site/e2e/axe.ts:16`; run `cd site && bunx playwright test e2e/gallery.spec.ts e2e/landing.spec.ts` and confirm no `nested-interactive`, `aria-hidden-focus` or `aria-allowed-role` violations. Mutations: navigation re-adds `tabindex` inside the graphic; invariant checked only at render time; bar list interactive list wrapped in img.

### Phase 2: area charts that show change; timeUnit timezone

Demo: render `plans/requests/area-charts/stacked-energy.spec.json` and `overlap-revenue.spec.json` with and without `color.highlight`, light and dark, at 720 and 375 wide; labels inside the viewBox, Renewables on the baseline when highlighted, overlap chart reads as lines. `TZ=America/New_York` run of the #174 repro matches `TZ=UTC`.
Depends on: phase 1
Scaffold: 7b485dca536db3d05cb97844219bdbce97dd9544
Tag: deliver-issues-dec-2026-phase-2

Test cases (lanes write them first):
- Order: `encoding.order: { field: 'source' }` sorts series by that field; `sort: 'descending'` reverses; numeric order fields compare each series' last-x row value; ties keep first-seen order; `type` accepted.
- Highlight: highlighted series stack first, keeping first-seen order among themselves; muted series follow in first-seen order; explicit `encoding.order` wins; `stack: 'center'` skips highlight reordering.
- No order, no highlight: order unchanged (regression, x-sorted first-seen).
- `order` on a bar mark: validation error at `/encoding/order`; inherited from a layer parent onto a line child: ignored, no error; `migrateSpecV8` still strips it (test documents the decision).
- Scale domain, geometry and domain diagnostic agree on order.
- Labels: highlighted stacked area at 720x440 and 375x440, every endpoint label box inside `[0, width]`; plain stacked area gets labels by default and no legend; `endpointLabels: false` restores the legend; demotes to legend when the label column is too wide (existing rule) or when summed entry heights plus gaps exceed the plot height (after first dropping the value line); cases at 6 and 8 series, 300 and 440 tall, default theme and `axisTick: 14`; sparkline display and cramped heights (100-199px) stay off; default-on stacked labels are name-only in every stack mode (an author's explicit `endpointLabels` config keeps today's value display); anchor at the band's vertical midpoint at the last x.
- Highlight toggle on a stacked area in a story step: bands don't overlap or gap mid-transition (visual check; if they do, crossfade reordered stacks).
- Overlap fills (`stack: false | null`, no `y2`): 3+ series and no highlight, no fill; 2 series, flat fill 0.12; 1 series, solo gradient unchanged; with highlight, muted series no fill, one highlighted series solo gradient, 2+ highlighted flat 0.12; `markDef.fill` / `fillOpacity` win; density (sugar sets `fillOpacity`, `spec-sugar.ts:777`) unchanged; series count is taken across all facet panels; `y2` interval bands keep today's fill.
- Diagnostic `area.stacked-flat`: stacked areas only; fires when every series' range (max minus min of its own values) is under 10% of the y extent and the total's range is also under 10%; fires on stacked-energy; silent on one series moving 30%, on many series whose total grows 60%, and on non-stacked areas.
- timeUnit: with `utc` unset, date-only field reads as UTC (tests run under `TZ=America/Los_Angeles`, pattern from `area-semantics.test.ts:115-125`); datetime-with-time field stays local; `utc: false` forces local; `utc: true` unchanged.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | packages/engine/src/data/area-stack-order.ts, packages/engine/src/compiler/removed-spec-fields.ts, packages/engine/src/compiler/validation/chart.ts, packages/engine/src/migration/v8.ts, packages/engine/src/compiler/__tests__/v9-removed-fields.test.ts, packages/engine/src/migration/__tests__/, packages/engine/src/data/__tests__/area-stack-order.test.ts, packages/vanilla/src/transition/, packages/vanilla/src/__tests__/stacked-reorder-transition.test.ts, packages/engine/src/compiler/normalize.ts, packages/engine/src/__tests__/spec-sugar.test.ts, packages/vanilla/src/__tests__/highlight-transition.test.ts, packages/vanilla/src/__tests__/transition.test.ts, packages/core/src/types/layout.ts, packages/engine/src/charts/line/area.ts | packages/engine/src/data/area-stack.ts | | sol | merged | foreman/issues-2a | order tests pass |
| b | M | packages/engine/src/legend/suppression.ts, packages/engine/src/endpoint-labels/, packages/engine/src/layout/frame.ts, packages/engine/src/layout/plan.ts, packages/engine/src/legend/__tests__/suppression.test.ts, packages/engine/src/__tests__/stacked-area-labels.test.ts, packages/engine/src/__tests__/legend.test.ts, packages/engine/src/__tests__/migrate-spec-v8.test.ts, packages/vanilla/src/__tests__/selection-events.test.ts, packages/engine/src/compile/chart.ts, packages/engine/src/layout/budget.ts | packages/engine/src/charts/line/area.ts | | sol | merged | foreman/issues-2b | label tests pass |
| c | M | packages/engine/src/charts/line/area.ts, packages/engine/src/compile/faceted.ts, packages/engine/src/design/stacked-area-diagnostic.ts, packages/engine/src/charts/line/__tests__/area-overlap-fill.test.ts, packages/engine/src/design/__tests__/stacked-area-diagnostic.test.ts, packages/engine/src/charts/line/__tests__/compute.test.ts, packages/engine/src/design/diagnostics.ts, packages/engine/src/compile/chart.ts | packages/engine/src/design/domain-diagnostic.ts | | sol | merged | foreman/issues-2c | overlap and diagnostic tests pass |
| d | S | packages/engine/src/transforms/timeunit.ts, packages/engine/src/transforms/__tests__/timeunit-default-utc.test.ts, packages/engine/src/transforms/__tests__/timeunit.test.ts, packages/engine/src/data/date-only.ts, packages/engine/src/data/__tests__/date-only.test.ts, packages/engine/src/layout/scales.ts | packages/engine/src/layout/scales.ts | | terra | merged | foreman/issues-2d | timeUnit tests pass |

Lane notes: lane b gets the #171 root cause (`endpoint-labels/compute.ts:154` lets a highlighted stacked area through while `legend/suppression.ts` reserved no column; `predict.ts` measures every series, so it must measure only labeled ones). Lane c's `OVERLAP_GRADIENT_STOPS` (`area.ts:58-61`) becomes unused and is removed. Lane d exports `isDateOnlyField` from where it lives if needed, through the scaffold if that file belongs to another lane.

### Phase 3: rendering defects (annotations, WebKit tables, static PNG)

Demo: #173 repro prints opacity on refline and text; `CI=1 bunx playwright test e2e/invariants/table-static-parity.spec.ts --project=invariants-webkit-mobile` passes; #167 repro writes a PNG with tight hyphens.
Depends on: phase 1
Scaffold: bf972a4a824447ffc0f907dcee9d1eb1520f44ec (no contracts; lanes branch from the phase 1 tag)

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | S | packages/engine/src/annotations/resolve-refline.ts, packages/vanilla/src/renderers/annotations.ts, packages/engine/src/annotations/__tests__/annotation-opacity.test.ts, packages/vanilla/src/__tests__/annotation-opacity.test.ts, packages/engine/src/compiler/__tests__/normalize.test.ts, packages/engine/src/__tests__/__snapshots__/compile-snapshot.test.ts.snap, packages/engine/src/compiler/normalize.ts | packages/engine/src/annotations/resolve-range.ts | | terra | merged | foreman/issues-3a | opacity tests pass |
| b | M | packages/vanilla/src/table-svg-renderer.ts, packages/core/src/styles/table.css, e2e/invariants/table-static-parity.spec.ts | packages/engine/src/tables/compile-table.ts | | sol | merged | foreman/issues-3b | parity spec green on webkit-mobile and the three chromium projects |
| c | M | packages/vanilla/src/static-png.ts, packages/vanilla/src/static-measure.ts, packages/vanilla/src/__tests__/static-png-hyphen.test.ts | packages/vanilla/src/__tests__/static-measure.test.ts | | sol | running | foreman/issues-3c | hyphen test passes; existing static-png tests pass |

- Lane a (#173): `resolveRefLineAnnotation` returns `opacity: annotation.opacity` (return at ~171-180). In `renderAnnotation` (`annotations.ts:132`), when opacity is set, wrap all of the annotation's children (rule, label, text, subtitle, dot, connector via `renderCurvedConnector` :262, arrowhead :300, background plate :368-378, halo :380) in one inner `<g opacity>` inside `.oc-annotation`, so it composites as one piece and the entrance animation on the outer group can't override it. Range keeps its rect `fill-opacity` (no double application). Grep for child selectors on `.oc-annotation` and for `updateAnnotationGeometry` (:430-470) lookups that assume direct children. Mutations: opacity on the outer `<g>`; per-child opacity (dot over connector darkens); range gets both; drag path loses the wrapper.
- Lane b (#155): first log which column or row carries the worst offset, then fix whichever side models it wrong; the `<= 1` tolerance stays. Run on macOS (the project's comment says Linux WebKit uses FreeType).
- Lane c (#167): first measure, for "-" in InterVariable at wght 600 and the title's opsz, the shaped `xAdvance`, the varied glyph's `advanceWidth` and its path bbox, against `Inter-Regular`; then fix the mismatch in our code (no dependency patches). The test asserts the hyphen's ink gaps match the static instance within 1 font unit per 1000 em.

### Phase 4: docs, generated files, baselines, changelog

Depends on: phase 2, phase 3

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | CHANGELOG.md, docs/, site/src/content/docs/, llms.txt, llms-full.txt, examples/src/testing/fixtures-lines.stories.tsx, e2e/visual/__screenshots__/ | | | terra | pending | | `bun run generate` clean, `bun run test:visual` green |

Scope: `[Unreleased]` entries per item with issue numbers; Changed entries name each opt-out (`endpointLabels: false` for stacked labels, `markDef.fillOpacity` for overlap fills and that per-series overlap gradients are gone, the root `role="group"` + `.oc-graphic[role="img"]` structure for anyone querying `getByRole('img')`, timeUnit `utc: false`); `docs/reference/transforms.md` timeUnit default; `docs/reference/encoding.md` `order` and `stack` rows; `docs/migrating-v9.md:382` and `docs/migrating-v8.md:124-161` (order is back for areas, still stripped by `migrateSpecV8`); `docs/design-system.md:272-280,515`; `docs/chart-types.md:75,146`; `docs/codebase-map.md` rows 73, 93, 97, 245 and the new a11y module; site `area.mdx`, `stacked-area.mdx`; overlap fixture subtitle (:306-380). Baselines: regenerate only after the orchestrator has looked at the new PNGs; every stacked-area story and site demo changes, not only `multi-series-area-{overlap,stacked}`. Baselines are darwin-only, so `test:visual` is a macOS check. Then `bun run generate` last. Openchart skill sync at `~/Projects/skills/plugins/openchart/skills/openchart/` (`references/area.md`, `gradients.md`, `encoding-channels.md`, `design-review.md`, `SKILL.md`, timeUnit note) is a separate terra foreman run in that repo, left uncommitted until the user asks.

## Verification

- Every phase: the full gate on the landing branch; `bun run test:visual` after phases 1 and 2 (phase 1 must need no baseline update).
- Phase 1: site axe specs with the allowlist entry removed; a manual VoiceOver pass on a default chart, a sankey with arrow-key navigation, and a geo map (browse mode and Tab).
- Phase 2: render both feedback specs to PNG (light and dark, with and without highlight, 720 and 375) and look at them; send one sample to the user before baselines are regenerated.
- End: `bun run test:invariants` (macOS, includes webkit-mobile), re-run each issue's repro against the built packages; final review; close each issue on merge with a comment naming the fix.

## Log

- Exploration corrections to the feedback doc: `buildGradientFill` is in `engine/src/charts/line/area.ts:82-94`; `encoding.order` is rejected today (`removed-spec-fields.ts:35-36`); `base.css:82-86` already ships the editable hover rule.
- timeUnit: the user asked to follow the standard convention. Survey: Vega-Lite local default with UTC parse (the reported mismatch), Plot and Highcharts UTC, ECharts local parse and local display, d3 offers both. The engine's axes already use UTC for date-only fields, so timeUnit follows that rule.
- Design DA accepted: #172 wrapper structure instead of `aria-hidden` walk; height demotion and name-only default stacked labels; #170 flip and "Default order"; #168 name gate; #173 single inner wrapper incl. plate and arrowhead; #157 live region is the fix, `aria-current` dropped for `data-selected`; #169 inline `style` attributes; highlight reorder transition check, input order among highlighted, no reorder for `center`; facet-wide series count; diagnostic uses range and total; `order` inherited from layers ignored, last-x for numeric order; `y2` bands keep fills; changelog opt-outs.
- Technical DA accepted: mount-time focusables (`wireMarkNavigation`, placement, notes) and roving `tabindex="-1"`; lane d owns snapshots, static tests, site test, race shell and framework Race tests, sized L and split into d and e; scaffold stub returns no reorder; `orderSeries` callback inside `computeAreaStack` with cache key; resolver takes encoding and highlight; scaffold regenerates `packages/core/schema/`; phase 4 owns `llms*.txt` and runs `generate`; `order` on `AreaEncoding` with `type`; validation lives in `compiler/validation/chart.ts`; migration decision recorded; annotation opacity passed through, not clamped; search index built before step 7; numeric-only format context; `cssTokenDefault` import; density regression test; lane b routed to sol; lane 2c brief settled now.
- Rejected: running phase 2 in parallel with phase 1 (deliver runs phase 1 alone so its boundary review lands before anything builds on it; phases 2 and 3 run together under the four-lane cap).
- 2026-12-04, user: when prod ready, commit, push the branch, open a PR, wait for the CodeRabbit review and address it, merge the PR, clean up, then cut a minor release (`node scripts/release.mjs minor`). Release version settled: minor (9.12.0).
- Lane 1d q1: granted `race/a11y-dom.ts` and `race-mount.ts` (createRaceA11y writes the title and aria-describedby to the root after mount; they move to `.oc-graphic`).
- Lane 1d q2: granted `locale-map-race.test.ts` (static race accessible-name assertion only).
- Lane 1b review: fixed via followup (1) default-sort rule moved into the engine, (2) controlled-mode announcements survive the host re-render, (3) returning to default clears the reader sort so a moved default is re-resolved.
- Lane 1c QA found more CSP-blocked inline style writes: `transition/reconcile.ts:18` copies the `style` attribute with `setAttribute` on every re-render (switch to `style.cssText`). Legend and sankey cursor writes are in lanes d and e. Reconcile fix goes in the phase 1 boundary fixes, with a test asserting no `setAttribute('style', ...)` on a live interactive chart.
- Lane 1c review: fixed via followup (silent clear when onDeselect/update removes the target now announces; restored exhaustive ElementRef switch).
- Phase 1 lane reviews: 1b (default-sort rule duplicated in vanilla, announcement lost on controlled redraw, moved default bar kept stale sort) fixed; 1c (missing "Selection cleared" on re-render/onDeselect, exhaustive switch lost) fixed; 1d (cut-at-first-control left titles, labels and faceted artwork outside the graphic; race chrome outside; a11y.hidden exposed legend and chrome; no empty-graphic test) fixed; 1e (same contiguous-run problem, empty-graphic tests, hidden bar list exposed text, exports switched to interactive:false changed bar-list export) fixed.
- Phase 1 integration: static goldens regenerated after structure-only check; integration found and fixed the static map/tilemap theme stylesheet landing in nested defs; reconcile.ts copies style via CSSOM (#169).
- Phase 1 boundary review: row hover painted under the backdrop (live regression), two #172 implementations with different rules, three hidden-root rules, navigable vs interactive inconsistency, note markers lifted via <use> + opacity 0. All fixed in one module `packages/vanilla/src/a11y/graphic-root.ts` (`wrapGraphic`), backdrop and defs outside the graphic, `navigable` on RenderContext, covered note markers keep paint in the graphic and lift a transparent target synced in renderers/annotations.ts and transition/apply.ts. Lane 3a must build on that.
- Visual baselines: 35 stories fail on main itself (stale since the OpenChart watermark rebrand); phase 1 output is pixel-identical to main on all 158. Phase 4 regenerates baselines.
- Site gallery and landing specs pass with `nested-interactive` removed from the axe allowlist.
- Lane 3a edits two annotation-default lines in packages/engine/src/compiler/normalize.ts (owned by 2a, which edits flattenLayers). Accepted exception: 2a merges first, then 3a, and the overlap is checked at merge.
- 2c review: gradient-to-flat fill update flashed (fixed in 2a, which owns transition/); 3+ highlighted rule untested and hidden series counted by the diagnostic (fixed in 2c); docs describing per-series overlap gradients go to phase 4.
- Lane 2b fix round: allowed minimal glue in compile/chart.ts and layout/budget.ts to share the names-only fallback between frame budgeting and rendering.
- Lane 2a fix round: merges the landing branch first, then adds `stackIndex` to AreaMark (core types, set in charts/line/area.ts) so reorder detection reads engine order instead of geometry; reorder crossfade moves to transition/area-reorder.ts.
