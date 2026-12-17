# Plan: OpenChart test quality

Skill: deliver. Profile: deliver. On resume, re-read shared/lane-dag.md before anything else.
plan_graph: /Users/riley/.codex/plugins/cache/claude-essentials/ce/6.3.2/shared/scripts/plan_graph.py
Started: 2026-12-17. Timebox: none. Landing branch: deliver/openchart-test-quality.
Gate: `bun run build && bun run test && bun run lint && bun run typecheck && bun run test:static && bun run test:scripts`. Baseline root Vitest 76s. Run changed browser and site suites in their phase and all CI projects before integration. Filtered tests: `bun run test -- <file> -t <name>`. Typecheck: `bun run typecheck`.
Runner: plain commands. Site runs from site/ using make, with PORT_E2E per checkout.
Worktree setup: `bun install --frozen-lockfile && bun run build`.

## Spec

Base f946a530 on deliver/openchart-v10. Merge locally to that branch unless v10 has landed on main. No push.
Follow OpenStudio's test hardening, consolidation and layout work (964e3377, 51b2b2e7). Audit the entire tree. Keep real browser, GPU boundary, packaging, performance and layout coverage where cheaper layers cannot detect the defect. Select changes by the wrong behavior a test misses. Use measured costs before changing test infrastructure. Keep generated outputs and published behavior stable. Fix confirmed product defects separately.

## Contracts (scaffold commit)

All implementation lanes are Opus test-writing lanes. No new runtime interface or dependencies. Existing code defines the contracts. A directory grants only tests and test fixtures unless explicitly named. Use existing test folders, feature-specific names and local support modules. Preserve the 12/14px by 330/360/680 layout sweep and legitimate browser variants. Keep each unique rule, error and near miss. Check full returned or rendered values and ordered payloads independently. A rejected update must report the real diagnostic and leave the last good view usable. Don't swallow errors, relax timing, skip, retry, update baselines or add product test hooks.
Observe each changed case fail with a reversible product mutation and pass alone by name. Preserve a before/after mutation-to-keeper table for cuts. For pure moves, compare exact title inventories, bodies and discovery, listing each source and destination. Record proof at /private/tmp/oc-test-quality-logs/<phase><lane>-proof.md until summarized here. Report any product bug with the failing test name for the Log and fix it separately. Rebuild dist and the site after mutations to compiled inputs. Run moved cases with CI=1, preserve .node/.dist suffixes, site-contract, snapshot keys and visual baselines. Verify each runner's actual inventory. Every lane splits files over 800 lines, resolves ambiguous basenames and folds sidecars within its ownership, with vanilla root reorganization deferred to 3a. The parent checks a sample and fixes references across the repo. Preserve existing configs when possible. T3 allocates branches from the active checkout. Compare each lane to its actual base, integrate only its own diff and rerun on the combined tree.

## Phases

### Phase 1: Reliable public behavior

Demo: `bun run test -- packages/react packages/vue packages/svelte` , `bun run test -- entrance-lifecycle-mounts`, `bunx playwright test --project=invariants --project=a11y` and `cd site && make e2e`.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | packages/react/src/__tests__/, packages/vue/src/__tests__/, packages/svelte/src/__tests__/ | adapter contracts | | opus | pending | | all frameworks assert visible updates |
| b | M | site/e2e/ | site/AGENTS.md | | opus | pending | | real readiness and ordered requests |
| c | M | packages/vanilla/src/__tests__/ | mount contracts | | opus | pending | | interactions and transitions prove outcomes |
| d | M | e2e/, playwright.config.ts | browser fixtures | | opus | pending | | observable browser conditions |

#### Lane a brief

Drive real Chart, DataTable, GeoMap and Race components through props, interaction, teardown and retry. Replace mount, update, subscription and theme spy assertions with changed output and surviving focus, camera, user edits, search, selection or playback as applicable. Check exact event payloads including stale handlers. Exercise revisions without Svelte's timer sleep. Preserve invalid-update recovery and external WebGL boundaries. Fold sequence adapter sidecars. Mutate a dropped theme change, an unintended remount, stale callback and a lost revision update. Run all three adapter projects.

#### Lane b brief

Use site/e2e/test.ts and real built pages. Replace every networkidle and arbitrary delay with the relevant hydrated landmark, navigation, font, scroll or request condition. Verify lazy requests at start through the action with a positive control. Check initial and repeat hash navigation, editing, search and responsive cases on desktop and mobile. Split oversized landing and landing-edit specs by behavior, preserving all titles, fixtures, test selection and timing keys. Mutate ignored anchor, premature search load and lost editor action. Run changed files on both projects with PORT_E2E=4367.

#### Lane c brief

Strengthen vanilla chart, table, map and sibling lifecycle tests, especially entrance-lifecycle-mounts, mount-playback-compiles, interactions, edit, selection, transitions and table sorting. Check concrete changed and preserved DOM/export content, user callbacks, cleanup and stale work after cancel, invalid update and retry. Remove internal mocks where a user-visible effect can prove the same rule. Keep documented work budgets if output alone misses extra work. Mutate lost focus or selection on update, stale deferred work after destroy and a wrong edit payload. Run changed files with Vitest.

#### Lane d brief

Drive real Ladle stories, including the pending table query cleared by Escape, mixed trend accessibility, map click and exits. Eliminate wall time and vacuous conditional assertions, preserve meaningful cross-browser animation checks, and consolidate sequence sidecars. Prove previous state, final rows, focus and emitted actions for accepted and cancelled inputs. Mutate missing search cancellation, a wrong map action and missing accessibility output. Support a validated optional OPENCHART_TEST_PORT for the Ladle URL and command (default 61000, fail on invalid explicit input, don’t reuse a different server with a custom port). Use isolated Ladle port 61124 for changed Playwright files, preserving project coverage.

### Phase 2: Compiler results and fixtures

Depends on: phase 1
Demo: `bun run test -- packages/engine packages/core examples && bun run test:scripts`.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | packages/engine/src/__tests__/, packages/engine/src/compiler/, packages/engine/src/sequence/, packages/engine/src/compile/ | compiler | | opus | pending | | compilation, validation and sequence outcomes |
| b | M | packages/engine/src/geo/ | map contracts | | opus | pending | | geography behavior and fixtures |
| c | M | packages/engine/src/annotations/, packages/engine/src/charts/, packages/engine/src/sankey/, packages/engine/src/layout/, packages/engine/src/endpoint-labels/, packages/engine/src/design/ | marks | | opus | pending | | layout and mark behavior |
| d | M | packages/core/, examples/ | schemas | | opus | pending | | artifacts and examples through real interfaces, review: lane |
| e | M | packages/engine/src/playback/, packages/engine/src/race/, packages/engine/src/graphs/, packages/engine/src/barlist/, packages/engine/src/tables/, packages/engine/src/tilemap/, packages/engine/src/tooltips/, packages/engine/src/transforms/, packages/engine/src/data/, packages/engine/src/format/ | data | | opus | pending | | deterministic data and playback expectations |
| f | M | scripts/__tests__/, packages/engine/src/migration/ | consumers | | opus | pending | | packaged migration and artifact contracts, review: lane |

### Phase 3: Discoverable coverage and durable checks

Depends on: phase 2
Demo: `bun run test:scripts`, library and site gates.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | packages/vanilla/src/__tests__/ | DOM suites | | opus | pending | | group long DOM suites and sidecars by behavior |
| b | M | packages/vanilla/src/race/, packages/vanilla/src/graph/, packages/vanilla/src/graph-3d/, packages/vanilla/src/sequence/, packages/vanilla/src/playback/, packages/vanilla/src/a11y/, packages/vanilla/src/motion/, packages/vanilla/src/renderers/__tests__/, packages/vanilla/src/scatter-canvas/, packages/vanilla/src/story/, packages/vanilla/src/transition/ | playback | | opus | pending | | real render and export paths, isolated fixtures |
| c | M | site/src/, site/tests/, site/vitest.build.config.ts, site/vitest.config.ts | site/AGENTS.md | | opus | pending | | site behavior and build coverage, review: lane |


### Phase 4: Enforce the coverage map

Depends on: phase 3
Demo: `bun run test:scripts`.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| d | M | packages/engine/src/legend/, packages/engine/src/layout/plan.ts, packages/engine/src/__tests__/layout-invariants.test.ts, packages/vanilla/src/renderers/legend.ts, packages/vanilla/src/__tests__/known-bugs-render.test.ts, packages/vanilla/src/__tests__/legend-wrapping.test.ts | legend | | opus | pending | | fix and verify three expected failures |
| a | M | scripts/test-layout.mjs, scripts/__tests__/test-layout.test.mjs, docs/test-map.md, .claude/rules/testing.md, AGENTS.md | OpenStudio map | | opus | pending | | CI checks folder map, names and 800-line cap |

## Log

Plan review added missing test folders, CI discovery and rebuild requirements, isolated Ladle ports, sensitive coverage reviews and explicit split ownership. Only the engine has Vitest snapshots at this base. The final guard follows the moves. Phase 2 uses phase 1's browser configuration for validation. Preserve the known-bugs-render cases for the legend work, outside the general DOM split. Phase 4 checks the same test directories, with the legend fix in the existing folders. Phase 1 and 2 precede layout enforcement so a move never obscures a weakened check.
Fast-forwarded to f946a530 before dispatch. The earlier head rejected a site gallery race at /labels.


Baseline inventory includes 1,073 test files. Keep test names unique within each package with OpenStudio's colocated module exception, including __tests__ beside the source. No regressions sidecars. Refresh live references and confirm all runners discover the moved cases.

## Follow-ups
