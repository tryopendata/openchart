# Plan: OpenChart v10

Skill: deliver. Profile: deliver. On resume, re-read shared/lane-dag.md before anything else.
plan_graph: /Users/riley/.codex/plugins/cache/claude-essentials/ce/6.3.2/shared/scripts/plan_graph.py
Started: 2026-12-17. Timebox: none. Landing branch: deliver/openchart-v10.
Gate: bun run build, lint, typecheck, test, check:boundaries, check:library-bundle, check:tree-shaking, check:generated, test:static and test:scripts. See verification.md for browser and site gates.
Runner: plain commands. Filtered tests: bun run test -- path or node --test path. Typecheck: bun run typecheck.
Worktree setup: bun install --frozen-lockfile and bun run build.

## Spec

Adopt [OpenChart v10](README.md) and its linked contracts in full. Publishers get consistent, legible charts with scoped CSS inputs and portable JSON themes. Keep editorial content, data and explicit visual choices intact. Exclude publishing, remote pushes and changes to consumer repositories. Merge locally only on approval.

Error model: preserve the prior view on invalid specs with structured, actionable errors. Invalid option and CSS leaves fall back with diagnostics. Refuse unusable exports with typed errors. No silent data deletion.

## Contracts (scaffold commit)

Use the existing package layers, each mount owns its own lifecycle. The test harness in scripts/verification uses built packages. inputs.json is the immutable corpus. capture.mjs records deterministic headless output. api/ inventories declarations and values. live/ renders bare browser mounts. consumers/ verifies release packages. Each path is an independent executable test boundary. See [public contracts](public-contracts.md), [theming](theming.md), [design](product-design.md), [architecture](architecture-debt.md), [migration](migration.md) and [verification](verification.md) for exact behavior and tests.

## Phases

### Phase 1: Freeze the public, browser and headless controls
Scaffold: e2ff3260b566047f821a6e926936221af5025b46
Tag: openchart-v10-phase-1

Demo: bun scripts/verification/capture.mjs NEW_DIR scripts/verification/inputs.json and node --test scripts/__tests__/*.test.mjs
Test cases: unchanged 49 input digest, both modes and 294 routes, headless and browser consumer declarations, all entry points, missing and leaked exports, mismatched declarations, missing packed files, retained sizing imports, live family controls at phone and desktop widths with resolved dark and light output, failed renders, teardown and multi-mount timings.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | scripts/verification/api/, scripts/__tests__/public-api.test.mjs | public-contracts.md | | opus | merged | deliver/openchart-v10-1a | Reviewed export inventory detects changes |
| b | M | scripts/verification/live/ | verification.md, product-design.md | | astra | merged | deliver/openchart-v10-1b | Live matched controls and timings |
| c | M | scripts/verification/consumers/, scripts/__tests__/packed-consumers.test.mjs | public-contracts.md, .github/workflows/release.yml | | opus | merged | deliver/openchart-v10-1c | Six packages work after packing |

#### Lane a brief

Build a post-build export inventory and regression test covering all six packages and all declared public subpaths, including CSS, schema, sequence, optional and static. Inventory supported names, type/value, owner and deterministic signatures from the actual declarations with the installed TS API. Compare runtime and declarations where executable, cleanly identify optional or framework-only cases. Make regenerated inventory and explicit approvals reviewable, stable and compact. Fail with actionable diffs for drift including missing, extra or changed names, broken targets, and stale declarations. Mutate a supported name away and add an internal leak, then restore both. No API changes. Run node --test scripts/__tests__/public-api.test.mjs and bun run typecheck.

#### Lane b brief

Build a reproducible Playwright capture command with installed tooling and actual local builds. Use the twelve named live cases from verification.md plus remaining mounts from inputs.json. Render bare mounts at 330, 360, 680 light and dark. Record visible screenshots, sizes, timings, fonts, chart identity, errors and cleanup, handle graph/race/Sankey. Include a twelve-chart publisher page for bulk refresh measurements. Detect broken renders and mode mixups through observed results, prove both by temporary faults then restore. No baseline binary commits or changes to product. Record a concise visual assessment of the v9 controls against product-design.md. Run the command in a temporary directory and bun run typecheck.

#### Lane c brief

Exercise pack and install of six built artifacts with actual release dependency rewriting in an isolated temporary directory. Test consumer resolution and execution, root and subpaths, retained facetMinHeight and legendGap caller, framework type imports, optional dependencies and static output without relying on workspace aliases. Keep offline and deterministic using installed dependencies. Test missing artifact and wrong dependency version with restored faults. No product changes. Run node --test scripts/__tests__/packed-consumers.test.mjs and bun run typecheck.

### Phase 2: Separate renderer helpers from public entry points
Scaffold: 6224cd6b14ca3010e433e34a0e993399e51b60f5
Tag: openchart-v10-phase-2

Depends on: phase 1
Demo: node --test scripts/__tests__/subpaths.test.mjs

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | packages/core/src/index.ts, packages/engine/src/index.ts, packages/engine/src/__tests__/, packages/engine/src/charts/, packages/engine/src/compile/layer.ts, packages/engine/src/geo/, packages/engine/src/layout/, packages/engine/src/tilemap/, packages/vanilla/src/ | public-contracts.md | scripts/__tests__/subpaths.test.mjs | opus | merged | deliver/openchart-v10-2a | Migrate audited internal helpers and retire the agreed aliases |
| b | M | scripts/audit-v10-imports.mjs, scripts/__tests__/import-migration.test.mjs, docs/migrating-v10.md | contracts | | opus | merged | deliver/openchart-v10-2b | Audit old imports and document supported alternatives |
| c | M | packages/engine/src/compiler/, packages/engine/src/compile/prepare.ts, packages/engine/src/compile/__tests__/chart-boundary.test.ts | public-contracts.md | scripts/__tests__/publication-controls.test.mjs | opus | merged | deliver/openchart-v10-2c | Chart-only imports omit specialized validators |

Test cases: verify that the same renderer registry services compile and registration. Check public and internal names independently, including the three adapter re-exports, static rendering, browser-only events and ES-only consumers. Exercise a retained import, an internal-only name imported from the old path, type-only and namespace cases, aliased imports and dynamic imports. Prove a packed OpenStudio build. Require unchanged v9 visual output.

#### Lane a brief

Move renderer-only imports in engine and vanilla and their affected tests to the two new named internal subpaths. Keep prior root aliases until the last commit of this lane, then remove only the audited ones. Preserve every supported declaration including documented v8/v9 migration destinations, compiler and plugin exports. A failed import must identify the removed name. Keep public API checks outside this lane. Test the axis, frame, layer, map and annotation suites via bun run test -- axes.test dimensions.test compile-layer.test map-lines svg-renderer annotations and run bun run typecheck. Temporarily break a tick offset and the annotation connector rebuild and prove the affected tests fail. Restore both. No design changes.

#### Lane b brief

Use the audited list below to publish a migration guide and a read-only import audit. Resolve named imports, aliased imports, re-exports and type-only uses with the TypeScript syntax tree. Flag uncertain namespace and dynamic uses. Never rewrite client code to an internal subpath. No mechanical replacement for tuning constants or geometry internals exists, so give supported examples using public compiled geometry, annotation preview and standalone styling. Include the verified sizing exceptions, explicit clarity colors and all affected framework re-exports. Test with an alias and a mixed legacy/supported import, break each detection in turn and restore. Run node --test scripts/__tests__/import-migration.test.mjs and bun run typecheck.

#### Lane c brief

Isolate the validated chart and layer path used by prepareChartSpec from the generic dispatch. Reuse shared semantic validation, normalization and mark checks. Keep the public compile and validateSpec dispatch and every specialized compiler intact. Preserve correct-kind warnings, errors, authored pointers and layer inheritance. Reject wrong-kind inputs with the correct compiler suggestion for all typed families. Keep existing public names and cycles out of the code. Verify that createChart and chartSequence no longer bundle unrelated validators. Avoid copying a second validation implementation. Restore faults that bypass chart mark validation or drop normalization warnings. Run bun run test -- compiler compile-layer chart-boundary, bun run typecheck and the built publication controls.

#### Audited changes

Core moves the numeric constants from responsive/metrics.ts except NARROW_VIEWPORT_MAX. Their owning contract is engine reservation and renderer placement. Keep the public helpers for measuring extents and axis titles. Engine moves refreshConnector, automaticControlPoint and interpolateAnnotationGeometry for rebuilding connectors during transitions, and cubicPath and flowShapeFromPath for map camera updates. Retain the public editing and preview functions and the documented computeArrowheadPoints. Keep related published types. The scaffold owns manifests, subpath builds, resolver aliases, explicit public API approvals and the regression tests for these decisions.

### Phase 3: Publish and exercise the authored grammar
Scaffold: b6122c9c257d02fb43cc116f474a12381c7fb8df
Tag: openchart-v10-phase-3

Depends on: phase 2
Demo: node --test scripts/__tests__/authored-schema.test.mjs and bun run test -- authored-rules

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | scripts/generate-schema.mjs, scripts/schema/, packages/core/schema/, packages/core/src/types/schema-roots.ts, scripts/__tests__/authored-schema-regressions.test.mjs | public-contracts.md, compile/spec-sugar.ts | scripts/__tests__/authored-schema.test.mjs | opus | merged | deliver/openchart-v10-3a | Published grammar covers accepted authored forms |
| b | M | scripts/generate-authored-rules.mjs, scripts/authored-rules/, packages/engine/src/compiler/authored/, scripts/__tests__/rule-generation.test.mjs | public-contracts.md, generate-schema.mjs | packages/engine/src/compiler/__tests__/authored-rules-parity.test.ts | opus | merged | deliver/openchart-v10-3b | Compact structural checkers for each kind agree with Ajv |
| c | M | packages/core/src/styles/, packages/core/src/internal.ts, packages/vanilla/src/theme-style-block.ts, scripts/generate-css-tokens.mjs, scripts/__tests__/token-payload.test.mjs | architecture-debt.md | | opus | merged | deliver/openchart-v10-3c | Runtime does not import catalog prose |
| d | M | packages/core/src/motion/, scripts/generate-motion-css.mjs, scripts/__tests__/motion-payload.test.mjs | architecture-debt.md | | opus | merged | deliver/openchart-v10-3d | Derive timing metadata without bundling unused keyframes |

Keep enforcement and migration in phase 4. The generator consumes the existing committed public schema files in isolation. Run it again after integrating grammar corrections. Do not ship a temporary schema interpreter or require Ajv at runtime. No phase 3 lane edits budgets, approvals, the main entry points, root scripts in package.json or frozen inputs. The landing branch owns integration of generation checks, public signature review and a differential sweep across actual inputs.

#### Lane a brief

Extend the generated public schema to cover valid authored inputs already handled by chart and layer compilation. Preserve existing canonical and all mark-specific restrictions. A chart accepts data arrays and a closed single-key values wrapper, and layers can supply data and channels to child charts recursively. An individual leaf may omit data, encoding or channels provided by ancestors. Document the contextual checks left to the semantic pass. Standalone charts retain required fields. Test valid partial and nested layers, closed wrappers, nested misspellings, mark-specific enums and shorthand. Inspect spec-sugar and current sugar tests for additional accepted forms. Never treat a crashing string channel as shorthand. Keep open dictionaries and arbitrary data values open. Retain compatibility fields including $schema, VL titles, legend and axis forms. Keep graph stagger for now. No hand edits to generated files. Verify both spellings of schema references and malformed inputs against Ajv and the frozen corpus. Prove missing wrapper support and dropped mark narrowing fail, then restore both. Run node scripts/generate-schema.mjs, node scripts/generate-schema.mjs --check and node --test scripts/__tests__/authored-schema*.test.mjs.

#### Lane b brief

Generate compact per-kind runtime rules from packages/core/schema/vizspec.schema.json and sequence.schema.json. Read contracts 0B. The entry scripts/generate-authored-rules.mjs supports default write and --check. Produce deterministic TypeScript inside packages/engine/src/compiler/authored/generated/. Supply named checkChart, checkLayer, checkTable, checkGraph, checkSankey, checkTileMap, checkMap, checkBarList, checkRace and checkSequence functions reachable from compiler/authored/index.ts without pulling unrelated rules into a single import. Each takes unknown and returns the internal AuthoredReport from contract.ts. No public routing in this lane. Only schema-confirmed unknown keys on closed objects in unambiguous branches may populate unknownPaths. Never infer removals for a bad discriminator or payload. Respect allOf, anyOf, tuple arrays, dictionary value constraints, recursive references and escaped pointers. Guard cycles and nonfinite numbers safely. Avoid arbitrary data walks beyond declared constraints and keep authored values intact. Prefer a compact native representation with shared fragments and a small visitor. Reject unsupported schema keywords during generation. Use existing didYouMean and ValidationError. Test all ten kinds against Ajv, including ambiguity, malformed discriminators, invalid arrays, null, nested typos, arbitrary data columns, escaped keys, cycles and unknowns. Mutate a rule away, break an enum and change a generated file. Prove each fails and restore. Verify with node scripts/generate-authored-rules.mjs --check, bun run test -- authored-rules and node --test scripts/__tests__/rule-generation.test.mjs. Measure tree shaking of checkTable versus the full rule set.

#### Lane c brief

Implement the compact runtime token projection in architecture-debt.md. Public CSS_TOKENS and cssTokenDefault retain their signatures and values. Derive the documentation-free runtime data from the same source using the existing generation command and --check. The generator must bootstrap cleanly, including after deleting the generated file. Replace the two CSS_TOKENS iterations in theme-style-block with named internal runtime data from core/internal. Ensure both modes of every token agree, including missing values and the public catalog. Inspect real esbuild consumer imports of createChart, createTable, createTileMap, renderStaticSVG and the public catalog for documentation strings. Prove a changed dark token and a leaked catalog fail, restore both. Record minified and gzip deltas. Run bun run generate:tokens, bun scripts/generate-css-tokens.mjs --check, bun run test -- token-theme-parity theme-style-block and node --test scripts/__tests__/token-payload.test.mjs. No budget changes or CSS output drift.

#### Lane d brief

In a controlled build the ordinary chart, table, tile map and static SVG bundles each carried 6.5 kB of keyframes, descriptions and interpolation helpers solely to calculate two numbers per entrance role at module load. The tile map entry had less than 1 kB remaining. Generate a compact, typed table of geometryFraction and opacityFraction by keyframe from the existing stops using the same settleOffset algorithm. Wire generation and --check into scripts/generate-motion-css.mjs. Keep the full keyframes and public role catalogue available to callers, CSS and GIF. Let ordinary mounts, cleanup timers and static imports tree-shake the full frames. Preserve all public signatures, role order, animation sampling, opacity and timing, and every byte of generated CSS. Avoid an import cycle and verify clean bootstrap from absent generated timing data. Test the actual built bundles for retention on explicit imports and absence on the normal path. Numeric checks must cover every row, including the distinct line opacity and geometry offsets. Prove a changed fraction, stale generated output and reintroduced bundle leak fail and restore all faults. Run bun run generate:motion, bun scripts/generate-motion-css.mjs --check, bun run test -- choreography entrance animation and node --test scripts/__tests__/motion-payload.test.mjs. Report minified and gzip deltas. No budget changes.

### Phase 4: Enforce the authored grammar and migrate v9 documents
Scaffold: d71aa06e4072c94157f2832ac4766ff6dccfb09c
Tag: openchart-v10-phase-4

Depends on: phase 3
Demo: node --test scripts/__tests__/strict-boundaries.test.mjs scripts/__tests__/migration-v9.test.mjs

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | packages/engine/src/compiler/__tests__/, packages/engine/src/compiler/validation/, packages/engine/src/compiler/chart-kind.ts, packages/engine/src/compiler/index.ts, packages/engine/src/compiler/validate.ts, packages/engine/src/compiler/normalize.ts, packages/engine/src/compiler/spec-family.ts, packages/engine/src/compiler/removed-spec-fields.ts, packages/engine/src/compiler/mark-options.ts, packages/engine/src/compile/, packages/engine/src/compile.ts, packages/engine/src/compile-chart-time.ts, packages/engine/src/playback/chart-playback.ts, packages/engine/src/playback/freeze.ts, packages/engine/src/design/reader-slices.ts, packages/engine/src/__tests__/compile-reentry.test.ts | public-contracts.md, authored/contract.ts | scripts/__tests__/strict-boundaries.test.mjs | opus | merged | deliver/openchart-v10-4a | Generic, chart, layer and table routes enforce strict input |
| b | M | packages/engine/src/compiler/kind.ts, packages/engine/src/playback/map-playback.ts, packages/engine/src/graphs/compile-graph.ts, packages/engine/src/race/prepare.ts, packages/engine/src/sankey/compile-sankey.ts, packages/engine/src/barlist/compile-barlist.ts, packages/engine/src/geo/, packages/engine/src/tilemap/, packages/engine/src/playback/map-run.ts, packages/engine/src/playback/__tests__/, packages/engine/src/sequence/, packages/engine/src/__tests__/strict-specialized.test.ts | public-contracts.md, compiler/kind.ts | scripts/__tests__/strict-boundaries.test.mjs | opus | merged | deliver/openchart-v10-4b | Direct and playback compilation consumes raw input once |
| c | M | packages/engine/src/migration/, packages/engine/src/__tests__/migrate-spec-v9.test.ts | public-contracts.md, migration.md | scripts/__tests__/migration-v9.test.mjs | opus | merged | deliver/openchart-v10-4c | Upgrade reports unresolved paths and reversible repairs |
| d | M | packages/vanilla/src/__tests__/, packages/react/src/__tests__/, packages/vue/src/__tests__/, packages/svelte/src/__tests__/ | public-contracts.md, verification.md | | opus | merged | deliver/openchart-v10-4d | Rejected updates leave the last good view usable |

Use compiler/authored/visualization.ts only from generic validation and migration. Every typed SpecKind has a check function and chart-only imports take named checks. Lane a owns structuralErrors and assertStructure in compiler/validation/structural.ts. Retain both signatures. Lane b calls assertStructure(spec, kind.check) on raw typed inputs before sugar, including table via compileKind. Lane b owns compiler/kind.ts and keeps compileKind(spec, kind, wrongTypeMessage) safe for direct calls. Lane a leaves compileTable using that entry. Lane c uses visualizationChecks[family](input) for unknownPaths. CheckSequence is a separate input kind. Only the landing branch edits generated outputs.

The scaffold owns the graph boolean change, generated outputs, the internal authored boundary and migration signatures, direct public smoke tests, and example credit fixtures. No lane edits budgets, public barrels, approvals, generated rules, controls or existing snapshots. Every new invalid input gets a test. Respect stronger semantic checks. Preserve targeted errors for removed fields, illegal marks and incorrect family dispatch. Input failures must never reach a native TypeError. The generic validator and the typed routes must agree on codes and authored RFC 6901 pointers. The landing branch owns the combined full gate, actual public result checks against the rebuilt packages, review of all newly invalid fixtures and bundle checks. Tests dependent on a sibling's implementation are exercised again after integration.

#### Lane a brief

Apply the generated checks to generic validateSpec and compile, compileChart, compileLayer, prepareChartSpec, table, chart playback and direct callers before a transform can drop or rewrite a user field. Keep the chart-only path independent of typed validators. Complete structuralErrors in the scaffold including targeted removed-field and graph stagger diagnostics, and share it with typed compilers. Preserve inferred field types. Handle count shorthand with inherited group-by channels in both parent and child cases. Explicit type chart is an unknown field at /type. Replace the existing positive test with this migration case. An extra mark on a Sankey is also an error. Keep existing targeted diagnostics, semantic validation, warning deduplication and sugar behavior. Eliminate duplicate checking of normalized fields, wrapped data, derived frame specs, synthesized layer leaves and facet views. Validate layer inheritance in context. Keep raw values immutable. No public bypass switches. Validate wrong kinds and malformed discriminators, nulls, primitive type errors, array shape, ambiguous unions, cycles, aliases, inherited typos and arbitrary data columns. Avoid passing cyclic layers to recursive checks. Test stronger data-dependent rules separately. Use a rollback-safe approach to discrepancies with existing tests. Change a fixture only for documented breakage and add a test for the original input. Mutate a nested rule away and move validation past a lossy transform. See the tests fail and restore. Run bun run test -- compiler compile-layer chart-boundary compile-reentry spec-sugar chart-playback and bun run typecheck.

#### Lane b brief

Cover graph, race, Sankey, bar list, geo map and tile map through direct compilers and playback. Wire the scaffold boundary to raw inputs before expansion. Keep the public wrong-kind messages, targeted semantic diagnostics and warning order. Preserve the type-specific entry points without pulling unrelated rules into each bundle. Do not validate generated frames as authored input or repeat the structural pass per period. Do not bypass validation on the typed compileKind entry. Validate sequence companions with checkSequence, retaining their own public result and path conventions, timing, stronger semantic checks and step IDs. Base validation must still see the raw chart. Test compile and prepare paths, malformed untrusted fields, open metadata, data keys and topology, nested misspellings, nulls, discriminators and the two map playback paths. Prove a dropped selector and late validation fail, then restore. Run bun run test -- strict-specialized sequence map-playback tilemap-playback compile-graph compile-sankey compile-barlist race/prepare and bun run typecheck.

#### Lane c brief

Implement migrateSpecV9 beside the v8 helper using the scaffold signature. Work on a copy, never mutate a caller or follow object prototype properties. Use each generated checker's unknownPaths to allow explicit removal only on confirmed closed fields. Preserve ambiguous branches, malformed values, unknown enums, application envelopes, data, open metadata and topology. Keep a reversible SpecRepair for every change and exact escaped JSON Pointers. The default report preserves unrecognized fields. Revalidate the result with validateSpec or validateSequence, translating companion diagnostics into pointers for the migration report. Keep semantic errors and suggestions. Repair graph object stagger to true only on recognized graphs, including empty objects and either graph dimension. Move top-level string source on a recognized chart into chrome.source only when safe and absent, recording both edits for restoration. Preserve conflicting authored sources for review. Keep the v8 repair behavior and styling modes for historical inputs. Skip races in the v8 helper because they first shipped in 9.1. Test v8 to v9 to v10, repeated runs, saved values, prototype-like keys, escaped paths, enums, arrays, payloads, nulls, graph and chart stagger, both dimensions, sequence errors and opt-in restoration. Break the graph guard, the pointer escaping and the opt-in gate separately. Restore each. Run bun run test -- migrate-spec migration/ and bun run typecheck. Use scripts/__tests__/migration-v9.test.mjs against rebuilt packages for independent cases. Generic strict validation comes from lane a.

#### Lane d brief

Exercise the live strict rejection and retry contract through all eight vanilla handles and representative updates in React, Vue and Svelte. Check existing lifecycle tests first and reuse realistic fixtures. Prove a typo in an otherwise valid spec leaves the prior title, marks or cells intact, including after resize and detached export where supported. Keep a focused mark or cell, surviving selection, graph camera and playback position where applicable. Include graph object stagger rejection on the two graph renderer paths. Check a subsequent valid retry, teardown and no new unhandled errors. Preserve the existing error channel in each framework. Avoid timer sleeps, internal call counts and fixture-only fake renderers. Limit this lane to tests. Report real product failures by entry point with a reproducer. Exercise available structural failures in the scaffold and, for integrations still pending, demonstrate the new test fails on the actual acceptance bug before committing. The landing branch will prove these cases after integration. Run bun run test -- lifecycle-contracts strict-update and bun run typecheck.

### Phase 5: Resolve and validate every theme source
Scaffold: ba8a533ad2823e693c94853b9da5fdfbfbfb7163

Depends on: phase 4
Demo: node --test scripts/__tests__/theme-sources.test.mjs

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | packages/core/src/styles/, packages/core/src/theme/validation/, packages/core/src/types/spec.ts, packages/core/src/types/theme.ts, packages/core/src/theme/defaults.ts, scripts/generate-css-tokens.mjs, scripts/theme/, scripts/__tests__/theme-registry.test.mjs, docs/theme-roles.md | theming.md, architecture-debt.md | scripts/__tests__/theme-sources.test.mjs | opus | merged | deliver/openchart-v10-5a | One registry, public snapshot type, checks and generated role table |
| b | M | packages/core/src/theme/scope.ts, packages/core/src/theme/resolve.ts, packages/core/src/theme/dark-mode.ts, packages/core/src/theme/merge.ts, packages/core/src/theme/ramps.ts, packages/core/src/theme/__tests__/, packages/core/src/theme/resolution/ | theming.md, product-design.md | scripts/__tests__/theme-sources.test.mjs | opus | merged | deliver/openchart-v10-5b | Resolve sparse host, authored leaves and modes once per scope |
| c | M | packages/engine/src/compile/, packages/engine/src/compile.ts, packages/engine/src/compile-chart-time.ts, packages/engine/src/compiler/, packages/engine/src/barlist/, packages/engine/src/geo/, packages/engine/src/graphs/, packages/engine/src/playback/, packages/engine/src/race/, packages/engine/src/sankey/, packages/engine/src/sequence/, packages/engine/src/tilemap/, packages/engine/src/table/, packages/engine/src/design/, packages/engine/src/__tests__/ | theming.md, architecture-debt.md | scripts/__tests__/theme-sources.test.mjs | opus | merged | deliver/openchart-v10-5c | All headless families validate per source and emit one diagnostic per issue |
| d | M | packages/engine/src/layout/plan.ts, packages/engine/src/layout/frame.ts, packages/engine/src/layout/__tests__/, packages/engine/src/endpoint-labels/, scripts/verification/endpoint-benchmark.mjs | architecture-debt.md, verification.md | | opus | merged | deliver/openchart-v10-5d | Reuse prepared endpoint rows only within one layout plan |

Work against v9 visual values. Follow theming.md and architecture-debt.md in full for slice 1. Keep existing authored JSON and TS, export HostThemeDefaults through core and support hostTheme in CompileOptions and StaticRenderOptions. No browser probing or automatic mode changes in this phase. No changes to public barrels, approvals, budgets, frozen controls or snapshots by lanes. The landing branch owns those together with static SVG, PNG, sequence stills, headless consumers, final schema and LLMS generation, docs and all cross-package checks. The scaffold defines the named internal exports and option types. Its stub behavior is deliberate. Lanes can exercise their contracts independently of the final implementation by passing valid data, checking public effects against a real control and reporting exactly the cross-lane failures left for integration.

Core internal contract. checkThemeOverrides(input, prefix) and checkHostDefaults(input, prefix) return { value, issues }. Every issue has a path including prefix, a message and suggestion. Use /theme and the actual nested path in a spec, /options/theme for compile options and /hostTheme for headless host input. The checker omits invalid leaves from value. Lane a supplies the compact HOST_ROLES map keyed by CSS name. Each row carries a path of typed segments plus kind and bounds. Lane b owns resolveThemeScope({ specTheme, theme, hostTheme, darkMode, locale }) over checked inputs. Lane c runs the checkers before combining inputs and calls resolveThemeScope in resolveCompileTheme. Core does not depend on engine. Static paths forward the same options including callbacks. The landing branch owns integration edits when an added role requires an adjustment outside a lane.

#### Lane a brief

Extend the catalog and token generator for all existing shared roles including title, body, source, subtitle, eyebrow, tick, endpoint, chrome, annotation, semantic colors, focus, tooltip, legend, map, spacing, radius, reference surface and six stroke and fill slots. Reuse typed leaves. Classify every property in a generated table with defaults, kind, bounds, consumers, effect on measurement, clear and derivation rules. Classify motion and pure UI utilities separately. Preserve CSS_TOKENS and cssTokenDefault contracts, current values, generated CSS behavior for existing mounts and standalone bootstrap. Generate a compact projection and derive HostThemeDefaults without a string index. Keep prose out of ordinary bundles. Any necessary new shared leaf must be optional, documented, validated and accompanied by v9-equivalent defaults. Coordinate via the documented typed paths. Do not introduce visual changes or set publisher variables on the root ahead of the browser phase.

Implement core checks on unknown input before merging. Include safe font lists, sizes, finite weights, nonnegative spacing, radius, color expressions, arrays, pairs, logo, ramps, allowed null clears, locale and nested objects. Preserve explicit zero when permitted. Reject unsafe delimiters, prototype keys, cycles and malformed arrays without throwing. Drop an invalid pair or array atomically, preserve siblings and original inputs, retain valid authored CSS expressions allowed by today's contract. Keep CSS host values concrete. Verify each role in both modes, valid and invalid, including unsafe declarations. Run bun run generate:tokens, bun scripts/generate-css-tokens.mjs --check, bun run test -- token-theme-parity theme/validation config-parity and node --test scripts/__tests__/{theme-registry,token-payload}.test.mjs. Break a path, an unsafe input check, a dark token and a generated projection separately and restore. Report bundle sizes.

#### Lane b brief

Implement the complete resolution algorithm of theming.md in core, including the common resolveThemeScope entry and compatible public resolveTheme and adaptTheme without changing their public signatures. Use the scaffold HOST_ROLES paths, special-case only real derived semantics. Preserve authored leaves equal to defaults, light/dark pairs, sparse slots, explicit palette fills, intervals, extended palettes, clear, undefined and zero. Resolve specificity and background once, preserve transparency, compute neutral ramp and dependent roles using the effective surface, preserve authored dark-canvas behavior. No mutation, stale inherited values or double adaptation. Keep the custom base argument and public merge behavior. Test all combinations of host, spec, option, explicit marks, defaults and both modes for representative inputs, including conflicting general and specific sizes, equal defaults, one-sided palettes, removal and repeated toggles. Test provenance and dark mode for nested overrides. Run bun run test -- theme/ chrome-theme token-theme-parity. Break source order, a sparse fill and an equal-default override separately, see failures and restore. Do not change v9 expected output without a specific explanation and regression.

#### Lane c brief

Route all engine entry points through one checked theme resolution path, including chart, layer and facet, graph, Sankey, geo map, tile map, bar list, table, race preparation and layout, sequences, playback and direct frames. Follow architecture-debt.md validation and diagnostics and theming.md measurement and scope. Keep semantic checks and targeted spec paths including nested layers. Delete duplicate hand lists after parity. Avoid loading unrelated validators. Use the scaffold core helpers. Maintain distinct spec errors and non-spec warnings, code theme.invalid-override, severity warning, status failed, origin author, real viewport, exact escaped path. Buffer pre-layout issues and emit once per accepted operation despite retries, layers or frames. Prefer onDiagnostic and use onWarn as fallback. Keep old warnings, locale, watermark and behavior. Ensure race color slots resolve against the active palette length. No console additions. Test invalid override and host defaults for all families, sibling fallback, both callbacks, scope and dark mode, frame changes, direct calls, nested paths and no NaN or unsafe output. Run bun run test -- theme compiler compile-layer race/ map-playback tilemap-playback sequence and node --test scripts/__tests__/theme-sources.test.mjs against the build. Break the graph path, repeated diagnostic deduplication and the priority order separately and restore. The scaffold only handles the minimal vertical example before lanes a and b land. Document any tests needing the combined build.

#### Lane d brief

Implement only the endpoint optimization in architecture-debt.md. Create a lazy compile-scoped lookup for eligible rows, thread it through frame and prediction paths, and retain fresh measurement for distinct scale type, geometry, fonts, locale and names-only fitting. Keep clipping, stacking, highlight, layer, facet, series ordering and per-compile boundaries intact. No module cache, public signatures, spec mutation or layout state. Run bun run test -- endpoint-labels layout/plan layout/frame and node scripts/verification/endpoint-benchmark.mjs before and after a rebuild, plus node --test scripts/__tests__/publication-controls.test.mjs. Use temporary instrumentation to prove one preparation per input and record the counts alongside comparable timings, no permanent debug hooks. Test full geometry, label text, controls and ordering for tiny widths, temporal precision, gaps, hidden series and independent layers. Mutate grouping and reuse across a changed input, prove failure, restore. The landing branch will repeat the timings without concurrent work. Keep this a separate revertible commit.

### Phase 6: Prove publisher CSS in real charts and tables

Depends on: phase 5
Demo: verify prove publisher css in real charts and tables with the linked verification matrix.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | packages/vanilla/src/theme/ | contracts | | opus | pending | | Scoped CSS reads, effective writes and shared subscriptions |
| b | M | packages/vanilla/src/mount.ts, packages/vanilla/src/table-mount.ts, packages/vanilla/src/renderers/ | contracts | | opus | pending | | Chart, canvas, tooltip, table and export pilot |

### Phase 7: Carry appearance through all mounts and exports

Depends on: phase 6
Demo: verify carry appearance through all mounts and exports with the linked verification matrix.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | packages/vanilla/src/ | contracts | | opus | pending | | Remaining families, static output and atomic update binding |
| b | M | packages/core/src/styles/, scripts/ | contracts | | opus | pending | | Complete output token migration and verify coverage |

### Phase 8: Unify adapter updates and preserve interaction state

Depends on: phase 7
Demo: verify unify adapter updates and preserve interaction state with the linked verification matrix.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | packages/react/ | contracts | | opus | pending | | React components and hooks |
| b | M | packages/vue/ | contracts | | opus | pending | | Vue components and composables |
| c | M | packages/svelte/ | contracts | | opus | pending | | Svelte components and stores |

Phase 4 review requirements for the shared binding and each adapter. A held invalid draft must not replace the last committed spec during structural changes, a graph dimension edit, theme replacement or a generic Visualization family switch. React must route an invalid type discriminator to onInvalidSpec before selecting a new child. For each framework, apply appearance changes to the accepted Race when the rejected draft is unchanged, without replaying the rejected update. A single rejected combined update leaves both accepted inputs intact. Prove corrected retry, exported output and reader state. Test components and hooks, including useTable controlled sort, search, page and selected element updates without losing cell focus. The first three are release blockers.

### Phase 9: Choose and implement the publication design

Depends on: phase 8
Demo: verify choose and implement the publication design with the linked verification matrix.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | packages/core/, scripts/verification/live/ | contracts | | astra | pending | | Compare real alternatives and choose roles |
| b | M | packages/engine/ | contracts | | astra | pending | | Family fitting, baseline and typography |
| c | M | packages/vanilla/ | contracts | | astra | pending | | Renderer fidelity, opacity, interactions and exports |

### Phase 10: Promote defaults and verify the upgrade

Depends on: phase 9
Demo: verify promote defaults and verify the upgrade with the linked verification matrix.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | docs/, site/ | contracts | | opus | pending | | Document design, theming, migration and examples |
| b | M | examples/, e2e/ | contracts | | astra | pending | | Review live stories and visual baselines |
| c | M | scripts/, packages/ | contracts | | opus | pending | | Verify release artifacts, generated output and reversibility |

## Log

Base 8a297532. Prior technical critique and subsequent audits incorporated. The landing checkout stays bound to the active thread so isolated tasks inherit the committed scaffold. Separate control checkout for v9.

Phase 1 evidence at 8a297532. The 294-case replay matched the published digest and all 282 static outputs parsed. The unit gate passed 14,849 tests, 3 expected failures and 4 skips. All 81 public CSS tokens have references in source, alongside private properties and generated name prefixes. The 6,000-row benchmark measured 42.49 ms median and 47.40 ms p95 on Node 24.21.0 with concurrent browser verification. Recheck in a paired run before drawing performance conclusions.

The consumer audit covered named imports plus text searches in the six packages, examples, site, docs, OpenStudio, OpenData and the MCP app. OpenStudio at a39bf0bc still starts tables with clarity. Retain its deprecated export for compatibility until a downstream switch is verified. Keep facetMinHeight and legendGap for automatic sizing and NARROW_VIEWPORT_MAX for the v9 migration path. An isolated copy of the downstream web app passed its typecheck and production build using released v9.18.1.

1/b accepted the separate publisher benchmark and per-layer visibility controls. Repeated captures matched all 84 image hashes. Review the unintended race headline fallback, Sankey halos and graph edge contrast in phase 9.

The schema preflight passed all 382 site examples and nine OpenStudio samples. Of 371 gallery specs, two cast top-level source into a ChartSpec. The title and subtitle render, but the credit silently disappears. In phase 4 preserve the original invalid examples as regression inputs and move their credits to chrome.source. Offer that repair only when there is no authored source conflict.

A throwaway split of the chart-only semantic pass reduced a minified browser chart import from 906,150 to 832,184 bytes and preserved all 294 render results. Use this headroom for structural validation. The static import saved only 11,212 bytes because it must support every static kind. Test individual entry budgets again before accepting the rules.

1/c accepted offline installation from packed release files with frozen third-party links. Fix the two missing D3 type dependencies before phase 1 closes. The isolated OpenStudio production build and v9 site checks passed. All Playwright projects on the v9 control finished with 921 passes and 23 project-specific skips.

1/a accepted the compact inventory and exact approvals. Runtime loading is supplemented by static export checks for browser-only entries. Isolated package tests cover framework rendering and compilation. The declaration fixes now pass strict consumers across Node 22.12, 24 and 26.

Phase 1 review. Reproduced and fixed all three findings. The inventory now follows unexported types from public declarations with a recursion guard. Required-field mutations on BaseChartSpec and AnnotationBase both fail. The sequence entry compiles without DOM ambient types. The v9 render control reports a digest per route, width and mode. Hiding one bar chart identified exactly the affected case. React JSX return annotations make declaration output identical in clean and pre-existing workspaces.

Phase 1 recheck confirmed all fixes. Both suggestions were reproducible with injected faults. A public name in a different declaration no longer hides a private base, and sequence browser types are asserted directly. The phase 2 scaffold flags 85 expected root removals still pending. Its tree-shaking checks caught seven unrelated validators on both chart-only imports.

Phase 2 preflight. compileChart accepted a top-level data.values wrapper, but both schema and validateSpec rejected it. compileLayer and validateSpec accepted leaves inheriting parent data and encoding, but the schema rejected them. A string channel passed validation and then threw a native TypeError. Separate publishing and verifying the grammar from enabling it on every input. Regenerate rules after any schema change. This adds a checkpoint before 0B. The token projection moves forward to free space for enforcement.

2/a. Accepted the three-step move, including the independent SVG clearance assertion. The alias-only commit is independently reversible. The first negative packed import test detected AXIS_TITLE_GAP, and ignoring a moved connector endpoint failed the packed public geometry check. Cover untitled right-axis reservation separately.

2/c. Accepted the shared error collector and specialized chart compiler. Pointed the single-pass regression probe at the new normalization entry after six tests failed. Routed public wrong-family errors through the same classifier. A four-pixel right-axis reservation fault failed all three new width cases. A control capture exposed a detached headline during an initial resize. Reacquire the headline once for that specific Chromium error and release the inspection session.

2/b. Retained the deprecated clarity preset for the verified downstream caller. Ambiguous uses require manual review and exit 1. Split the audit into file handling, binding analysis and the migration catalog. An added fixture exposed and now covers shadowed bindings and TypeScript import assignments. The installed consumers exercised each removed name and replacements. All 84 images matched the phase 1 control in both dimensions and SHA-256. OpenStudio typechecking and production build and the examples build passed.

Phase 2 gate. The monorepo passed 14,872 unit tests, three expected failures and four skips, nine static tests, 100 script tests and all package checks. The site passed 3,168 unit and 1,034 built-page tests. A migration example runner failed on Node 22.12 before native TypeScript stripping was enabled. Compile the examples to ESM with the consumer's TypeScript settings and execute them against the actual tarballs. All 26 migration and consumer tests passed on both Node 22.12 and 24.21. A removed binding in one guide snippet failed by name. The chart bundle fell to 812.2 kB from 884.9 kB with unchanged thresholds.

Phase 2 review. Reproduced false clean reports for Vue and Svelte template references and Vue cross-script uses. Flag component namespaces for inspection at their declaration. The three adapter chart bundles now guard against every specialized validator. A deliberate forbidden chart rule tripped each guard. Boundary checks reject renderer-only imports outside the owning sibling source paths. The audit also passed 825 downstream package files. The catalog is hand-authored and independently cross-checked against the approvals.

Phase 2 recheck confirmed all three fixes. All 102 script tests and 1,035 site post-build checks passed. All 921 browser cases passed with the same 23 skips as v9. No baselines changed. All 84 live image hashes and 294 headless results matched. The phase 3 scaffold extracts shared validation collectors from the generic dispatcher as requested in review. The ten structural parity cases failed against the placeholder. The five new wrapper and inherited-layer cases failed against the published schema.

3/d. Accepted the generated geometry and opacity fractions. The control and generated CSS are byte-identical. GIF output still loads all stops as intended. A bundler that inlines dynamic imports also includes GIF support on chart and tile map. Test the eager entry separately under the same lazy import boundary as the size gate.

3/c. The public catalog still contains all documentation. Accepted the generated value projection, including rebuilding matching easing curves. Approved the one sibling-only CSS_TOKEN_NAMES entry. Direct catalog imports remain available. The motion checks now distinguish upfront chart and tile map costs from inlined GIF builds. A fault loading the encoder eagerly failed both cases.

3/a. Reused the canonical chart and layer definitions with aliases for old references. Kept requirements on each named encoding because external consumers can reference those definitions directly. Permit inferred chart field types as tested by compile.test.ts. Restrict fieldless count to the two position channels. All six added checks failed before these corrections and passed afterward. Verified 53 grammar cases and the 49 controls. All 71 motion and GIF browser checks passed. The combined runtime projection saves 10.3 kB per ordinary entry. All 84 live images matched.

Phase 4 preflight. A wider sweep covered 395 gallery fixtures, including 24 graphs. The same two top-level credits failed the schema. Running the legacy v8 migration on all 15 race examples introduced unsupported responsive and chromeLayout properties. Race first shipped in 9.1. Preserve these specs unchanged through the old helper. A nested layer trial caught missing ancestor fields and transform paths with seven new negative cases. Include inherited grouping keys for fieldless counts in leaves. Tests must also retire the old string-channel TypeError and graph stagger expectations.

3/b. Accepted shared, tree-shakeable schema fragments and regenerated after 3/a. All 11,052 real-document and mutated-input decisions agreed with Ajv. Fixed 32 cases where a malformed conditional paint could be misreported as a constant color with an unknown condition. The only extra paths after repair were the four credit instances and the two known properties on each of 15 races passed through legacy migration. Skipping pointer construction for valid opaque rows cut the 50,000-row check in Bun from 3.7 to 0.22 ms and a misspelled mark from 80 to 1.7 ms. Skipping row validation entirely failed the dense wrapper regression. Targeted suites passed 44 Vitest tests and 53 generator tests.

Phase 3 gate. Passed 14,941 unit cases with three expected failures and four skips, 226 script cases, static, generated, type, lint, boundary and bundle checks. The combined branch still matched 294 headless and 84 live v9 controls. The isolated phase 3 checkout passed the demo.

Phase 4 scaffold. Broadened gallery discovery to include graph and race. Updated the two distribution credits with a migration regression. Preserved targeted layer field errors through recursive inheritance, repaired count grouping, and restricted graph stagger to booleans. 411 focused tests passed. The raw public checks and v9 migration probes failed as expected before the lane integrations.

Phase 3 review. Reproduced bad guidance to remove a misspelled mark in a layer. Select the intended branch from a present required discriminator when all remaining incomplete forms forbid it. Trial mode never records removals. String, object and numeric regressions all failed before and passed after. All 47 checker cases passed, and 11,052 outcomes still matched Ajv. Isolated the shared lazy import boundary used by both the payload tests and the size gate.

4, shared cost. Activating the typed check functions retained rules in standalone bundles. Split role metadata by consumer, preserving all 35 public rows, durations, keyframes and CSS byte for byte. Only the browser matcher needs selectors. Three independent bundle regressions failed before the split and dropping the public description failed its positive control. The 75 generator and payload cases and 668 animation checks passed. The pure annotation on the type-name projection restored the engine bare import to 921 bytes. Current chart, tile map and static SVG imports are 797.9, 262.5 and 978.3 kB with existing budgets. Approved only the internal matchers, migration API and graph stagger change.

Phase 3 recheck confirmed both fixes. No further changes from that review.

4/c. Accepted explicit schema-guided removals with escaped own-key pointers, sequence conversion, graph boolean migration and the v8 race correction. The 86 targeted tests passed. Two script checks depend on generic strict validation. Strengthen restoration of a newly created chrome container, safeguard shared payload references and require literal true for removals during integration.

4/c integration. Six additional regressions failed before the change. Repairs now isolate writes from shared payload objects, log creation of missing chrome, preserve conflicting sources for review and require an own boolean true before stripping. All 90 migration cases passed. The packed guide and import checks passed 27 cases. Rechecked 1,230 inputs including 395 upgraded examples, restored both original credits exactly, and compared 11,070 structural outcomes against Ajv without an unexpected removal. Repeat after strict validator wiring.

4/d. Accepted rejection, resize, reader state, export and retry tests through the live mounts and all three adapters. The eight families plus 3D cover the existing locale failure. Fifteen new typo cases need lane a or b. The convenience graph constructor loses the implied dimension on update. React boundaries replace their children after an error, so offer a way to handle a rejected update before it unmounts the committed chart. Check bookkeeping on all adapters.

4/d integration. Reproduced an implicit-dimension 3D retry staying on its original title, then fixed the shorthand and passed 121 graph cases. React error boundaries own their fallback UI. Added an optional onInvalidSpec for handled update failures across components, Visualization, useChart and useTable. Keep the error boundary behavior for unhandled failures. Fixed useTable remounting indefinitely with inline options. Move committed snapshots after success in all adapters. All eleven React paths and four Vue and Svelte duplicate rejection cases failed before the fix, then passed with locale errors. 517 existing framework checks passed. Preserve these behaviors in the phase 8 binding.

- 4/b landed the specialized, playback and companion checks. Keep the targeted explanations when a semantic error covers the same field. Check against generic ordering after 4/a. The sequence structural backstop keeps future grammar changes covered. Restore the documented chromeLayout field on Sankey and bar list before rerunning the combined gate. Audit the old fixture failures against the published types and supported shorthand.

- 4/b integration at a85c132c restored the documented chromeLayout settings, validated raw static bar list heights and deferred SVG IDs until rendering. Added guards for unsafe semantic traversal. Specialized sweep rejected all 3,643 invalid examples in 4,474 inputs. Legacy tests now specify required channel types, preserve rejection cases and check the currently documented grammar. An Opus integration task owns vanilla fixture corrections only, based at e959c299. The public API fault tests now locate declarations in shared chunks and distinguish a missing entry from the resulting private type dependencies.
- 4/a landed generic and chart-family validation before sugar. Consolidate the typed error merger on the shared path, check cycles across all kinds and classify schema omissions against documented behavior before running the whole-library gate.

- Integration at 354e049e corrected specialized mount fixtures, kept the mistakes as literal rejection cases on mount, update and supported exports and reproduced the skipped-destroy canvas failures. The corrected graph fixtures reach cleanup. Verify the opening examples in docs/maps.md and docs/sankey.md and the site fixtures before the phase gate.

- 4/a integration at 32e5dfab exposes supported density order, axis-only calculated density, camera auto timing, breakpoint field and type patches, and layer chrome budgets. One diagnostic path now covers typed and generic compilers. Non-enumerable error details distinguish invalid drafts from renderer errors in React. A differential sweep identified null youDrawIt on lines, now covered. Retain the raw serialization cause for sequences.
- 38742df2 corrected invalid interaction fixtures. Static serialization now preserves the sequence cause. Review the four historical layouts affected by the new source repair without changing the frozen v8 data.

- 01c855da brings chart fixtures in line with documented responsive settings, labels, selection and gradient-independent options. Preserve the rejected inputs as regression tests and reject an explicit null connector. Use false to disable it.

- Pinned the new credit in exactly four historical layouts after chaining both migrations. The 1,984 migration checks pass. Only the four fill discriminators changed in the gradient snapshot. Five browser failures identified a missing nominal map key type. WebKit sampled the seam before its animations registered, so wait for both timings on the same render, as the adjacent case does, and retain all delay and duration checks.

- 2135f319 corrects the Playground verdict and source locations, thumbnail transformations, invalid site fixtures and quick starts. Follow up on wrapped row pointers and map field codes at the shared compiler boundary.

- The input sweep at 08ac567c plus the integration fixes rejected all 8,770 malformed inputs in 11,070 trials. The 118 additional semantic rejections cover missing columns, empty inputs, color and link safety, map features, incompatible channels, numeric and timing bounds. Guarded malformed discriminators, cyclic channels and null transforms after reproducing native exceptions. Expand inherited counts per leaf so generic compilation agrees with the renderers. The focused 1,530 checks passed. The scaled-host fixture also needed a typed map key.

- The chart differential test exceeded five seconds during a concurrent browser run. Split the sweep by closed object so a failure identifies its branch, retaining every mutation and the existing timeout. All 611 cases passed and substituting the table validator for the chart validator failed the targeted branch.

- 4510ef42 shares repeated property runs and required lists. The isolated build saved 8,338 minified bytes per static entry. Keep the 35% family rule limit on incremental bytes above the fixed visitor, the independent chart marker check and all absolute entry budgets. Compare every generated field and key order against the compiled grammar. The first 944 browser cases had 894 passes, 23 environment skips, 24 untyped map-key failures and three timing or navigation failures. Rerun those files across projects after integration.

- Only force layout is implemented in either graph dimension. The v9 graph type and schema offered two algorithms the semantic validator rejected. Narrowed both contracts, corrected the guides and reproduced the schema mismatch before fixing it. Layer playback was already unsupported. Assert the exact semantic rejection at the authored time channel for parent and child input and retain the standalone positive control. All 114 schema and generator cases passed.

- 7fbcfd06 keeps live animation timing, keyframes and settle tables out of static SVG and PNG. The isolated build saved 11,350 bytes per static entry. Static and live tests now check both sides of that split. The complete motion defaults and affected invariant files passed on rerun (121 passed and three standard skips), including all 27 prior failures. The WebKit seam case passed five more repetitions. The WebP suite passed all 53 on its own after timing out under concurrent load.

- fbb33409 remaps wrapped row errors through the original values key and deduplicates inherited errors. The change also distinguishes absent, malformed and empty map field names. The landing branch will apply the same rule to lines, overlay colors and time channels. The overlapping chart validator and strict input tests merged cleanly with the null transform guard and malformed discriminator cases intact.

- Seven further fixtures exposed the same diagnostic distinction on line endpoints, point colors, region and point time, and playback keys. Use a shared field classifier and emit the missing playback key error only for absent keys. Deduplicate through one shared error helper. All 411 targeted cases passed.

- The API gate rejected an accidental motion function on public RenderContext and an altered renderChartSVG declaration. Pass motion directly through ordinary and faceted mark rendering, keeping both original declarations. The rebuilt inventory passed. A production build exposed the race discriminator in 11 thumbnail specs. Preserve the race mark and label shape and validate both tile variants of all 382 demos. The prior unit suite passed 15,825 tests. The corpus accepted all 1,230 inputs and reversed the two repaired source credits exactly.

- Phase 4 at f946a530 passed the full package gate with 15,825 vitest passes, three expected failures, six skips (two new unsupported static routes), 277 script and nine static tests. All 32 demo tests passed again in the detached checkout. No unapproved API changes. Static SVG 979.3/990 KiB, PNG 988.7/1000 and tile map 264.5/266. The site passed 3,177 unit tests and generated 197 pages. Ladle and the packed OpenStudio build passed. Browser run had 894 passes, 23 platform skips and 27 failures. After correcting map channel types and waiting for WebKit CSS settlement, all affected files passed with 121 passes, three platform skips and five further WebKit repeats. All 921 runnable browser cases covered. All 84 live images exactly matched v9 after one transient missing-glyph capture was repeated. All 294 static controls matched, including 282 XML documents.
- Runtime and schema accepted all 1,230 cases (395 gallery, 395 v8, 382 demos, 49 controls, nine Studio), including two reversible credit repairs. Of 11,070 mutations, 8,770 were rejected with zero structural disagreements and 118 additional semantic negatives. Median accepted validation rose from 2.7/5.6/11.4 to 23.9/52.6/65 microseconds for small/dense/layered samples. Rejected medians were 24/54/66. Accepted the cost of checking closed objects below 0.07 ms per sample. The 6,000-row line held at 41.37 ms versus 41.86. Publisher median/p95 was 31.4/36.1 ms versus 30.8/35 in phase 2 and 25.5/30.3 in phase 1.
- Phase 4 live review confirmed the 3D shorthand spread malformed roots. bbeb6b0b preserves the root, including undefined, with independently failing mount and update tests, then 164 passes. Confirmed the adapter remount, generic React discriminator, Race rejected draft and controlled table issues. Require the first three as blockers in phase 8's binding implementation, where recreation and appearance reconciliation are replaced together. Also exclude external state and selected element from table remount settings and prove keyboard focus. No release until these sequences pass.
- Phase 5 scaffold builds and typechecks. The consumer contract passes. The new boundary tests expose 18 failures and all four PNG comparisons fail before integration.

- Phase 4 site acceptance passed all 1,035 post-build checks. Compiler review reproduced malformed range crashes, unchecked breakpoint data changes and loss of nested credits. 5def0e46 checks ranges by channel, reuses the layout merge for validation and leaves nested credits for review. Passed 2,043 related tests, then 47 focused checks including base-only diagnostics. Independent fix review accepted all four code fixes including bbeb6b0b. A reported duplicate inherited range error did not reproduce on two leaves because explainChartInput already deduplicates by code, path and message.
- Phase 5 static integration. PNG uses the compiled theme, with 81 existing controls passing and four publisher comparisons awaiting the compiler. Sequence stills pass themes through compiler checks, preserving the existing result contract for invalid callbacks. The callback mutation broke both tests and the 22 established cases pass. Three new publisher fallback checks intentionally fail until the lanes land.

- 5/d. Merged e24d9c04 after inspecting the lazy per-plan lookup, keys and prediction paths. 533 endpoint and layout tests pass in combination. Reuses only rows, keeping measurements fresh. The remaining summary preflight and figure budget use the same chart and need the same lookup at integration.

- 5/d integration at 7aa05e30. Temporary Bun source instrumentation measured one preparation at 320 and 680 with and without labelSummary (previously two or three). Identical series labels, plot bounds and dense line and bar geometry hashes, 561 tests, six frozen output checks. Alternating the previous tag and candidate 40 times each on a loaded machine gave dense line median 212 to 166 ms and p95 372 to 277 ms. Bar medians 0.291 and 0.285 ms. Remeasure after load falls.
- Reviewed twelve API differences from the phase 5 contract. Added regression coverage for unchecked non-serializable input reaching the default static ID hasher, where a rejected value caused a TypeError even after the option fallback. This awaits the complete checker. Trial Playwright controls for phase 6 reproduced incorrect title color, missed automatic mode changes and absent explicit refresh on both pilot mounts. Started an independent Astra headline comparison for the later design review.

- 5/c. Accepted 9e5bc862. Compilers share checked resolution and report once after success with the operation viewport. Nested operations stay silent. Race now uses the supplied series palette, with warnings emitted at layout. 266 integration tests passed including all 74 new compiler cases. Final provenance, rejection codes and PNG tests depend on the registry and resolver in 5/a and 5/b.

- 5/a. Accepted 68e69159. The registry classifies 93 properties, including 49 shared roles. Existing CSS defaults stay unchanged. Adopt finite positive font sizes and weights, nonnegative spacing and concrete host colors. Browser parsing must normalize modern syntax before checking. Retain the locale warning code and report the real inherited fallback. 493 tests passed after rebuilding core. Title tracking still needs measurement and a shared input in the browser pilot.
- Exploratory headline study. Astra checked 198 Chromium stills across 12 references in /private/tmp/oc10/headline-study. Trial Schibsted Grotesk 700 with Inter 700 fallback in phase 9. The 330px map left Dakota on a third line with both bold options. Verify after tracking is measured. Resolve the inherited race font and phone graph title size before choosing. No default changed.

- 5/b. Accepted 1abb0310 with weakly held source provenance. Host colors are concrete for the selected mode. Authored colors equal to defaults remain authored and dark canvas secondary text derives from the final ink. The 294 v9 controls are unchanged. Updated registry consumers, kept INVALID_TYPE for color shape errors, preserved dimensions supplied by JavaScript callers and restored playback parameter names. Empty palettes now fail on specs to protect consumers that require a first color. Options fall back per field, including v8 chrome strings. The sequence failure test now causes an actual measurement error. All three changed regression tests caught injected failures. 698 focused and 35 script tests pass. Public inventory clean. Consolidating duplicate validation and checking bare import residue before the gate.

- 5 integration. The first combined build retained 1,803 core bytes on a bare import. A pure role factory dropped that to zero for core and internal. Shared scalar and spacing keys and compact generated host descriptors removed 1,441 bytes from createChart and 1,441 bytes from createTileMap. 403 role and resolver cases plus 15 generator and bundle checks passed.

- Phase 5 size review. Accepted 99af60ab tests. Removing specialized logo, paint and ramp diagnostics saved about 4.2 kB but lost 33 tested messages, codes and paths. Keep specialized guidance ahead of the shared check. All four handoff tests passed and broke with de-duplication disabled. A 40-pair benchmark against phase 4 gave 45.55 to 35.04 ms median and 68.68 to 58.68 ms p95 for the six-series line. Bars measured 0.287 to 0.294 ms median. Both matched geometry hashes.

- Phase 5 gate passed. 16,220 units plus 3 expected failures and 6 skips, 304 scripts, 9 static cases, 34 desktop and narrow browser checks and 3,177 site tests. All 84 live controls match and all static SVGs parse. The budget review accepted the 11 measured adjustments. Corrected the size notes, the fixtures for split declaration files and the warning for unreadable locale properties. Generated theme reference and LLM documents are current.

## Follow-ups
