# RFC — A reliable OpenChart v10 specification contract

**Implemented for the next release candidate · 2026-12-21 · Baseline 10.0.0-rc.2, checkout `22747d6f`**

This document records the design and its original rc.2 findings. The [release report](v10-release-report.md) covers the implementation, verification and remaining rollout work.

## Release decision

Hold stable until the release gates below pass. Keep the six packages, the familiar chart grammar and the specialized families. Spend the breaking-change window on meaning, validation and public boundaries. Release a new RC for downstream verification before promoting all six packages together.

The failure that motivates this plan is in [agent recipe 10](../../docs/agent-patterns.md#10-aggregation). With `x.aggregate: "sum"`, both schema and runtime validation succeed. The two West rows (42,000 and 38,000) produce overlapping bars. The expected single bar is 80,000. An agent following the published recipe has no error to repair. Use that recipe unchanged as an acceptance test.

**Contract.** A supported operation must affect the observations, geometry or presentation it describes. An unsupported combination that would distort the answer must produce an actionable error at the authored path. A legal filter that matches nothing can still produce an empty layout. Schema validation checks structure. Semantic validation checks fields, types and combinations. Layout can still report data-dependent or resource failures. Document which boundary owns each result.

| Must land for v10 | Decision |
|---|---|
| Composition and transformed data | Render every leaf, evaluate operations in order and implement positional inline aggregation. |
| Invalid or misleading results | Fix validation and diagnostics, channel visibility, supported mark options and interval handling. Explicitly reject the unsupported cases listed below. |
| Public contracts | Type the accepted inputs, correct the validation result, protect built-in renderers and make regression opt-in. |
| Publishing | Verify generated examples, record migrations and prove consumer compatibility on packed artifacts. |

**Scope control.** One implementation per semantic decision. No new package, remote data source, expression language, persisted version field, permissive compatibility flag or global cache. The approved [v10 public contracts](openchart-v10/public-contracts.md) and [verification plan](openchart-v10/verification.md) remain in force except for the changes explicitly listed here.

## Delivery sequence

Each row is a merge milestone. Split C into scope and field provenance, ordered execution, then scale alignment. Split E by row of its behavior table. Land a failing reproduction and its fix together. Keep the suite green between merges. Run the relevant consumer tests on each change to a public signature.

| Change | Depends on | Deliverable and proof |
|---|---|---|
| A · Controls | RC baseline | Freeze authored fixtures, expected observations, consumer uses and current failures. Establish the comparison procedure below. |
| B · Routing and immediate errors | A | Dispatch supported layers through the whole-figure compiler, reject faceted multi-leaf input, fix offsets and guard recommendation helpers. |
| C · Effective input | B | One source of inherited fields and paths, ordered validation and preparation, correct sorting, inference, breakpoint behavior and shared positional scales. |
| D · Aggregation | C | Equivalent explicit and inline measures with correct grouping, titles, domains and interactions. |
| E · Mark and guide semantics | C, then D for combined fixtures | Intervals, orientation, resolution, per-channel guides, paint, reference lines and explicit regression. |
| F · Published inputs | B–E | One authored type surface from core through consumers, a sound validation result and parity fixtures. Prototype the types during A. |
| G1 · Renderer isolation | A | Removable renderer overrides and protected defaults. Can proceed alongside B–E. |
| G2 · Warning isolation | C | Independent diagnostics using the source paths from C. Coordinate new warnings with D and E. |
| H · Migration and release | A–F, G1 and G2 | Reviewed public diff, saved-document report, runnable documentation, packed-consumer results and new RC. |

If time runs short, defer whole capabilities using the explicit rejection boundaries in D and E. The cookbook sum, basic count, filtered sort, calculated histogram, complete layers and truthful errors are mandatory. Never restore a silent fallback to meet the date.

## A. Reproduce through public boundaries

Build the control revision with the lockfile. Extend the [existing verification inputs](../../scripts/verification/inputs.json) or adjacent behavior suites with small deterministic fixtures. Preserve the RC result separately from the desired assertion. Record the package version, revision, dimensions, locale, theme, diagnostics and stable SVG id prefix. Compare actual values and positions, not just mark counts. Verify each new regression test fails against the old behavior before accepting its fix.

Inventory every use of `.normalized` on a validation result, `compile(layer)`, renderer hooks, implicit regression, inline aggregates, generated field names and the affected guides in examples, site, tests and available downstream projects including OpenStudio. Distinguish documented behavior from accidental output. Include the current API inventory, declaration build time, validation benchmark and entry sizes. Capture the RC tarballs used for comparison. Name any external consumer that remains unverified.

## B. Dispatch the complete document and preserve errors

Use [specFamily](../../packages/engine/src/compiler/spec-family.ts) before inspecting `mark`. Race has both `type` and `mark`. In [compile.ts](../../packages/engine/src/compile.ts), branch on the raw family before single-chart assertion, paint, playback or diagnostic setup. Send layers through the existing `compileLayer` boundary exactly once. Do not route checked leaves back through public dispatch. Preserve wrong-compiler hints for other families. Keep framework bindings responsible for ownership, rollback and recreation.

| Entry | v10 behavior |
|---|---|
| `compileChart(input, options)` | Returns the complete `ChartLayout` for a unit or layer. The time branch remains unit-only. |
| `compileLayer(input, options)` | Remains available for layer callers. Same layout, errors and authored diagnostic paths. |
| `compile(input)` | Retain the tested normalization API. For a layer, validate all leaves and return the first normalized leaf with an explicit warning directing figure callers to `compileChart`. |
| `normalizeSpec(canonical, warnings)` | Retain the low-level canonical defaults helper, including first-leaf behavior. Document its preconditions and emit the same layer warning into the supplied array once. Never use this projection to render a figure. |

**Normalization is for inspection.** Preserve source rows in `compile().spec.data`, even when an encoding refers to a calculated alias. For a row with amount 120 and a field `double` calculated by multiplying by two, the normalized source still has amount 120. The rendered value is 240. Never tell a caller to index a normalized source row by a generated field. Keep the same deterministic alias planning without running transforms in this projection. A data-dependent sort domain belongs to layout. Audit existing normalization consumers before dropping any materialized domain and record the change in the migration guide. Reader values must use the effective mapping for the rendered observations.

Preserve the first-leaf tests in [chart-boundary](../../packages/engine/src/compile/__tests__/chart-boundary.test.ts) and [nested-layers](../../packages/engine/src/compiler/__tests__/nested-layers.test.ts). Keep figure chrome, annotation ownership, theme reporting and the diagnostic patch paths of the layer compiler. A diagnostic callback may observe a compile without changing its output. Exercise [Svelte preflight](../../packages/svelte/src/binding/chart.ts), React, Vue, vanilla sizing, static SVG, Chart and Visualization where available, and family switches. Consolidate duplicate branch selection where the import budgets permit.

**Error protocol.** Extend [authoredChartErrors](../../packages/engine/src/compiler/chart-kind.ts) and use [invalidSpecError](../../packages/engine/src/compiler/validation/collect.ts) for authored failures, including the plain placement failure in [prepareCheckedChart](../../packages/engine/src/compile/prepare.ts). Preserve ordered, deduplicated `{path, code, message, suggestion}` records with RFC 6901 escaping. No rewritten field names in fixes. Existing wrong-family, sequence, playback-data and host-option protocols remain separate.

- For `lag`, `lead`, `diff` and `pct_change` require a nonnegative safe integer offset, default 1. Zero means current row. A zero denominator still returns null. Beyond either edge return null. Reject -1, 0.5, strings and nonfinite numbers at `/transform/0/window/0/offset` before indexing. Share the guard with the publicly exported `runTransforms` and define its errors relative to its transform array. Keep signed window frame bounds separate.
- For [recommendCompositions](../../packages/engine/src/design/recommend.ts), check the question against own keys, the data and role shapes, and required and supplied optional fields. Unknown questions such as `trend` return an empty result with an explanation listing valid questions. An unknown series returns `missingRoles: ["series"]`. Exercise every emitted recommendation through validation and layout in tests. Avoid importing the full compiler into the helper.
- Require exactly one of x or y on `refline`, including zero. Suggest a reference annotation for a constant target rule, the correct color channel or mark paint for `mark.color`, and structured predicates for unsupported string filters.

## C. One effective input per leaf

Build on [inheritLayer](../../packages/engine/src/compiler/validation/layer-scope.ts), [flattenLayers](../../packages/engine/src/compiler/normalize.ts), [sugar expansion](../../packages/engine/src/compile/spec-sugar.ts) and [preparation](../../packages/engine/src/compile/prepare.ts). Extract the pure scope merge below validation and compilation so neither imports the other's traversal. Keep the structural checker first, including cycle and malformed-object guards. Preserve the specialized family descriptors and existing dependency direction.

1. **Resolve scope.** Use the nearest data source, replace inherited channels by channel, concatenate transforms from outermost to leaf, and record the author of each channel, transform and data block. Preserve original mark identity, including histogram and density. Leave chrome, annotations and figure policy with their current owners. Reuse origins for validation, layout diagnostics and patch preconditions.
2. **Select effective channels.** Use the existing [mergeEncoding](../../packages/engine/src/compile/merge-encoding.ts) for channel patches, including nested scale and axis options. Resolve effective scale type before log binning. Apply field and type changes from [breakpoint overrides](../../packages/engine/src/compile/breakpoint-overrides.ts) before deriving fields or groups. Validate base and every authored override, with errors on the changed property. Run the row pipeline only for the selected width. Keep layout and display overrides in their existing phase. Avoid applying a field patch again after generating an aggregate.
3. **Track columns in order.** Start with own keys across the row set, independent of row order. Check inputs before registering outputs, including nested predicates, calculation operands, grouping and sort keys. Share field rules between validation and preparation. Do not execute a window or density calculation in the structural checker. Retain source type evidence across empty filter results. Preserve the existing error for empty authored data. For inferred fields, sample up to 50 non-null observations rather than stopping after 50 sparse rows. Keep current explicit type precedence and mixed-data thresholds. Check the first value arriving on row 51 and the reversed case. Avoid rescanning on every override.
4. **Execute authored transforms** in array order via [runTransforms](../../packages/engine/src/transforms/index.ts). Only then derive encoding bins and time units. Build histogram edges from the transformed field and append counts and normalization in that order. Keep density after the author's transforms. Remove eager sort, prefix bin insertion and parent-level row evaluation from sugar. A transform that needs a bin must declare an earlier explicit bin.
5. **Resolve semantics.** Use the same type inference and mark compatibility functions on explicit and inferred channels, accounting for transform output types. Validate statically knowable mismatches in `validateSpec`. Resolve any remaining value-dependent check against prepared rows before producing geometry. Preserve typed empty results. Accept continuous quantitative x for lines, including [lineChart](../../packages/core/src/helpers/spec-builders.ts), with proportional spacing. Reject a nominal arc `theta` even when inferred. Report the authored `theta` path.
6. **Group and order** as specified in D, then compute stacks, domains and layout. Carry the effective field mapping to labels, tooltips, reader values, exports and accessibility. Keep original input immutable. Share the prepared result inside one compile where possible. A second measurement pass must never consume the first pass's output as raw rows.

| Transform | Fields available afterward |
|---|---|
| filter, downsample | Input fields |
| calculate, timeUnit, bin | Inputs plus declared output or both edges |
| window, joinaggregate | Inputs plus each output. Validate sibling definitions against the input of the step. |
| aggregate, density | Only group fields and emitted outputs, including default density names |
| fold | Non-folded fields and the key/value pair, using defaults when absent |

Maintain one exhaustive transform switch for column effects alongside the executor, with fixtures for all variants. Treat fieldless count as a row operation. Preserve deliberate explicit alias overwrites where the executor supports them. Resolve ambiguous output collisions explicitly. Avoid a full scan for every field, leaf and override. Benchmark sparse and wide inputs using the existing validation benchmark.

### Shared coordinates

[Layer composition](../../packages/engine/src/compile/layer.ts) currently freezes the plot rectangle, but [categorical padding](../../packages/engine/src/layout/scales.ts) depends on mark type. I compiled a four-category line with identical points at 660 × 420. The line's first x was 50 while its point was at 123.375. Freezing just the domain would leave this wrong.

For each shared positional channel, resolve one ordered domain and one pixel mapping from the prepared leaves before drawing. Use the primary order followed by unseen levels in leaf order unless one explicit domain controls it. Union temporal extents even without a bar, preserving any existing half-interval padding. Reject conflicting explicit domains, incompatible transforms or contradictory explicit ordering at the conflicting author. Use band centers for overlays on a band, otherwise use the primary scale's coordinates and padding. Apply the scale to measurement, axes, marks, hit testing and annotations. Keep independent y axes separate. Compare actual centers for identical, reversed and sparse category sets, including a single-point overlay. A shared mapping is mandatory for the ordinary line-plus-point case.

### Facet boundary

For v10 reject a multi-leaf layer containing `facet`, `row` or `column` on any effective leaf at the authored channel. The [SVG renderer](../../packages/vanilla/src/svg-renderer.ts) reads panel marks, while the current layer compiler merges only the outer list. A two-panel line-plus-point example lost all four points this way. Recommend separate figures or one faceted mark. Preserve unit facets and one-leaf facet wrappers with tests for the displayed panels, reader and SVG. Full panel-by-panel composition is deferred.

**Re-entry cases.** Audit [shared domains](../../packages/engine/src/compile/layer.ts), [facets](../../packages/engine/src/compile/faceted.ts), playback's [envelope](../../packages/engine/src/playback/chart-playback.ts), derived pie layouts, sequence states, diagnostics and [reader values](../../packages/vanilla/src/reader-view-model.ts). Separate authored and already prepared inputs with distinct internal types. Preserve the original source for diagnostics. Clear consumed operations on derived rows. Check a non-idempotent calculation, a filtered histogram and an aggregate across these routes where legal. No attached flags on public JSON.

## D. Inline measures and ordering

Replace the one-off [expandCountAggregate](../../packages/engine/src/compile/spec-sugar.ts) with a plan for the effective leaf. Reuse [runAggregate and aggregateRows](../../packages/engine/src/transforms/aggregate.ts). No second statistics implementation.

**Minimum supported contract**

- Implement the current `AggregateOp` set on quantitative measure positions x and y for ordinary categorical bars, lines and points, including both positions on a point. Include inherited channels, facet groups and histogram count. Preserve existing legal fieldless counts on other marks. Count with or without a field counts rows, including null measurements. A supplied field must exist. `distinct` counts distinct values under the explicit operator's rules. Preserve existing null and nonfinite handling for numeric reducers. Do not infer aggregation from duplicates.
- Plan one aggregate step per leaf. Deduplicate identical (operator, input) pairs. Preserve both measures when different. Group by distinct nonaggregated positions, bin edges when present, effective facet/row/column fields and series dimensions the renderer can distinguish. A bar's series dimension is nominal or ordinal color. A line may group by its supported path identifiers. On points, field encodings that define separate observations may group. Do not let a bare tooltip or decorative field silently split a total. Constants add no group. Preserve explicitly requested titles and formats. Use the source field and operation for default labels. Preserve `Count` for fieldless count. Never expose a generated alias as a title.
- A tooltip or description may read a grouping field. A tooltip may explicitly repeat an already planned measure with its operation. Reject an ungrouped raw tooltip, description, key, ordering field or conditional predicate whose values would be lost. Suggest an explicit transform with named outputs or an intentional grouping field. Never silently group a total by an observation id. Validate later field consumers against the post-group columns.
- Reject unsupported inline measures, including combinations with playback identity, nonpositional aggregates outside matching tooltip measures, conflicting bin/time-unit/measure instructions on one position and unsupported mark-specific summaries. Point at the exact channel and suggest an explicit transform. For timed charts include the time and identity fields in the proposed grouping. Preserve current supported explicit transforms.
- Allocate deterministic output names per leaf, reserving source fields, declared aliases, both bin edges and prior generated fields. Preserve `__count` when free. If occupied, use the first free numeric suffix. Pass the actual name to histogram normalization, labels, tooltip descriptors, reader data and normalized projections. Test a user column named `__count` and a real `bin_amount`. Never write generated columns into caller rows.

### Bar identity gate

For aggregate bars, the rendered identity is panel, band (or interval) and visible categorical series. Reject a new subdivision by detail, quantitative color, size or opacity unless it reuses a grouping field that survives and the renderer honors it. Suggest categorical color for an intentional series. Check actual prepared groups before layout too, including explicit final aggregates.

[Group keys](../../packages/engine/src/transforms/aggregate.ts) distinguish numeric 1 from string "1", while [band scales](../../packages/engine/src/layout/scales.ts) can collapse them. Reject ambiguous identities at the responsible field with a suggestion to normalize categories upstream. Preserve deliberate row overlays outside this aggregation contract. Test both bar orientations with a single category, teams red and blue, and values 2 and 8. A detail split must fail, a categorical color split must visibly stack or group, and no split must yield 10. Test mixed-type collisions separately.

### Sorting

Explicit scale domains win. For a listed order keep present values then the remaining values in stable encounter order. Evaluate channel references such as `"-y"` on the transformed records using the target reducer once per sorted category, before subdivision by series. Use the existing sum default when no reducer is specified. Evaluate `{field, op, order}` on those same pre-inline-group records. Count uses row count. Never sum subgroup means. Include binned and derived fields.

Reuse `aggregateRows` for numeric nulls and distinct values. A null measure never contributes a numeric zero. Put groups with no numeric result last in either direction. Keep first-seen order on ties.

Rank across all panels for a shared scale, separately within each panel for independent scales, respecting row and column defaults. Carry derived ranks separately from explicit `scale.domain` through facet partitioning and shared-domain planning. Use the primary leaf's ranked categories followed by unseen levels for a shared layer scale. Preserve hidden-series palette stability and existing domain clipping in [buildRenderSpec](../../packages/engine/src/compile/render-spec.ts). A filtered-out category disappears unless deliberately retained by an explicit domain. Use a fixture with unequal subgroup sizes.

### Control pair

Apply each fragment below to the cookbook mark and rows in place of its encoding and transforms. The two must produce equivalent group totals, domains, formatted values and accessible observations. Separately run the original cookbook with its currency formatting. The explicit version serves as an independent public control alongside fixed expected numbers.

```json
{
  "encoding": {
    "x": {"field": "revenue", "type": "quantitative", "aggregate": "sum"},
    "y": {"field": "region", "type": "nominal"}
  }
}
```

```json
{
  "transform": [{"aggregate": [{"op": "sum", "field": "revenue", "as": "total"}], "groupby": ["region"]}],
  "encoding": {
    "x": {"field": "total", "type": "quantitative"},
    "y": {"field": "region", "type": "nominal"}
  }
}
```

## E. Mark and guide semantics

Share the effective compatibility check between base, layer, override and inferred inputs. Keep [renderer selection](../../packages/engine/src/charts/post-process.ts) in agreement with those rules. Preserve existing named modes such as mirror and histogram. Avoid replacing an authored bar with a different public mark in diagnostics.

| Case | Required result |
|---|---|
| Ordinary bar | Require a supported category/value orientation. Preserve existing temporal and binned cases. Reject two categories or two unbinned numeric positions without a supported interval. Reject a conflicting explicit `orient` and suggest swapping the channels. |
| Category with quantitative x/x2 or y/y2 | Draw the actual interval in either orientation, using shared range geometry. Include both endpoints in domains, tooltip, native title and accessible description. Retain authored endpoint order in the description. Derive bounds with min/max. Test reversed, negative, equal and missing endpoints. Omit incomplete intervals. Never substitute zero. |
| Interval restrictions | Exclude incompatible stack, mirror and extra-endpoint combinations. Keep histogram x/x2 plus quantitative y on its current path. If ordinary interval behavior cannot pass the complete geometry, labels, interaction and accessibility gates, **reject** category intervals in v10 with a concrete `mark: {type:"range", style:"bar"}` repair. Do not ship partial support. |
| Layer resolution | Support shared defaults and root independent y for exactly two flattened leaves with compatible x types. Accept a matching independent axis declaration. Reject conflicting axis requests, independent x/color/size or legend requests and unsupported nested policies where written. Validate every affected breakpoint. Keep the distinct facet capabilities in [compile/faceted.ts](../../packages/engine/src/compile/faceted.ts). |
| Guides | `legend.show: false` hides the whole figure key. Channel `legend: null` excludes that channel even when global show is true. Keep other keys and scales. Retain `legend.position`, with a correction for `orient`. Reject a per-channel placement that cannot be honored by a combined guide. |
| Paint | Make ordinary horizontal and vertical bars honor mark opacity and fillOpacity through their shared mark output. Define the effective fill alpha as existing fill alpha × fillOpacity × overall opacity, each applied once. Check SVG, canvas where supported, static export and highlights. Reject ineffective `size` on stemmed dots with the actual supported radius option or a point example. |
| Regression | In the [scatter renderer](../../packages/engine/src/charts/scatter/index.ts), omitted or false means no fit. Explicit true or a config preserves current fit and styling. Explain that the fit is over rendered points in screen coordinates. Maintain existing time-chart restrictions. Update helpers, examples and baselines that intentionally show a fit. |

Keep the [Vega-Lite aggregate](https://vega.github.io/vega-lite/docs/aggregate.html), [transform](https://vega.github.io/vega-lite/docs/transform.html), [bar](https://vega.github.io/vega-lite/docs/bar.html) and [resolution](https://vega.github.io/vega-lite/docs/resolve.html) references next to the relevant documentation. State OpenChart's supported subset explicitly.

## F. Publish the grammar people can author

Add `ChartInput<TData>`, `LayerInput<TData>` and `VizInput<TData>` to core. Keep canonical `ChartSpec`, `LayerSpec` and `VizSpec` source-compatible wherever these decisions allow. Derive each chart branch from its per-mark encoding and mark definition. Preserve required top-level channels, optional inferred field types, density's special y, fieldless count on x/y, closed `{values: rows}` wrappers, inherited mark-only children and nested layers. Only layer children can rely on inherited data or required channels. Keep typed families as their existing branches. Default the input generics to `DataRow` so `VizInput` works without a type argument. Preserve field autocomplete for known data rows and test calculated aliases.

Use these inputs consistently for chart mounts, updates, static rendering, adapters, dispatchers and supported sequence base charts. Keep `unknown` at parsing boundaries. At consumers that read `spec.data` as an array, share an explicit unwrap or a prepared representation. A blanket cast to the canonical type would recreate the issue. Preserve the narrower capabilities of specialized families. Include contextual inference for inline JSX, Vue and Svelte props, named literals using `satisfies` and typed callbacks.

Change [ValidationResult](../../packages/engine/src/compiler/types.ts) in this major release. Remove `normalized`. Keep `errors` available before narrowing.

```ts
type ValidationResult =
  | { valid: true, spec: VizInput, errors: [] }
  | { valid: false, spec: null, errors: ValidationError[] }
```

`result.spec` is the validated authored input, including a possible data wrapper. To inspect it, narrow the family first and unwrap the data. To render it, choose the family compiler. Update [compile](../../packages/engine/src/compiler/index.ts) and consumers before withdrawing the property. Keep actual normalized return types on the normalization APIs.

Update [isChartSpec and isLayerSpec](../../packages/core/src/types/spec.ts) and the other family guards in the same change. Preserve canonical narrowing for existing `VizSpec` callers. When given `VizInput`, narrow to the corresponding input branch. A discriminator check on an arbitrary record cannot prove canonical fields. Require validation before reading payloads. In packed type tests, `result.spec.data.map` after the chart guard alone and an unconditional read of a child encoding must both fail until the wrapper or inheritance is handled. Test race separately. Audit `isEncodingChannel` so an omitted type remains optional. Keep `StoredVizSpec` as the separate data-stripped persistence contract. Require the host to attach rows before validation.

Ensure a successful typed-family branch really matches its declared type, including optional fields accepted by runtime validation. Add negative type fixtures for stale accesses, wrong marks, omitted top-level data and wrong row keys. Do not promise static enforcement of contextual checks such as column existence after an arbitrary transform.

**Schema.** Reconcile [authored forms](../../scripts/schema/authored-forms.mjs) with the public variants. Keep one structural source for the generated JSON Schema and runtime authored rules. Regenerate through repository scripts. No hand edits to generated artifacts. Exercise one shared literal corpus through tsc, schema, runtime and rendering. Require structural parity for supported literals. Label deliberately semantic failures separately.

## G1. Isolate renderer state

**Renderer contract.** Keep [built-ins](../../packages/engine/src/charts/builtin.ts) immutable and separate from [overrides](../../packages/engine/src/charts/registry.ts). Retain `getChartRenderer(string)` as an optional lookup. Preserve literal keys with `satisfies`. Derive `ChartRendererKey` from reachable dispatch targets, excluding the `histogram` and `density` safety entries. Return targeted registration errors for these two keys. Explain that `bar:binned` also affects other binned bars and `area` also affects ordinary areas. Do not automatically broaden a registration. Test every supported key by compiling an example that reaches it and observing a distinctive rendered mark.

Make `registerChartRenderer(key, renderer)` accept supported keys and return an idempotent disposer. Reject unknown keys and nonfunctions at registration with an actionable developer error. A custom string cannot introduce a grammar production.

Keep overrides in registration order per key, with a distinct token for each registration even when functions are equal. Update the [registry tests](../../packages/engine/src/charts/__tests__/registry.test.ts) that explicitly promise clearing built-ins and accepting arbitrary strings. In tests and examples migrate the save-and-reregister pattern to `try/finally` disposal so it does not retain a stack of obsolete callbacks. Document that a permanent registration lives until disposed or cleared.

Disposing an older entry leaves newer ones active. Disposing the newest restores the next active implementation or built-in. Keep `clearRenderers()` as a deprecated compatibility alias that clears **overrides only**. Stale disposers must never remove later registrations. Keep any full test reset private. Document module-instance scope and prohibit using global registration as a per-request customization mechanism in SSR examples. Verify behavior through engine and adapter re-exports in one packed consumer. Preserve the optional graph 3D entry separately.

Require a renderer in unit, facet, series summary and playback paths that have selected a valid key. A missing built-in is an engine invariant failure with the selected key. Keep empty results for legitimate empty datasets. Inspect real downstream overrides before narrowing signatures. Publish a mapping from supported marks to renderer keys including `bar:vertical`. Keep `ChartRenderer` and the normalized types it references public through v10.

## G2. Scope warnings to the operation that produced them

Replace text matching in [emitSpecWarnings](../../packages/engine/src/compile/spec-sugar.ts) and the layer warning path with explicit internal code, source path and occurrence context. Scope ordinary deduplication to one top-level invocation. Thread that context through repeated preparations and nested layers, keeping distinct fields, series and leaves distinct. Preserve once-per-callback behavior only for intentionally classified deprecations. Keep the current string callback and console fallback. A shared logger must receive two successive requests' data warnings, including a column named `deprecatedGdp`.

Trace the existing string sets and arrays in [generic compilation](../../packages/engine/src/compiler/index.ts), [chart playback](../../packages/engine/src/playback/chart-playback.ts), [map playback](../../packages/engine/src/playback/map-run.ts) and Race. Collect before formatting at these boundaries. Ensure one warning within one preparation and envelope pass, two for distinct authored locations, and a fresh warning for the next invocation using the same callback. Keep existing public warning arrays, design diagnostics and authored errors separate. No import from a specialized compiler to the generic dispatcher.

## H. Migration, documentation and release

Update [the publisher guide](../../docs/migrating-v10.md), change log, [import audit](../../scripts/audit-v10-imports.mjs) and [API approvals](../../scripts/verification/api/approved-changes.json) with each affected change. A valid saved document can change meaning. Run [migrateSpecV9](../../packages/engine/src/migration/v9.ts) on a copy, then compare RC and candidate observations and images. Keep its repair log for actual edits. Provide a read-only review checklist for valid-but-changed output. Never save changes automatically.

| Affected caller | Action |
|---|---|
| Inline sums, counts, sorts and bins | Verify totals and group membership. Use explicit transforms for named outputs. Move dependencies on generated fields into the authored transform array. Remove an accidental aggregate only after checking that individual records were intended. |
| Intervals and conflicting options | Compare both endpoints. Use the supported range mark if the combination is rejected. Resolve dual-axis errors or split the figure. Inspect guide visibility and paint. Split multi-leaf faceted charts into supported figures. Compare overlay centers and review explicit domains that conflict. |
| Existing point chart | For a previously visible, desired fit, change `mark: "point"` to `mark: {type: "point", trendline: true}` or extend its existing object. Review layers, facets and scenes. Never add this to time charts, categorical charts or an explicit opt-out. |
| Validation caller | Narrow `valid`, read `spec` and handle wrapped data. Replace first-leaf figure rendering with `compileChart`. |
| Renderer consumer | Use known keys and dispose overrides. Replace tests relying on erasing all built-ins. Review existing string keys and module boundaries manually. |

Update [the llms generator](../../scripts/generate-llms.mjs), [generation guide](../../docs/generating-specs.md), cookbook, mark and encoding tables, architecture and test maps where touched. Verify root and website examples independently. Teach `force` graph layout, `axis.title`, `point` for a strip plot, `lollipop` for stems, `chrome.title` across families, and `playback` for timing. Include `errorbar`, layer and sequence coverage.

Compile typed React snippets. Replace blanket strict-schema conversion advice with one runnable host-owned-row example. Let the model select from supplied field names, preserve meaningful nulls, attach trusted data, validate and compile. Avoid claims of provider compatibility without a provider test.

### Release acceptance matrix

Exercise behavior in the existing feature suites listed in [the test map](../../docs/test-map.md). Assert full expected results and unchanged source inputs. Record each accepted visual or API difference and its migration. A mismatch outside the list blocks promotion.

| Fixture | Required observation |
|---|---|
| Agent revenue recipe, explicit control, one nested inherited variant | West 80,000, East 103,000, Central 60,000. One value per region in layout, tooltip, static and accessible output. |
| Filter out A=100 and C=77, keep A=1 and B=6, sort by `-y` | B then A. C absent. Explicit domain can retain C. |
| Calculate ten times v, then histogram | Edges and counts match the materialized column. Repeat with per-series normalization, a collision and an empty filter. |
| Detail-only bar split and mixed categories | Rejected with a repair. Categorical color exposes both groups. Unsplit sum is 10 in horizontal and vertical bars. |
| Two measures, nulls, unequal subgroups and a facet | Match hand-computed totals, means, counts and stable order in every panel. No double aggregation on resize. |
| Invalid earlier transform, sparse rows reversed, nominal theta, continuous line | Correct author pointer for missing fields, identical column availability, arc rejected, line x distances proportional for 1, 2, 10. |
| Two layers sharing data and axes | The line and all four points survive, with each center at its line vertex, with and without diagnostics. Multi-leaf facets fail at the facet author before rendering. Valid preflight succeeds across three adapters. Third independent-y leaf fails at `/resolve/scale/y`. |
| Range 2–8, dual color and size legends, opacity, scatter fit | Correct endpoints or the E fallback. Toggling one key leaves the other. Changing alpha changes rendered paint. Only explicit regression adds a fit. |
| Invalid update after a good one | Visible last view, focus, selection where supported, resize, export, appearance and subsequent recovery survive. Include deferred drag, family switching, sequence rejection and time playback where those paths change. |
| Repeated logger, renderer overrides and stale disposer | Independent ordinary warnings across two compiles. A fresh bar after clearing still draws A=1, B=3 and C=4. |
| Authoring corpus | All 14 existing complete recipes plus new negative cases. Check intended outputs as well as syntax. Verify generated guide examples and downstream type narrowing in installed packages. |

**Promotion procedure**

1. Build in dependency order with `bun run build`. Run `bun run test`, `lint` and `typecheck` via Bun. Run `check:generated`, `check:boundaries`, `check:library-bundle`, `check:tree-shaking`, `test:static`, `test:scripts` and `test:packed-browser` via `bun run`. Verify `node scripts/verification/api/cli.mjs check` and the approved delta. Use clean tarballs, including the browser and headless consumers.
2. Run `bun run test:invariants`, `bun run test:visual` and `bunx playwright test --project=a11y`. Inspect changed figures across the [layout sweeps](../../.claude/rules/testing.md), including mobile and manual interaction. In `site` run `make lint`, `make check`, `make test` and `make build`. Check the runnable cookbook in the playground.
3. Compare reference outputs, timing and bundles against A. The Svelte chart import measured 925.7 kB against 926.0 kB in the audit. Protect single-family imports. Require a measured reason and separate review for any budget change. Record exact results and outstanding consumer gaps in the release report.
4. Publish the next RC through the existing release process only after review. Repeat the consumer smoke tests with exact versions. Keep original saved specs and lockfiles. On a regression, hold stable, revert the affected change with its dependents or apply the specified rejection fallback, rebuild and repeat. Never silently rewrite stored documents or overwrite a published version.

## Explicitly deferred

- Keep population `variance` and `stdev`, ISO weeks, point radii in pixels and grouped `stack: null`. Document each difference. Revisit statistical names and new calendar options with a versioned migration. No sample/population switch in this release.
- Keep `circle` behavior until timed circles, connected series, `dotChart` and mark identity have a lossless migration. Keep `race` timing aliases and current conflict checks. Keep map overlay field locations and table role names.
- Defer a generalized per-provider schema product, independent x layers, arbitrary plugins, a public normalized layer AST, a new legend orientation alias, and broad additions to the grammar.
- Break the map playback import cycle and add package-direction checks after stable. Extract pending drag and theme coordination when touching the mount lifecycle next. These maintenance changes can land independently of the v10 interface. Preserve the shared binding and specialized mounts.

## Technical review and disposition

The `ce:devils-advocate` review challenged the first draft against the repository. The decisions above incorporate that review. These checks describe RC behavior, not completed fixes.

| Objection | Independent check and decision |
|---|---|
| Group by every field and bars can hide each other again. | Reproduced with an explicit aggregate over category and team, values 2 and 8. With detail, both rectangles occupy the same band from the same baseline in either orientation. Categorical color separates them. D now tests visible identity and rejects unsupported subdivisions. |
| Layer dispatch alone can still drop panel marks. | Reproduced two lines and four points in the outer layout with only a line in each panel. The [renderer](../../packages/vanilla/src/svg-renderer.ts) and [observer](../../packages/vanilla/src/observation-reader.ts) consume the panels. B rejects multi-leaf faceting. A complete panel merge would require new interactions, domains and guide policy. |
| Equal domains can still yield different positions. | Reproduced even with the same ordinal rows. A sparse point for category B also landed in the middle of an A/B line. C requires shared coordinates. Rejecting all mixed-mark layers would remove a useful, common chart. |
| Family guards and alias access can bypass the new input contract. | A wrapped chart passed `isChartSpec` while `Array.isArray(data)` was false. The [nested-layer test](../../packages/engine/src/compiler/__tests__/nested-layers.test.ts) also requires source rows. B and F retain the inspection contract and fix narrowing. |
| A global sort can accidentally pin all panels. | [Facets](../../packages/engine/src/compile/faceted.ts) select independent axes by direction. D scopes ranking accordingly and uses the same statistics as the marks. |
| Some proposed renderer keys cannot intercept their marks. | An isolated compile reached only `bar:binned` for histogram and `area` for density. G1 excludes unreachable keys and avoids silently widening an override. |
| Warning work cannot start with the registry change. | Generic compilation, chart and map playback each have their own suppression logic. G2 depends on C's origin tracking. G1 remains independent. |

**Review scope.** This review covered the draft. The [delivery plan](v10-contract.md) records later implementation reviews and fixes.
