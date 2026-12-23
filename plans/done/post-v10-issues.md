# Plan: post-v10 issues (#224-#240)

Skill: deliver. Profile: deliver, adapted: the user asked for one PR per task or group, merged to main, with its issues closed. So there is no landing branch. Each group is a one-phase run on its own branch with one full-diff review, then a PR, CI and a merge. The user pre-approved the merges in the request.
`plan_graph.py` is not used: groups share `spec.ts`, the generated schema and docs, so its disjoint-ownership check does not apply. Merges are serial and the orchestrator regenerates generated files after merging main into each branch.
Started: 2026-12-23. Base: 4bfcc59b.
Setup: `bun install --frozen-lockfile && bun run build`.
Filtered tests: `bunx vitest run <paths>`. Typecheck: `bun run typecheck`. Baseline: 947 files, 18,500 tests, 78s.
Gate (orchestrator, before each PR): build, lint, typecheck, test, check:generated, check:boundaries, check:library-bundle, check:tree-shaking, test:static, test:scripts, and `cd site && make lint check test build` when docs, site or packages change.
Issue text: `gh issue view <n>`. Its Acceptance list is the spec, except where a decision below narrows it.

## Rules for every group

- Existing valid documents keep identical output. New syntax is additive.
- Errors: validation failures are `ValidationError`s at the authored JSON Pointer with a suggestion that can be pasted. Nothing is silently dropped, guessed or chosen by precedence. Migrations work on a copy, return `MigrationResult`, and are idempotent.
- A new spec option reaches: the core type with JSDoc, structural rules and schema (`bun run generate`), engine validation, compile, live SVG, static SVG, the layer and breakpoint-override paths, and the docs in `docs/`. If it is a visible feature, it also gets a demo on the site docs page.
- Don't edit `CHANGELOG.md`, `docs/codebase-map.md`, `docs/test-map.md` or package versions. Report the lines for them instead, unless a script test requires the test-map entry. This avoids a conflict in every PR.
- Published API inventory: `scripts/verification/api/cli.mjs check` needs `approved-changes.json` updated for new exports.

## Groups and decisions

### A. Author spelling (#232, #237)
- #232: no aliases. `columns[i].field`/`.title` get targeted errors at `/columns/i/field` and `/columns/i/title` whose suggestion is the corrected column. The missing-key error is not reported as well when `field` explains it. When both spellings are present, say which one to delete.
- #237: accept `legend.orient` as an input alias of `legend.position` for `top`, `right` and `bottom`. Corner directions are errors: Vega-Lite draws corners inside the plot, while `position: 'bottom-right'` here reserves a column beside it. `orient: 'right'` on a quantitative color legend is also an error at every level, because the figure-level `position` silently falls back to the top there (`legend/compute.ts`, continuous branch); existing `position` documents keep that fallback. Normalize once at the authoring boundary, before breakpoint and channel inheritance. The same value in both is accepted. Different values are an error at `orient`. Other Vega-Lite directions are an error that lists the equivalents. `position` stays the documented spelling. `orient` never re-shows a hidden legend.

### B. Statistics and weeks (#225, #226)
- New ops: `variancep` and `stdevp` (population, same values as today's `variance` and `stdev`), `sampleVariance` and `sampleStdev` (n-1, `null` when n < 2). `variance` and `stdev` keep their meaning and values. No migrator ships because no meaning changes; the docs give the rewrite table and tests hold before/after fixtures.
- Weeks: `week: 'iso' | 'sunday'` on `TimeUnitTransform`. The channel shorthand also accepts `timeUnit: { unit, week?, utc?, output? }`. `week` is only valid with the `week` and `yearweek` units. Omitted keeps today's behavior, including `legacyLocalWeek`.
- `sunday`: week 1 starts on the first Sunday of the calendar year and earlier days are week 0; the label year is the calendar year (`2021-W00`). `output: 'start'` returns the Sunday on or before the date, as `d3.timeSunday` does, so week 0 shares a start with the last week of the previous year. Document that difference.

### C. Import graph (#238, #239)
- As the issues describe, #238 first. One PR, no exemption list needed.

### D. Deferred renders (#240)
- One chart-local helper module in vanilla. Characterization tests are committed first, against the unchanged code. No behavior change. If characterization exposes a real bug, fix it and report it.

### E. Layers inside facets (#224)
- Supported: all leaves share one facet definition (`facet`, `row` or `column`), normally inherited from the root. Differing or missing definitions are errors at the authored channel. In a faceted layer `resolve.scale.x/y` controls sharing between panels with the same defaults as unit facets (`row` defaults y to independent, `column` defaults x). Leaves always share scales within a panel. Two y axes inside a panel are the unsupported case.

### F. Race timing (#230)
- `playback` is the documented home. `race` timing keys keep working and get `@deprecated` JSDoc. New export `migrateRaceTiming(input, options)`. A conflict (the same key in both blocks even when equal, `duration` in one with `step` in the other, two `period` objects) is left unchanged, gives `valid: false` with the validator's error at its exact path, and adds a notice with the `race` pointer and value. No other timing field moves into a pair that already conflicts. Warning text and suggestions name `playback`.

### G. Point size units (#227)
- `sizeUnit: 'radius' | 'area'` on point and beeswarm marks and on `encoding.size`. It describes only the numbers written in its own object: the constant, the conditional values, and `scale.range`. Convert each authored number to a radius before breakpoint merging, before `size: { value }` moves to `mark.size`, and before `shareMagnitudes` copies a range across layer leaves. Carry 'interpolate in area' as a separate internal flag. Breakpoint overrides accept `sizeUnit`. Shared layer leaves that mix interpolation modes are an error at the later leaf's channel. The size ceiling in `validatePointSize` applies to the converted radius.
- Conditional `encoding.size` on point marks validates today and is then ignored. Implement it (SVG, canvas, hit targets, static, validation) as its own commit first. This is the one exception to identical output for existing documents, and it goes in the changelog as a fix. Omitted means `radius`. `area` is square pixels of a circle, r = sqrt(a / pi).
- For a field with `area`, interpolate linearly in area between the range ends, then convert once. An omitted range converts the radius defaults. An error on text marks, maps and every other mark.
- Rejected: a second channel named `radius`, because constants, conditions and ranges would each need a parallel form.

### H. Inspection (#236)
- New engine export `inspectSpec(input)`: a readonly, serializable tree with ordered children, the authored mark, effective channels with the pointer that supplied each property, the transform chain with pointers, and derived fields marked as derived. Channels are the base channels, plus `overrides` listing each breakpoint's patch with its pointers. An optional `{ width }` or `{ breakpoint }` resolves one effective set. The default doesn't pick a breakpoint. Rows are referenced by pointer and count, never copied. Invalid or cyclic drafts return errors and don't throw. `compile().spec` is unchanged.

### I. Independent x (#234), after E
- Exactly two flattened leaves with a shared, compatible y. First authored leaf owns the bottom axis, second the top. Annotations that use x coordinates need explicit ownership or are rejected. x and y both independent, a third leaf, facets, and an authored `x.axis.orient` that contradicts the first-bottom, second-top rule are rejected.

### J. Grouped and overlaid bars (#228)
- `stack: 'group' | 'overlay'` on the bar's quantitative channel. On category bars `null` and `false` keep meaning grouped. Resolve one internal bar arrangement (stacked mode, group or overlay) after overrides and before domains, and move every reader of `stack` to it: bar and column compute, legend suppression, layer domains, scales, `isExplicitStack`. Unknown strings are errors. On area and other marks both strings are errors that name the equivalent.
- Overlay shares the baseline and band. Within a band the larger magnitude paints first, so a shorter bar is never covered. The pointer tooltip lists every series in the band, all bars are reachable by keyboard, and the data table has every observation.
- Binned bars already overlap unless stacked, so `overlay` is accepted there as the existing behavior and `group` is an error.
- `xOffset` and `yOffset` are not added. They get a targeted error that gives the `stack: 'group'` translation. Overlay with interval or mirror bars is an error unless it already works correctly.

### K. Map overlays (#231)
- Keep the flat grammar. Add targeted diagnostics for `points.encoding`, `lines.encoding` and coordinates placed in the map's own `encoding`, plus the translation guide and the recorded decision in `docs/maps.md`.

### L. Circle marks (#229)
- `circle` keeps its meaning. `lollipop` becomes the explicit stemmed spelling and gains `encoding.time` support. New export `migrateCircleMarks(input, options)` rewrites `circle` to `lollipop` and writes the settings that keep the drawing identical: `encoding.x.axis.domain: false` when unset, and an explicit `legend` where the redundancy rule would hide it. Prove identity by comparing compiled layouts. Anything that can't be made identical stays `circle` with a notice.
- Known differences to resolve or report: the legend redundancy rule (`legend/compute.ts:471`) and `GROUNDED_MARKS` (`layout/axes.ts:145`) treat the two marks differently. Neither mark's defaults change.
- `dotChart()` keeps emitting `circle`, so its output is unchanged; its JSDoc and the docs name `point` and `lollipop` as the explicit choices.
- The salary recipe in `docs/agent-patterns.md` already uses `point`. Pin it with a test.

### M. Custom marks decision (#235)
- An evidence-backed go/no-go in `docs/custom-marks.md`. The starting position is no-go on a mark plugin runtime, with host-side expansion to built-in layers as the supported recipe. The prototype lives in `examples/` with tests. If the evidence points to go, stop and report; don't ship a public runtime.

### N. Generation schemas (#233), last
- A separate engine entry, `@opendata-ai/openchart-engine/generation`: build a compact schema from supplied fields and allowed marks (bar and line first), decode the model's output, attach host rows and run `validateSpec`. Deterministic fixtures plus an opt-in live check. No provider is advertised as tested until its live check has run. If no key is available, the issue stays open for that item.

## Order

At most four groups in flight. A, B, C, D first; then E, F, G, K; then J, L, M; then I (after E and J) and H (after E, G and J); N after A, B, G and J merge.

| Group | Issues | Branch | Status | PR |
| --- | --- | --- | --- | --- |
| A | 232, 237 | feat/author-spelling | merged | #243 |
| B | 225, 226 | feat/explicit-statistics-and-weeks | merged | #244 |
| C | 238, 239 | chore/import-graph | merged | #242 |
| D | 240 | refactor/deferred-chart-renders | merged | #247 |
| E | 224 | feat/faceted-layers | merged | #248 |
| F | 230 | feat/race-timing-playback | merged | #246 |
| G | 227 | feat/point-size-units | merged | #249 |
| H | 236 | feat/inspect-spec | merged | #255 |
| I | 234 | feat/independent-x-layers | merged | this one |
| J | 228 | feat/grouped-overlaid-bars | merged | #252 |
| K | 231 | docs/map-overlay-channels | merged | #245 |
| L | 229 | feat/circle-migration | merged | #250 |
| M | 235 | docs/custom-marks-decision | merged | #251 |
| N | 233 | feat/generation-schemas | merged | #254 |

## Log

- Plan critique (2026-12-23): ten findings, all confirmed in the code and applied to A, E, F, G, H, I, J, L and the order. None rejected.
- C review: two missing tests and three follow-ups, all fixed on the branch.
- C noticed, not in scope: with size-encoded points and no point color, the geo map's accessible table lists points with an empty value (`geo/compile-geo-map.ts`). Check in group K.
- D characterization exposed three drag bugs, each fixed in its own commit. Changelog lines for A, B and D are in the builders' reports.
- B and A raise the same bundle budgets, as does D: add the increases when merging.
- C merged as 89f5cbd5. A review: `orient` on a layer's own legend was ignored; now an error. B review: five null-as-zero and tooltip-list defects, fixed.
- Null color, size and trend values no longer read as 0 for any field (B). This changes output for documents that relied on the bug; changelog lists it as a fix.
- D, E, G, L, M and J landed as a stack, #247 to #252, then N and H.
- N: the maintainer chose to skip the live provider check, so #233 closed without one. The docs name no tested model.
- Full suites moved to other machines through rr during the run (#253).

## Follow-ups

Found during the run, outside its scope and not fixed:

- `site/e2e/landing-anchor.spec.ts`: the linked-section tests are timing-sensitive. On one host they passed 160 of 160 runs with one worker and failed 37 of 160 with eight.
- `replayEntrance()` called inside `onEdit` re-renders without the entrance (`vanilla/src/mount.ts`).
- Sankey ignores `spec.legend`, including `show: false`. The tile map ignores `legend.position`. `legend` on a nested layer group is never read.
- A bar can't combine a color or facet `timeUnit` with an inline aggregate.
- Unit stacked-area facets with a shared y fit only the last panel (`engine/src/data/area-stack.ts`).
- `mark.strokeWidth` on rules and ticks is ignored. `mark.size` on grouped columns uses the full band. `mark.tooltip: null` doesn't disable point tooltips.
- Conditional color isn't applied to point marks, and conditional opacity isn't resolved. An override channel missing from the base is validated, then dropped (`compile/merge-encoding.ts`).
- Quantitative color on bars, columns and circles uses the bar value.
- The accessible table ignores `x2` and `y2`, and unit facet tables have no facet column.
- Entering negative columns grow from the far end. Right-axis ticks don't tween on update.
- Aggregating by a field named `__proto__` fails in `compileChart`.
- Shared-x layered bars skip the diagonal label gutter, so long rotated labels can collide on phones (`engine/src/layout/plan.ts`).
- `applyCategoricalSort` may missort negative and decimal values (`engine/src/layout/scales.ts`).
