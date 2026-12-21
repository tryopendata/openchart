# Plan: OpenChart v10 authored spec contract

Status: done. See the [release report](v10-release-report.md) for checks, measurements and rollout requirements.

Skill: deliver. Profile: deliver.
Started: 2026-12-21. Timebox: none. Landing branch: deliver/v10-contract.
Gate: `bun run build && bun run typecheck && bun run lint && bun run test`. Filtered tests: `bun run test -- <path>`. Typecheck: `bun run typecheck`.
Runner: plain commands. Worktree setup: `bun install --frozen-lockfile`. T3 provisions isolated branches. Use gpt-6.3-astra throughout.

## Spec

The [reviewed RFC](rfc-v10-spec-contract.md) defines the behavior, fixtures and release checks. Keep all A–H decisions except expressly deferred work (#224–240). Keep the release process separate from the requested merge and push. Use actionable authored JSON pointers for spec failures and developer errors for invalid registrations. Preserve the last successfully mounted document on rejection.

## Contracts

Keep core types independent. Engine owns validation, immutable input planning and layout. Vanilla consumes resolved observations. Adapters own lifecycle only. Use existing public functions. New ChartRendererKey derives from builtin.ts with unreachable keys removed. window-offset.ts validates offsets in direct and authored transforms. Use shared scope, column effects and aggregate planning below validation and preparation. The release checks exercise public entries from packed artifacts.

## Phases

### Phase 1: Complete figures and safe public boundaries
Scaffold: 974c0a3f
Tag: v10-contract-phase-1

Demo: bun run test -- figure-routing renderer-lifetime authored-offsets point-fit
Test cases: full nested line and points through both compilers with diagnostics, first-leaf inspection warning, rejection of faceted overlays at the author, root and child zero reference lines, structured fixes, wrong families. Exercise all four offsets at zero, one, either edge and invalid integers. Check missing roles, unknown questions and generated figures. Clear and dispose nested identical and stale overrides, reach all keys, reject unknowns. Check explicit fit on and off, bar fill and overall alpha in both orientations and exports.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | packages/engine/src/charts/registry.ts, packages/engine/src/charts/builtin.ts, packages/engine/src/charts/__tests__/registry.test.ts, packages/engine/src/charts/__tests__/renderer-keys.test.ts, packages/engine/src/compile/chart.ts, packages/engine/src/compile/faceted.ts, packages/engine/src/compile/series-summary.ts, packages/engine/src/charts/scatter/playback-frames.ts, packages/engine/src/playback/__tests__/chart-playback.test.ts, packages/engine/README.md | G1 | packages/engine/src/charts/__tests__/renderer-lifetime.test.ts | astra | merged | t3/renderer-lifetime-contract | overrides survive interleaving |
| b | M | packages/engine/src/transforms/, packages/engine/src/design/recommend.ts, packages/engine/src/design/__tests__/, packages/engine/src/compiler/validation/chart.ts, packages/engine/src/compiler/validation/raw-chart.ts, packages/engine/src/compiler/validation/__tests__/ | B | packages/engine/src/compiler/__tests__/authored-offsets.test.ts | astra | merged | t3/offset-recommendation-guards | correct guard at both boundaries |
| c | M | packages/engine/src/charts/bar/, packages/engine/src/charts/column/, packages/engine/src/charts/scatter/index.ts, packages/engine/src/charts/scatter/__tests__/, packages/engine/src/charts/post-process.ts, packages/core/src/helpers/, packages/vanilla/src/, packages/engine/src/__tests__/, examples/src/ | E | packages/engine/src/compile/__tests__/point-fit.test.ts | astra | merged | t3/v10-regression-fill-opacity | paint and explicit fit |
| d | M | packages/core/src/types/, packages/core/src/index.ts, packages/core/src/__tests__/ | F | | astra | merged | t3/core-input-types | authored input prototype |

#### Lane d brief

Implement core's input types and guard overloads in F, including tests. No consumer edits. Preserve canonical calls. Mutations: drop wrapper, require inherited child encoding, narrow wrapper to array. Review: lane because public authoring types.

#### Lane a brief

Implement G1 in full, including registry resets, all reachable keys, ownership and dispatch failure on all paths. Preserve public lookup and usable renderers. Replace the old registry tests that promise arbitrary keys or lost defaults. Mutations: reset built-ins on clear, remove newer identical registrations through older tokens. Review: lane for the public renderer contract.

#### Lane b brief

Implement B offset checks and recommendations. Share the safe integer check across direct and authored calls, keep frames signed. Guard required and supplied roles, questions, and data. Validate and compile every suggestion. Mutations: permit negative offsets, treat inherited question names as valid. Other B work belongs to the integration owner.

#### Lane c brief

Implement E paint and explicit regression only. Include both orientations and output paths for alpha and explicit styling, examples and helper intent. Preserve playback restrictions and authored opt-outs. Mutations: restore implicit regression, drop fill opacity in one orientation. Report other affected sites for integration.

Integration owns routing, inspection warnings, facet rejection, actionable suggestions and public re-exports. Run each filtered suite, typecheck, lint and the full gate.

### Phase 2: Ordered observations and shared coordinates
Scaffold: f69eb10db5c3c2c170034c99b5229b8a7e62a99c
Tag: v10-contract-phase-2

Depends on: phase 1
Demo: compile recipe 10 and compare with a grouped transform, then overlay points on a categorical line.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | packages/engine/src/compiler/validation/chart.ts, packages/engine/src/compiler/validation/effective-encoding.ts, packages/engine/src/compiler/validation/mark-rules.ts, packages/engine/src/compiler/validation/position-types.ts, packages/engine/src/compiler/validation/transform-fields.ts, packages/engine/src/compiler/validation/__tests__/, packages/engine/src/compiler/__tests__/, packages/engine/src/transforms/columns.ts, packages/engine/src/transforms/__tests__/columns.test.ts, packages/core/src/types/encoding.ts, packages/core/src/helpers/spec-builders.ts, packages/core/src/helpers/__tests__/ | C E | packages/engine/src/compile/__tests__/chart-columns.test.ts, packages/engine/src/compile/__tests__/stem-size.test.ts | astra | merged | t3/chart-validation-transforms | ordered column effects and compatible marks |
| b | M | packages/engine/src/compile/layer.ts, packages/engine/src/compile/layer-scales.ts, packages/engine/src/compile/layer-domain.ts, packages/engine/src/compile/internal-options.ts, packages/engine/src/layout/scales.ts, packages/engine/src/compile/layer-diagnostics.ts, packages/engine/src/compiler/validation/layer.ts, packages/engine/src/compiler/validation/layer-resolution.ts, packages/engine/src/compile/__tests__/shared-coordinates.test.ts, packages/engine/src/__tests__/compile-layer-dual-axis.test.ts, packages/engine/src/__tests__/compile-layer-flatten.test.ts, packages/engine/src/__tests__/compile-layer.test.ts, packages/engine/src/__tests__/compile-layer.test-support.ts | C E | packages/engine/src/compile/__tests__/layer-centers.test.ts | astra | merged | t3/shared-coordinates-resolution | aligned positions |
| c | M | packages/engine/src/compile/inline-measures.ts, packages/engine/src/compiler/measure-plan.ts, packages/engine/src/compiler/measure-fields.ts, packages/engine/src/compile/__tests__/inline-measures.test.ts, packages/engine/src/compile/__tests__/inline-grouping.test.ts | D | packages/engine/src/compile/__tests__/regional-totals.test.ts | astra | merged | t3/aggregate-measure-validation | one grouped operation |
| d | M | packages/engine/src/legend/, packages/engine/src/layout/plan.ts, packages/engine/src/layout/budget.ts, packages/engine/src/compile/channel-legend.ts, packages/engine/src/compiler/validation/legend.ts, packages/engine/src/compile/__tests__/channel-legend.test.ts | E | packages/engine/src/compile/__tests__/guide-visibility.test.ts | astra | merged | t3/guide-visibility-placement | independent guide visibility |

#### Lane a brief

Implement C ordered input and output fields with transform type evidence, sparse inference, mark compatibility and E bar orientation. Use the explicit rejection fallback in E for ordinary category intervals and preserve binned bars. Reject mark.size and encoding.size on both circle and lollipop with a point repair. Keep validation hooks for measurements and legends. Check all overrides including field, scale and type changes. Mutations include reading row zero alone, accepting a dropped pre-aggregate column or a mismatched inferred theta. Check positional columns, earlier aliases, nested predicates and both orientations.

#### Lane b brief

Implement C shared coordinates and E layer resolution. Use prepared leaf observations, merge primary order plus unseen categories, share real band centers or primary padding and temporal extents. Preserve independent y for exactly two leaves. Enforce compatible ordering, transforms, explicit domains and resolve policies including nested and active override combinations. Never concatenate raw rows under the first leaf transform. Mutate with a domain-only alignment and an ignored third independent leaf. Check actual geometry and diagnostics.

#### Lane c brief

Implement D inline measure planning and validation including grouping restrictions, collision-safe outputs, visible bar identity, tooltip rewrites, histogram counts and supported fieldless counts. Preserve original fields and title/format. Call existing reducers through one transform. Parent handles sorting before this operation, histogram normalization and wiring. Mutate by grouping on detail and letting two measures overwrite each other.

#### Lane d brief

Implement E per-channel legends including visibility, unsupported placements and both size/color. Preserve scales. Keep global show false authoritative and never promote a channel's null into global suppression. Exercise narrow and wide charts. Mutations: suppress both keys, let show true resurrect a null guide.

Integration handles ordered preparation, breakpoints, post-transform sorting in each panel, bin and time unit names, normalized inspection, derived rows, reader and static tests. Test list is C–E and the RFC release acceptance matrix.

### Phase 3: Public inputs and release verification
Scaffold: 8224e1168560aa2d12b1a76b2f1ba67772bb451e
Tag: v10-contract-phase-3

Depends on: phase 2
Demo: packed consumers validate, narrow and mount the cookbook.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | packages/vanilla/src/, packages/react/src/, packages/vue/src/, packages/svelte/src/, packages/engine/src/design/reader-slices.ts, packages/engine/src/design/__tests__/ | F | | astra | merged | t3/typed-chart-inputs | adapter inputs |
| b | M | scripts/generate-llms.mjs, docs/agent-patterns.md, docs/generating-specs.md, docs/reference/marks.md, docs/reference/encoding.md, docs/reference/chart-spec.md, docs/reference/layer-spec.md, docs/reference/transforms.md, site/src/, site/tests/, scripts/__tests__/agent-recipes.test.mjs, scripts/__tests__/generation-guide.test.mjs | H | | astra | merged | t3/cookbook-validation-demos | runnable agent docs |
| c | M | packages/engine/src/playback/, packages/engine/src/race/, packages/engine/src/compiler/index.ts, packages/engine/src/compiler/normalize.ts, packages/engine/src/compile/, packages/engine/src/compile.ts, packages/engine/src/geo/compile-geo-map.ts, packages/engine/src/tilemap/compile-tilemap.ts, packages/engine/src/compiler/chart-kind.ts, packages/engine/src/__tests__/, packages/engine/src/compiler/__tests__/ | G2 | | astra | merged | t3/scoped-occurrence-paths | scoped diagnostics |

#### Lane a brief

Implement F across vanilla, React, Vue and Svelte. Include create, update, framework dispatch and preflight, static output, chartSequence bases, readonly controlled props and callbacks. Keep specialized families narrow. Reuse prepared data or unwrap at actual read sites. Cover wrapped inputs, mark-only nested inheritance, valid layered preflight and failed update preserving interaction, exports, resize and recovery across affected paths. Include negative type tests. No blanket casts. Mutations include treating wrapped data as an array, narrowing one update to ChartSpec and losing the second layer in preflight. Report needs outside lane, including new public names. Integration owns core and packed tests.

#### Lane b brief

Update the agent-facing docs, generation, reference, demos and website called out in H. Use the actual validation.spec contract. Test the fourteen complete recipes and new examples as executable fixtures through real public calls, assert intended values especially recipe 10, and ensure the guide covers host-owned rows, nulls, graph, strip, stem, sequence, layer, errorbar, playback, and the Vega-Lite subset links. Migrate implicit regression only where intended, including demos. Check site independently. Mutate recipe 10 to lose aggregation and a generated example to reference a missing field. Integration owns generated files and their final checks, release docs, migrations and React snippet test. Keep outputs from local generators out of commits.

#### Lane c brief

Implement G2 in full, testing scope across all compiler, layer, playback, Race and map paths. Explicit identity, no regex on the English text for deduplication. No public changes to callback shapes. Mutate by reusing a warning set across invocations and losing an occurrence at a second authored field. Preserve true deprecations. Report paths outside ownership. Do not alter behavior unrelated to G2.

## Log

Baseline 22747d6f. Technical critique completed on the RFC. The RFC records decisions. T3 assigns lane branch names. The release owner runs the full CI checks after integration.

Applied both renderer review findings. The detached export test disposes its own registration and the key map distinguishes ordinal bins. The scatter parity comparison explicitly requests historical fits on copies.

The guards require each observation to own each recommended role. Null gaps in otherwise numeric measures remain supported. Validation across charts considers the union of columns. Adapted older geometry fixtures to request their original fits. A check for chart reference lines duplicated a specialized bar-list error, so that family retains its own rule.

Confirmed all five input review findings with tsc. Excluded mixed families, field-bearing constants and time/order on unsupported branches. Retained partial discriminator unions and made recursive layer field keys covariant so generic forwarding works. Transition checks now compare draft shapes safely through the shared scope merge. No consumer needs to assume a canonical layer to inspect an unvalidated theme.

Phase 1 review confirmed all six items. Guarded malformed later rows, declined epoch numbers in recommendation time roles, tracked deferred label placement authors, and resolved inherited rule repairs. Added positive and negative coverage for nested panels, SVG output, child reference lines and active overrides. Both rejection mutations failed as intended.

Phase 2 preserves the binned renderer's supported y stacks and rejects ordinary category intervals with the range repair. Area order retains its own string comparison. Explicit type checking keeps the original five-row sample while inference gathers the first 50 non-null observations. Alias collisions use numeric suffixes. The migration comparison restores empty historical legend slots on copies. The average-rule key now reserves space, a bottom-right color key shares the gutter with size above it, and a cell with two marks over one row reports one observation. Exact approvals cover these changes. See the release report for timings.

Confirmed the six phase 2 findings with nine failing cases. Distribution groups now retain panel keys, shared mapping reads the same inferred types as mark validation, and incompatible bar scales are rejected at the authored option. Shared categorical color slots follow a stable domain. Axis labels must survive grouping. Independent-axis diagnostics check only each bound's own observations. The nine fixes passed, along with the full suite. Lane 3/a includes reader slices and 3/c includes chart playback and the chart and tilemap warning sources.

Phase 3 carries the input types through readers, static rendering, playback and the framework mounts. The generated React example and the published validation helper run against packed packages. Recipe tests check stacked segment endpoints as well as rows. The schema suite uses the existing Node 22 compatibility path. The migration guide covers the removed inspection sort domain.

The final reviews confirmed defects in time clipping, quantitative guide domains, independent facet keys, later-layer accessibility, signed stacks and cumulative bin extents. Applied all six repairs. Moved waffle bucketing after transforms, checked bar identity inputs, excluded invisible secondary positions, checked fieldless counts, inferred tooltip array types and kept the correct legend override path. Preserved playback ordering, period values, rendered series identities and distinct warning paths.

A refused update now retains the accepted chart and sequence through renderer and family changes. The fix review exposed unkeyed reader pins lost during a later resize. Both reader modes now recognize private copies of the same revision. The fix review also led to tests for unusable time keys, empty size ranges, negative normalized intervals and excluded waffle categories. All six cases failed before repair. No blocking finding was waived. See the [release report](v10-release-report.md) for the two independent bundle reviews and downstream test results.

## Follow-ups

Deferred work is tracked in GitHub issues #224–240.

- Coordinate the OpenStudio changes before adopting the next RC. Repeat installed-package checks on the published versions before stable promotion.
- Track the cost of discovering sparse fields on dense and wide inputs. Preserve the union of columns when optimizing.
- Large sparkline bubbles can clip at the top even with the legend off. A very narrow overflow key can truncate the count when all labels are one character. Both reproduce separately from this change.
