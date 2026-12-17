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

Depends on: phase 1
Demo: node --test scripts/__tests__/subpaths.test.mjs

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | packages/core/src/index.ts, packages/engine/src/index.ts, packages/engine/src/__tests__/, packages/engine/src/charts/, packages/engine/src/compile/layer.ts, packages/engine/src/geo/, packages/engine/src/layout/, packages/engine/src/tilemap/, packages/vanilla/src/ | public-contracts.md | scripts/__tests__/subpaths.test.mjs | opus | running | deliver/openchart-v10-2a | Migrate audited internal helpers and retire the agreed aliases |
| b | M | scripts/audit-v10-imports.mjs, scripts/__tests__/import-migration.test.mjs, docs/migrating-v10.md | contracts | | opus | running | deliver/openchart-v10-2b | Audit old imports and document supported alternatives |
| c | M | packages/engine/src/compiler/, packages/engine/src/compile/prepare.ts, packages/engine/src/compile/__tests__/chart-boundary.test.ts | public-contracts.md | scripts/__tests__/publication-controls.test.mjs | opus | running | deliver/openchart-v10-2c | Chart-only imports omit specialized validators |

Test cases: verify that the same renderer registry services compile and registration. Check public and internal names independently, including the three adapter re-exports, static rendering, browser-only events and ES-only consumers. Exercise a retained import, an internal-only name imported from the old path, type-only and namespace cases, aliased imports and dynamic imports. Prove a packed OpenStudio build. Require unchanged v9 visual output.

#### Lane a brief

Move renderer-only imports in engine and vanilla and their affected tests to the two new named internal subpaths. Keep prior root aliases until the last commit of this lane, then remove only the audited ones. Preserve every supported declaration including documented v8/v9 migration destinations, compiler and plugin exports. A failed import must identify the removed name. Keep public API checks outside this lane. Test the axis, frame, layer, map and annotation suites via bun run test -- axes.test dimensions.test compile-layer.test map-lines svg-renderer annotations and run bun run typecheck. Temporarily break a tick offset and the annotation connector rebuild and prove the affected tests fail. Restore both. No design changes.

#### Lane b brief

Use the audited list below to publish a migration guide and a read-only import audit. Resolve named imports, aliased imports, re-exports and type-only uses with the TypeScript syntax tree. Flag uncertain namespace and dynamic uses. Never rewrite client code to an internal subpath. No mechanical replacement for tuning constants or geometry internals exists, so give supported examples using public compiled geometry, annotation preview and standalone styling. Include the verified sizing exceptions, explicit clarity colors and all affected framework re-exports. Test with an alias and a mixed legacy/supported import, break each detection in turn and restore. Run node --test scripts/__tests__/import-migration.test.mjs and bun run typecheck.

#### Lane c brief

Isolate the validated chart and layer path used by prepareChartSpec from the generic dispatch. Reuse shared semantic validation, normalization and mark checks. Keep the public compile and validateSpec dispatch and every specialized compiler intact. Preserve correct-kind warnings, errors, authored pointers and layer inheritance. Reject wrong-kind inputs with the correct compiler suggestion for all typed families. Keep existing public names and cycles out of the code. Verify that createChart and chartSequence no longer bundle unrelated validators. Avoid copying a second validation implementation. Restore faults that bypass chart mark validation or drop normalization warnings. Run bun run test -- compiler compile-layer chart-boundary, bun run typecheck and the built publication controls.

#### Audited changes

Core moves the numeric constants from responsive/metrics.ts except NARROW_VIEWPORT_MAX. Their owning contract is engine reservation and renderer placement. Keep the public helpers for measuring extents and axis titles. Engine moves refreshConnector, automaticControlPoint and interpolateAnnotationGeometry for rebuilding connectors during transitions, and cubicPath and flowShapeFromPath for map camera updates. Retain the public editing and preview functions and the documented computeArrowheadPoints. Keep related published types. The scaffold owns manifests, subpath builds, resolver aliases, explicit public API approvals and the regression tests for these decisions.

### Phase 3: Enforce the authored grammar and migrate v9 documents

Depends on: phase 2
Demo: verify enforce the authored grammar and migrate v9 documents with the linked verification matrix.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | scripts/, packages/engine/src/compiler/ | contracts | | opus | pending | | Per-kind strict generated rules and validation |
| b | M | packages/engine/src/compile/, packages/engine/src/sequence/, packages/engine/src/index.ts | contracts | | opus | pending | | Validate raw public inputs across compilation and sequence |
| c | M | packages/core/, packages/engine/src/migration/ | contracts | | opus | pending | | Non-destructive migration and opt-in repairs |

### Phase 4: Resolve and validate every theme source

Depends on: phase 3
Demo: verify resolve and validate every theme source with the linked verification matrix.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | packages/core/, scripts/ | contracts | | opus | pending | | Registry, derived tokens and validation |
| b | M | packages/engine/ | contracts | | opus | pending | | Source precedence, headless defaults and diagnostics |

### Phase 5: Prove publisher CSS in real charts and tables

Depends on: phase 4
Demo: verify prove publisher css in real charts and tables with the linked verification matrix.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | packages/vanilla/src/theme/ | contracts | | opus | pending | | Scoped CSS reads, effective writes and shared subscriptions |
| b | M | packages/vanilla/src/mount.ts, packages/vanilla/src/table-mount.ts, packages/vanilla/src/renderers/ | contracts | | opus | pending | | Chart, canvas, tooltip, table and export pilot |

### Phase 6: Carry appearance through all mounts and exports

Depends on: phase 5
Demo: verify carry appearance through all mounts and exports with the linked verification matrix.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | packages/vanilla/src/ | contracts | | opus | pending | | Remaining families, static output and atomic update binding |
| b | M | packages/core/src/styles/, scripts/ | contracts | | opus | pending | | Complete output token migration and verify coverage |

### Phase 7: Unify adapter updates and preserve interaction state

Depends on: phase 6
Demo: verify unify adapter updates and preserve interaction state with the linked verification matrix.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | packages/react/ | contracts | | opus | pending | | React components and hooks |
| b | M | packages/vue/ | contracts | | opus | pending | | Vue components and composables |
| c | M | packages/svelte/ | contracts | | opus | pending | | Svelte components and stores |

### Phase 8: Choose and implement the publication design

Depends on: phase 7
Demo: verify choose and implement the publication design with the linked verification matrix.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | packages/core/, scripts/verification/live/ | contracts | | astra | pending | | Compare real alternatives and choose roles |
| b | M | packages/engine/ | contracts | | astra | pending | | Family fitting, baseline and typography |
| c | M | packages/vanilla/ | contracts | | astra | pending | | Renderer fidelity, opacity, interactions and exports |

### Phase 9: Promote defaults and verify the upgrade

Depends on: phase 8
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

1/b accepted the separate publisher benchmark and per-layer visibility controls. Repeated captures matched all 84 image hashes. Review the unintended race headline fallback, Sankey halos and graph edge contrast in phase 8.

The schema preflight passed all 382 site examples and nine OpenStudio samples. Of 371 gallery specs, two cast top-level source into a ChartSpec. The title and subtitle render, but the credit silently disappears. In phase 3 preserve the original invalid examples as regression inputs and move their credits to chrome.source. Offer that repair only when there is no authored source conflict.

A throwaway split of the chart-only semantic pass reduced a minified browser chart import from 906,150 to 832,184 bytes and preserved all 294 render results. Use this headroom for structural validation. The static import saved only 11,212 bytes because it must support every static kind. Test individual entry budgets again before accepting the rules.

1/c accepted offline installation from packed release files with frozen third-party links. Fix the two missing D3 type dependencies before phase 1 closes. The isolated OpenStudio production build and v9 site checks passed. All Playwright projects on the v9 control finished with 921 passes and 23 project-specific skips.

1/a accepted the compact inventory and exact approvals. Runtime loading is supplemented by static export checks for browser-only entries. Isolated package tests cover framework rendering and compilation. The declaration fixes now pass strict consumers across Node 22.12, 24 and 26.

Phase 1 review. Reproduced and fixed all three findings. The inventory now follows unexported types from public declarations with a recursion guard. Required-field mutations on BaseChartSpec and AnnotationBase both fail. The sequence entry compiles without DOM ambient types. The v9 render control reports a digest per route, width and mode. Hiding one bar chart identified exactly the affected case. React JSX return annotations make declaration output identical in clean and pre-existing workspaces.

Phase 1 recheck confirmed all fixes. Both suggestions were reproducible with injected faults. A public name in a different declaration no longer hides a private base, and sequence browser types are asserted directly. The phase 2 scaffold flags 85 expected root removals still pending. Its tree-shaking checks caught seven unrelated validators on both chart-only imports.

## Follow-ups
