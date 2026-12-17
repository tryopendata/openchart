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
Scaffold: 2e505c6e
Tag: openchart-test-quality-phase-1

Demo: `bun run test -- packages/react packages/vue packages/svelte` , `bun run test -- entrance-lifecycle-mounts`, `bunx playwright test --project=invariants --project=a11y` and `cd site && make e2e`.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | packages/react/src/__tests__/, packages/vue/src/__tests__/, packages/svelte/src/__tests__/ | adapter contracts | | opus | merged | t3/adapter-behavior-tests | all frameworks assert visible updates |
| b | M | site/e2e/ | site/AGENTS.md | | opus | merged | t3/e2e-lane1b-quality | real readiness and ordered requests |
| c | M | packages/vanilla/src/__tests__/ | mount contracts | | opus | merged | t3/strengthen-vanilla-lifecycle-tests | interactions and transitions prove outcomes |
| d | M | e2e/, playwright.config.ts | browser fixtures | | opus | merged | t3/playwright-test-quality | observable browser conditions |

#### Lane a brief

Drive real Chart, DataTable, GeoMap and Race components through props, interaction, teardown and retry. Replace mount, update, subscription and theme spy assertions with changed output and surviving focus, camera, user edits, search, selection or playback as applicable. Check exact event payloads including stale handlers. Exercise revisions without Svelte's timer sleep. Preserve invalid-update recovery and external WebGL boundaries. Fold sequence adapter sidecars. Mutate a dropped theme change, an unintended remount, stale callback and a lost revision update. Run all three adapter projects.

#### Lane b brief

Use site/e2e/test.ts and real built pages. Replace every networkidle and arbitrary delay with the relevant hydrated landmark, navigation, font, scroll or request condition. Verify lazy requests at start through the action with a positive control. Check initial and repeat hash navigation, editing, search and responsive cases on desktop and mobile. Split oversized landing and landing-edit specs by behavior, preserving all titles, fixtures, test selection and timing keys. Mutate ignored anchor, premature search load and lost editor action. Run changed files on both projects with PORT_E2E=4367.

#### Lane c brief

Strengthen vanilla chart, table, map and sibling lifecycle tests, especially entrance-lifecycle-mounts, mount-playback-compiles, interactions, edit, selection, transitions and table sorting. Check concrete changed and preserved DOM/export content, user callbacks, cleanup and stale work after cancel, invalid update and retry. Remove internal mocks where a user-visible effect can prove the same rule. Keep documented work budgets if output alone misses extra work. Mutate lost focus or selection on update, stale deferred work after destroy and a wrong edit payload. Run changed files with Vitest.

#### Lane d brief

Drive real Ladle stories, including the pending table query cleared by Escape, mixed trend accessibility, map click and exits. Eliminate wall time and vacuous conditional assertions, preserve meaningful cross-browser animation checks, and consolidate sequence sidecars. Prove previous state, final rows, focus and emitted actions for accepted and cancelled inputs. Mutate missing search cancellation, a wrong map action and missing accessibility output. Support a validated optional OPENCHART_TEST_PORT for the Ladle URL and command (default 61000, fail on invalid explicit input, don’t reuse a different server with a custom port). Use isolated Ladle port 61124 for changed Playwright files, preserving project coverage.

### Phase 2: Compiler results and fixtures
Scaffold: 706453f2
Tag: openchart-test-quality-phase-2

Depends on: phase 1
Demo: `bun run test -- packages/engine packages/core examples && bun run test:scripts`.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | packages/engine/src/__tests__/, packages/engine/src/compiler/, packages/engine/src/sequence/, packages/engine/src/compile/ | compiler | | opus | merged | t3/engine-test-quality | compilation, validation and sequence outcomes |
| b | M | packages/engine/src/geo/ | map contracts | | opus | merged | t3/geo-test-quality-lane-2b | geography behavior and fixtures |
| c | M | packages/engine/src/annotations/, packages/engine/src/charts/, packages/engine/src/sankey/, packages/engine/src/layout/, packages/engine/src/endpoint-labels/, packages/engine/src/design/, packages/engine/src/paint/ | marks | | opus | merged | t3/engine-test-quality-lane-2c | layout and mark behavior |
| d | M | packages/core/, examples/, packages/vanilla/src/__tests__/__snapshots__/static/site-countCell-force.svg, packages/vanilla/src/__tests__/__snapshots__/static/site-countCell-off.svg, packages/vanilla/src/__tests__/__snapshots__/static/site-sparkCell-force.svg, packages/vanilla/src/__tests__/__snapshots__/static/site-sparkCell-off.svg | schemas | | opus | merged | t3/test-writing-lane-2d | artifacts and examples through real interfaces, review: lane |
| e | M | packages/engine/src/playback/, packages/engine/src/race/, packages/engine/src/graphs/, packages/engine/src/barlist/, packages/engine/src/tables/, packages/engine/src/tilemap/, packages/engine/src/tooltips/, packages/engine/src/transforms/, packages/engine/src/data/, packages/engine/src/format/ | data | | opus | merged | t3/test-quality-engine-lanes | deterministic data and playback expectations |
| h | M | packages/engine/src/geo/__tests__/legend-layout.test.ts, packages/engine/src/geo/__tests__/region-legend.test.ts, packages/engine/src/geo/__tests__/compile-geo-map.test-support.ts | 2/b fixtures | | opus | merged | t3/geo-legend-layout-coverage | keep narrow map legend probes as permanent tests |
| i | M | packages/engine/src/geo/ | measured map key overflow | | opus | merged | t3/geo-frame-clipping-fix | keep a measured overlay key inside its frame at 330px |
| g | M | packages/engine/src/__tests__/, packages/engine/src/compiler/, packages/engine/src/compile/ | remaining compiler cases | | opus | merged | t3/engine-test-quality-lane-2g | finish compiler candidate audit after 2/a |
| f | M | scripts/__tests__/, packages/engine/src/migration/ | consumers | | opus | merged | t3/migration-test-quality | packaged migration and artifact contracts, review: lane |

#### Lane 2/a brief

Check chart and layer compilation through compileChart, compileLayer and validateSpec. In compile-chart.test.ts:430 the negative check reads mark.series which does not exist. Assert full visible seriesKey and data rows and both legend states. Mutate ignored hiddenSeries with that single case filtered. Replace weak success checks, conditional assertions and count-only checks where incorrect series, channels or diagnostics get through. Preserve v10 negative fixtures, input immutability, layer ordering and the full snapshot oracle. Check sequence anchor, fit, target and validation variants and the color validation sidecar. Consolidate actual repeats only. Mutate a swapped series, incorrect validation path and lost layer. Split axes, compile-chart, compile-layer, dimensions, locale-surfaces, locale-geo-race, annotation-behavior, validate and lines-validation by behavior. Preserve the layout-invariants legend case for phase 4. Run affected Vitest files and isolate changed behaviors.

#### Lane 2/b brief

Use compileGeoMap and the real map pipeline. Check exact projected region, overlay, line and legend membership and diagnostics for partial data and invalid features. Replace conditional assertions, guard empty projections and distinguish parity tests from self-fulfilling expectations. Fold geo review and regression sidecars. Split compile-geo-map, lines-legend, lines-labels and lines-compile with shared fixtures by subject. Mutate a wrong region key, missing legend entry and reversed line endpoints. Run affected Vitest files.

#### Lane 2/c brief

Exercise annotations, marks and geometry with real computation. Include v10 paint normalization through the renderer entry, with authored, host and mode precedence and untouched input. Ensure missing output cannot satisfy loops or guarded assertions. Prove line, scatter, pie, bar and sankey outputs with real series and labels. Check compute and resolve-text's connector:false overlap and keep all distinct behaviors. Share copied annotation setup. Split oversized annotation, chart compute and sankey files. Mutate an enabled disabled connector, a missing group of points and an incorrect link. Run affected Vitest files and sweep fitting cases as per the rules.

#### Lane 2/d brief

Check core and example contracts. Replace the internal React mock in agents-player where possible, checking actual preview and playback. In copy-buttons restore navigator and IntersectionObserver and assert actual clipboard text for the links, spec and theme. Strengthen channel inventory and partial results in types/encoding and labels/collision. Fold sequence schema sidecar. Preserve every artifact check. Split chrome-theme by behavior. Keep migration-v8-parity in one suite with read-only approval data in a separate fixture so the 1,586-case corpus compiles once. Preserve real story discovery. Mutate a missing channel, wrong chrome color or font and broken replay. Run affected Vitest files. Review: lane for migration parity.

One separate product correction in 2/d. The new one-point browser case exposes a real singular error in generateAltText. Add independent exact one and plural tests, observe the one-point failure and correct the point count noun in packages/core/src/accessibility/alt-text.ts. Keep number localization. The only allowed snapshot change is removing the single trailing s in the four affected site-cell aria-label values. Prove the rest byte-identical to BASE, no regeneration. Run site-static.node.test.ts with CI=1 and the core accessibility tests. The parent tightens the integrated 1/d expectation after this correction.

#### Lane 2/e brief

Test frame outputs and graph data through real library entry points. Remove host-speed dependence from the ordinary playback test, keeping the measurement separate and checking the functional large case. Break the circular comparison with the point renderer. Combine duplicate node radius and solid edge checks in graphs/encoding only with proof. Check data ordering, zero and missing values, graph membership and transformation outputs. Mutate a lost key at fractional time, default radius, edge style and wrong aggregate. Run affected Vitest files.

#### Lane 2/h brief

Preserve the 2/b map legend probe in the integrated suites. Keep existing wide and large-text tests. Exercise the long point legend captions and the region metadata cases at 330, 360 and 680 with both axisTick and small set to 12 and 14. Verify actual placement including the right-to-top fallback, exact visible labels and intervals, measured text bounds, and non-overlap of the size and color keys and the map area as appropriate. Prove failures with incorrect fallback or bad positioning. Reuse the integrated fixtures. Run both whole files and each changed case individually.

#### Lane 2/i brief

Fix the visible 330px clipping from 2/h. The top-left point caption ends at 337.6px on a 330px frame with a 0.6em measure and 12px text. Remove the exception in legend-layout.test.ts, show the failing case, and fit the actual overlay inside its insets, including when there is no size gutter. Check point, shape and line key siblings, with and without size keys. Do not shrink bands or gutters, clip text or change global spacing. Preserve every original row. Include both 12 and 14 in the existing chrome alignment sweep, keeping the 11px rows. Prove regression failures, run all geo suites and check the actual rendered result visually.

#### Lane 2/g brief

Finish the 2/a audit on suites it left unchanged. Classify the remaining candidates in 2g-audit.txt by missed behavior or why the existing assertion is sufficient. In particular look for non-empty presence and membership, incorrect diagnostics passing, optional assertions, color and series assignments, legends and footnote visibility. Strengthen weak checks through independent public results. Preserve simple scalar tests that already prove their rule. No changes to the 2/a splits, the legend expected failure or migration cases. Verify each change with a realistic mutation and isolated pass. Include the classification and keeper evidence in the proof.

#### Lane 2/f brief

Close the gap in v8 migration for object-form curve connectors. Through migrateSpecV8 verify the omitted arrow defaults to true, explicit false survives, string form migrates correctly, diagnostics identify the right path and the source stays unchanged. Check existing root engine tests before adding cases in migration/__tests__. In v8.ts setting the object default to false survived the old suite. Prove the new case fails on that change.

Check migration and package consumers through actual published or executable interfaces, including malformed documents, errors and unchanged source. Fold authored-schema and sequence-bundle regression sidecars. Retain each entry, negative and process boundary. Check weak source matches, duplicated fixture work and leaks. Mutate a bad export target, omitted v9 conversion and invalid schema acceptance. Run changed node --test script files against rebuilt packages and affected Vitest files. Review: lane for release and migration.

### Phase 3: Discoverable coverage and durable checks
Scaffold: 44b4f00d

Depends on: phase 2
Demo: `bun run test:scripts`, library and site gates.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | packages/vanilla/src/__tests__/ | DOM suites | | opus | merged | t3/vanilla-test-quality-3a | group long DOM suites and sidecars by behavior |
| b | M | packages/vanilla/src/race/, packages/vanilla/src/graph/, packages/vanilla/src/graph-3d/, packages/vanilla/src/sequence/, packages/vanilla/src/playback/, packages/vanilla/src/a11y/, packages/vanilla/src/motion/, packages/vanilla/src/renderers/__tests__/, packages/vanilla/src/scatter-canvas/, packages/vanilla/src/story/, packages/vanilla/src/transition/, packages/vanilla/src/theme/ | playback | | opus | merged | t3/test-quality-3b | real render and export paths, isolated fixtures |
| c | M | site/src/, site/vitest.config.ts, site/tests/helpers/posthog-pipeline.ts | site/AGENTS.md | | opus | merged | t3/openchart-test-quality-3c | site behavior and saved links, review: lane |
| d | M | site/tests/, site/vitest.build.config.ts | site/AGENTS.md | | opus | merged | t3/split-build-acceptance-tests | build coverage, isolated probes and discovery |
| h | M | packages/engine/src/transforms/bin.ts, packages/engine/src/transforms/__tests__/bin.test.ts | Phase 2 bin review | | opus | merged | t3/fix-nice-bin-boundaries | nice boundaries for linear bins, preserving explicit opt-outs and logarithmic behavior |
| g | M | packages/react/src/__tests__/, packages/svelte/src/__tests__/, packages/vue/src/__tests__/ | v10 phase 8 | | opus | merged | t3/v10-adapter-test-quality | newly added adapter tests prove the binding through the public hooks |
| e | M | packages/engine/src/compile/__tests__/headless-paint.test.ts, packages/engine/src/sequence/__tests__/sequence-paint.test.ts | headless color resolution | | opus | merged | t3/paint-sequence-tests | frame membership and resolved paints survive updates |
| f | M | packages/engine/src/charts/bar/__tests__/labels.test.ts, packages/engine/src/charts/bar/__tests__/layout-capacity.test.ts, packages/engine/src/sequence/__tests__/sequence-validation.test.ts | integrated label and sequence suites | | opus | merged | t3/input-test-quality | observable label defaults, retained facets and rejection codes |
| i | M | packages/engine/src/playback/__tests__/chart-playback-warnings.test.ts, packages/engine/src/compile/chart.ts, packages/engine/src/design/diagnostics.ts, packages/engine/src/playback/freeze.ts | playback and reader identity | | opus | merged | t3/playback-time-diagnostics | valid playback keys produce no false error, malformed static keys still report the real problem |
| j | M | site/e2e/analytics.spec.ts, site/e2e/playground-analytics.spec.ts, site/e2e/analytics.test-support.ts, site/e2e/catalog.spec.ts | site usage events and color | | opus | running | deliver/openchart-test-quality-3j | deduplicate isolated analytics setup and verify rendered Race control colors |
| k | M | packages/engine/src/charts/bar/labels.ts, packages/engine/src/charts/bar/value-box.ts, packages/engine/src/charts/bar/__tests__/labels.test.ts, packages/engine/src/charts/bar/__tests__/bar-label-rows.test.ts | crowded bar labels | | opus | running | deliver/openchart-test-quality-3k | value labels stay on their bars and inside the plot at crowded heights |
| m | M | packages/engine/src/playback/, packages/engine/src/compile.ts, packages/engine/src/compile-chart-time.ts, packages/engine/src/compile/chart.ts, packages/engine/src/compile/internal-options.ts, packages/engine/src/compile/headless-paint.ts, packages/engine/src/design/diagnostics.ts, packages/engine/src/design/__tests__/design.test.ts | playback after 3/i | | opus | running | deliver/openchart-test-quality-3m | authored fixes apply and keyed bars remain visible |
| l | M | packages/engine/src/__tests__/theme-sources.test.ts, packages/engine/src/race/__tests__/prepare-theme.test.ts, packages/engine/src/compile/__tests__/headless-paint.test.ts | prepared model and rendered palette | | opus | running | deliver/openchart-test-quality-3l | consolidate Race palette coverage with independent per-key expectations |
| n | M | packages/vanilla/src/__tests__/, packages/vanilla/src/story/__tests__/, packages/vanilla/src/graph/__tests__/ | 3/a and 3/b audit | | opus | pending | | real visible results for interrupted transitions, editing and keyboard paths |

#### Lane 3/a brief

Include the v10 export, settled-export, static paint and map GIF changes as well as mount-binding. Check v10's automatic refresh post-destroy case in chart-appearance.test.ts. Replace the 20ms negative wait with an observed mutation and a completed render frame on a live control. Cover graph-appearance mutation delivery too. The animation cleanup case needs the platform's unhandled-rejection turn, with teardown on failure.

Split transition, map-lines-transition, edit-events, selection-events, svg-renderer and map by behavior. Use shared local frame, motion and map fixtures where duplicated. Fold map, mount, placement, table and total-label sidecars. Preserve 1/c edits, including the stricter full transactions. The original split candidates have type issues (see the separate vanilla-types.log diagnostics). Correct stale inputs and guards on touched cases where possible. Relocate the lineSpec JSDoc currently just before expectSuppressedPointStaysHidden. Prove the duplicate reduced-motion checks in transition can be combined, replace guarded assertions with concrete outcomes, ensure teardown restores globals on failure. Mutate reduced-motion detection, selection payload and wrong map outline. Run changed Vitest suites with discovery comparison.

#### Lane 3/b brief

Split graph-3d mount, graph canvas renderer, race mount and export by behavior. Share common setup, including graph host sizing. Include the new v10 theme/host and theme/subscription tests in the audit. Replace timer-based mutation delivery in theme/subscription with an observer checkpoint in the owning window. Preserve host read batching, committed values and cleanup signals, including separate windows. Consolidate sequence regression suites and resolve ambiguous names. Use real race renderers and check the drawn result. Keep external WebGL, GIF and canvas fakes only at platform boundaries. Verify cancellation, data replacement, export failure recovery, animation teardown and order independence. Mutate incorrect race winner, stale projection and lost graph label. Run changed Vitest files, including dist and node variants in their own runners.

#### Lane 3/c brief

Split analytics by behavior. Consolidate copied demo checks. Remove internal motion and share-url mocks and arbitrary zero delays where actual interactions or platform signals can prove the behavior. Consolidate playground sidecars with the saved-link and draft suites. Check refused and corrupted inputs with full diagnostics. Mutate malformed share handling, premature consent and missing rendered example. Run site checks, Vitest and build acceptance. Review: lane for saved links.

#### Lane 3/d brief

Split the build acceptance file by behavior, preserving actual built-page discovery including the alternate key and docs builds. Update vitest.build.config.ts to discover all the acceptance files. Check that source inventory still drives expected routes. The analytics and playground CSP cases currently build the same keyed site twice (build.test.ts:2213,2233). Share that keyed build across both cases with reliable cleanup on failure. Keep one explicit keyless result and consider using the docs probe with the key explicitly unset. Isolate the probes. Do not run competing Astro builds against one cache. Await happy-dom close rather than sleeping. Measure first, preserve configured-key and explicit keyless coverage even for local env files. Mutate a lost sitemap entry, missing analytics and incorrect code shipping without a key. Run the site build and compare collection with the original 100 declarations.

#### Lane 3/h brief

Fix the bin issue from the phase 2 review. Use the integrated 2/e tests. For values 2, 7, 12, 18 and 23, a nice linear step of 10 must give 0, 0, 10, 10 and 20. With maxbins 5 expect 0, 5, 10, 15 and 20. Show both failures first. Keep the data or supplied extent origin when nice is false. Check negative and fractional values, exact boundaries, missing values, flat inputs and the start/end pair. Keep the logarithmic path unchanged. Verify through an actual compiled histogram and direct transforms. Re-run parity and affected browser checks. Preserve approvals, budgets and baselines. Report any changed chart outputs with their actual causes.

#### Lane 3/g brief

Include the latest React Race fallback and ChartStory handle edits. After a strict warning throws React may clear the ref, so preserve a real boundary probe if the accepted playhead cannot otherwise be observed. Check Svelte Graph theme entrance and structural changes alongside React and Vue, including the updated phase 8 tests. In Vue adapter-appearance use a positive table of applicable structural changes instead of ten skipped rows. Keep the all-family restyle rows and prove no previously runnable row disappears. Include the new diagnostic-handlers tests in the audit. Check adapter tests v10 added after phase 1 in 3g-input.txt, including the harnesses. Svelte appearance and hook tests spy on creator functions to recover the latest instance. Use the actual public hook or retained view to observe changes, resize, pending edits, invalid updates and cleanup. Keep any necessary work budget only where it proves feedback or redundant work invisible in rendered results. Replace weak callbacks in React adapter-lifecycle and Vue bindings with full payloads, and verify the active instance delivers them after changes. Keep host measurement and real WebGL boundaries. Preserve v10's fallback and diagnostic rules, including the provider paths. Mutate stale callbacks, lost layout refresh and stale hook state. Check all three adapter suites and each changed case alone.

#### Lane 3/e brief

These tests appeared on v10 after phase 2 began. In headless-paint.test.ts the playback check reads fill on FrameMark instead of on its mark. It accepts an empty frame, unresolved colors and unrelated diagnostics. Assert the expected keys, resolved paint for each item and exact warning details across the initial, fractional and final frames. Confirm that missing frame marks, a wrong but concrete fallback and the wrong warning path each fail the test. Verify that the related sequence-paint cases still check the projected and authored inputs. Run both suites and each changed case alone.

#### Lane 3/f brief

Use the already integrated 2/a and 2/c versions of the three owned test files. The bar density default case compares two invocations that share the same implementation. The shared filter passes both auto and all through unchanged. Assert an independent actual outcome under crowding and prove a wrong default such as endpoints fails. Add a positive control where both facets retain outside labels, with the real panel heights and correct labels. For portable sequences, an unrelated invalid-* code currently passes. Check the public diagnostic code, step and path for each rejected input and verify the timing overlap reason. Prove each change with a product edit and an isolated run.

#### Lane 3/i brief

The playback paint probe revealed a false identity.invalid-key error. A point key may recur once per year. The validated matrix rejects same-period collisions, but its combined plot envelope has no time encoding, so ordinary chart diagnostics treat it as invalid. Show the failure on compileChart and compileChartPlayback, then fix at the appropriate internal boundary. Keep static identity checks and same-period collision rejections. Check the full diagnostic list, including an unrelated diagnostic that must survive. Preserve the reader's separate persistence rules. No public API or new option. Keep frame and paint behavior intact. Use chart-playback-warnings.test.ts. Run playback, validation/time, design and headless paint tests.

#### Lane 3/j brief

The site browser run found a stale token check on the five Race demos in catalog.spec.ts. The public --oc-text is now an optional input. Check each visible Play button's computed color against the site chart theme in light and dark mode, while keeping pause, view and scrubber assertions. At fcbd84a1 these colors were rgb(16, 16, 16) and rgb(242, 242, 238). Verify the actual current defaults. The two analytics Playwright suites duplicate the local keyed build, host and PostHog stub. Share the identical machinery, keeping each scenario's keys, route behavior, asset serving and privacy assertions. Clean up on throw, pass through spawn errors and use the actual site directory. Diagnose the failure waiting for data-editor after the fixture stage appeared and fix any reproducible defect. No timeout, retry or baseline changes. Run both browser projects for the modified files. Preserve the corrected analytics-remote-config.test.ts comment.

#### Lane 3/k brief

The final 3/f probe reproduced a bar whose value labels move vertically onto unrelated rows or outside the plot. In the 330 by 160 chart with 14 rows Item 0 to Item 13 and values 10 + 7i, 17 is below its bar and 101 lands below the whole plot. Use the probe and integrated 3/f input. Verify through compileChart. Preserve well-spaced, stacked, negative, ranking, column, mirror and facet behavior. Keep the shared column placement rules and collision library stable. For ordinary horizontal bars prefer an unambiguous value on its own row, suppress an unreadable collision as a last resort, keep data and tooltips. Include 330, 360, 680 at 12 and 14 and a positive roomy control. Preserve a mutation that catches an incorrect default density. The three-bar test should never promise a value belongs below a different row. Show failures on the old product and an isolated passing run. Check the real rendered label positions as well as geometry.

#### Lane 3/l brief

The v10 theme-source tests use palette membership, JSON.stringify and an empty-array-friendly every() check. The prepared-theme file parallels those checks and compares two paths using the same slot computation. Use a small real race with independently known assignments, including more keys than colors, and a shorter replacement palette. Verify exact keyed frame and geometry results through the public API, default and authored fallbacks, explicit color, host input, dark mode, surviving keys, changed rank and reuse. Keep rule-specific assertions, remove only demonstrated duplicates and narrow the timeline identity assertion to a documented cache obligation if one exists. Preserve the other 3/e work in headless-paint and cover every resolved race fallback there. Show an incorrect mapping of valid colors going undetected by the old theme assertions, then caught by the replacement. Reversing geometry colors and reusing the first palette length both passed theme-sources while distinct Race suites caught them. Preserve the protections in those suites.

#### Lane 3/m brief

The two 3/i failures in the built engine are reproduced by 3i-extra.mjs. Keep fixes attached to the authored chart across color resolution and playback, including the empty fallback. applySpecPatch must accept the suggested change against the exact original, reject a stale document and restore the original with its inverse. Compare the full diagnostic precondition rather than expect.any(String). Preserve validation, static behavior, direct diagnoseChart, unrelated diagnostics and non-JSON handling. Share existing pathways. Avoid regrouping every static dataset and copying the prepared envelope repeatedly. Only change internal plumbing as needed. For time bars the documented ignored encoding.key must not override the category or color, remove all bars or change labels. Check both compilers on ordinary and grouped bars, warning, keys, values and final visible marks. Keep the two fixes in separate commits. Preserve the entry budgets and parity expectations. No new public options.

#### Lane 3/n brief

Close the remaining high-value 3/a and 3/b candidates. Apply the supplied 3n input patch unchanged, including the split selection keyboard tests. The Delete near miss has a tuple type error on mock.calls at line 132. Assert full Delete and Backspace transactions, typed at the callback boundary, and retain the no-selection and edit-mode cases. Check the duplicate 4,341-point canvas gate against a real painted mid-frame and a retargeted update. Verify reduced motion and cap outcomes on the actual canvas. Show stale interrupted points or a dropped destination failing. Check the row-hover test's exclusion targets, where a previous move can leave paint hidden, and the edit-mode story registration and graph slash key cases with no-throw assertions. Use a live control. Check the map transition and barlist, map, sankey and tilemap update tween cases for real loss under mutation. Keep independent fresh renders where appropriate. Keep the seed empty-input smoke test if no other result is observable. Only edit these tests and their support files. List each retained candidate and why. No unrelated cleanup.

### Phase 4: Enforce the coverage map and close visual regressions

Depends on: phase 3
Demo: `bun run test:scripts`.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| c | M | packages/core/src/accessibility/, packages/engine/src/charts/line/, packages/engine/src/sequence/ | aria labels | | opus | pending | | singular and plural counts for reachable mark and category labels |
| b | M | packages/engine/src/charts/pie/ | real long-label chart | | opus | pending | | preserve the complete top slice label at desktop widths |
| d | M | packages/engine/src/legend/, packages/engine/src/layout/plan.ts, packages/engine/src/__tests__/layout-invariants.test.ts, packages/engine/src/__tests__/legend.test.ts, packages/vanilla/src/renderers/legend.ts, packages/vanilla/src/__tests__/known-bugs-render.test.ts, packages/vanilla/src/__tests__/legend-wrapping.test.ts | legend | | opus | pending | | fix and verify three expected failures |
| a | M | scripts/test-layout.mjs, scripts/__tests__/test-layout.test.mjs, docs/test-map.md, .claude/rules/testing.md, AGENTS.md | OpenStudio map | | opus | pending | | CI checks folder map, names and 800-line cap |

#### Lane 4/a brief

Follow OpenStudio's test map and script. Check the actual tracked and new test inventory against docs/test-map.md. Cover all runners, including Node scripts, Playwright, site build and dist. Enforce per-package names with the colocated module exception, sidecar placement and the 800-line limit. Test accepted and rejected names, exact boundary, missing and stale map entries, and absence of accidental omissions through real inputs. Mutate the file matcher, cap and map. Wire through the existing scripts glob and link from AGENTS.md and the testing rule. No application dependencies.

#### Lane 4/b brief

The phase 1 manual exercise also shows a clipped top slice label at 680x400. Use the same five-country data as the arc with a top legend in layout-invariants.test.ts. Keep the full visible label inside the actual plot, with its connector attached. Inspect computePieLabels and the central baseline. No blanket clip expansion or hiding labels. Preserve density, sweep and donut behavior. Exercise both fonts and phone and desktop widths, see the failing original, verify with the browser and compare screenshots.

#### Lane 4/c brief

Check other singular counts found by the 2/d review through actual rendered or compiled output. Inspect categories in alt-text.ts, line and area counts in charts/line and sequence/observations.ts. Correct only reachable singular errors and test one, several and empty where supported. Preserve number localization, authored descriptions, separate series and existing plural strings. Show the original failures and keep snapshots intact. Run related engine and core tests.

#### Lane 4/d brief

Honor the explicit horizontal column count documented in docs/reference/chrome.md and core types. With two columns a row currently takes three entries in the eight-name case. Fix this through the real layout and verify actual row membership and rendered positions without losing coverage of responsive wrapping. Budget the overflow indicator inside the row limit. In legend.test.ts the eight long names at 500×300 with maxRows 3 currently land on rows 0,0,1,1,2,2,2,3. Check the actual retained labels, number omitted, row indices and height. Preserve explicit columns, a simultaneous symbol limit, no space, and an exact fit. Exercise the rendered result as well.

Replace the inverted legend assertions with tests that can fail in the right direction. The 320px arc legend starts at 14 with width 316. Fix the actual width constraint in the layout plan for affected marks, including top and bottom, with no test-only exceptions. Inspect real renderer positions and independent fallback spacing. Preserve labels, explicit offsets and overflow entries. Check 320 plus both theme sizes at 330, 360 and 680. Mutate full-width measurement, wrong row spacing and ignored entry positions. Verify the original repro, related legend and layout files, root visual and invariant projects.

## Log

Plan review added missing test folders, CI discovery and rebuild requirements, isolated Ladle ports, sensitive coverage reviews and explicit split ownership. The engine has keyed snapshots. Vanilla also compares static SVG files with toMatchFileSnapshot. The final guard follows the moves. Phase 2 uses phase 1's browser configuration for validation. Preserve the known-bugs-render cases for the legend work, outside the general DOM split. Phase 4 checks the same test directories, with the legend fix in the existing folders. Phase 1 and 2 precede layout enforcement so a move never obscures a weakened check.
Fast-forwarded to f946a530 before dispatch. The earlier head rejected a site gallery race at /labels.


Baseline inventory includes 1,073 test files. Keep test names unique within each package with OpenStudio's colocated module exception, including __tests__ beside the source. No regressions sidecars. Refresh live references and confirm all runners discover the moved cases.

Browser exercise on f946a530 confirmed legend right bounds of 330, 340, 372 and 698 at 320, 330, 360 and 680 with both fonts. The visible top arc label at 680 is cut off. Added a separate repair for the observed failure. The layout and legend tests must distinguish actual label clipping from a box extending past the viewport.

Before refactoring, 160 visual cases passed, as did all 277 Node checks, 9 packaged static cases, 3,176 site unit cases, bundle checks, generated files and package boundaries. Browser test discovery lists 944 project cases at root and 1,300 on the site. The root runner has 15,834 tests with 3 expected failures and 6 conditional skips. Vitest list reports declarations before table expansion.

The site baseline on f946a530 built 197 pages and passed 1,034 of 1,035 acceptance cases in 841.60 seconds. The keyless analytics child reached the 150s wall timeout during docs generation under load. Its status was null and its output folder leaked because the assertion ran before the cleanup block. Phase 3/d must fix the excessive work and the leak, preserve the actual spawn error and use a separate, explicit keyless input.

The same keyless case passed alone in 37.9s. The root timing report with six workers under concurrent load passed. Nine of its ten longest cases were migration or gallery tests. Keep migration-v8-parity capture processing in one test file, extracting fixture declarations instead of recomputing the capture from each split file.

1/c c339f4a3 covers selection, edit transactions, animation shutdown, playback and rejected updates. Replaying a leaked entrance timer and reset on update failed the intended cases. All nine files passed after restoring both changes (342 passed, four conditional skips). Keep instrumentation for the documented recompile budget and raster export boundary. The report identified 22 pre-existing type errors in test files that the normal typecheck excludes. Recheck split suites in phase 3. Clearing a removed selection sends a live announcement without a host deselect event. The docs leave that case unspecified, so no new callback contract was imposed.

1/a eee16b63 replaces constructor and lifecycle spies with visible state and ordered public events. I reproduced lost table focus after a forced remount and stale focus handlers. All 529 cases passed again (209 React, 195 Vue, 125 Svelte), including all 31 original sequence titles across three consolidated files. A destroyed race ignores seek, so the remount test checks public event delivery. It cannot observe whether the dead instance still holds a listener.

Additional test-only type checks caught new DOM query and timer return errors. Resolved in 562ba0bb. Dropping Vue table and map restyles failed all five cases. They passed individually after restoration. The 76 adapter and lifecycle files passed in shuffled order (seed 1010). The six conditional exclusions in the original root suite cover tables without empty marks or image export and graph and sankey without static output.

Before the browser changes, the four site CI shards covered all 1,300 cases exactly once, but 46 of 70 project and file combinations used fallback durations. Refresh timings on real built pages and recheck discovery through all four shards.

January 1 formats as a year by design (core locale format.test.ts). Assert the full year heading in 1/d. Keyboard focus returns the focused mark’s accessible description and the individual row’s data. A connected path has one shared accessible name. The one-point case announced “1 data points”. Phase 2/d owns the narrow grammar fix and four static label changes with a byte comparison.

1/d 6446f4a3 replaces elapsed-time and conditional checks with observed keyboard, pointer, frame and row results. On the combined tree 84 cases passed with three existing race exclusions. Replaying a lost debounce cancellation revived the stale filter after Escape. Replacing inferred year with month broke both interval tooltips, and each passed alone after restoration. The 16 sequence project cases survived intact. The table split and map pointer case add 12 project cases, from 944 to 956. Preserved SVG and visual baselines and documented the isolated port.

At 1790bd9e the full accessibility, visual and four invariant projects passed 684 cases in 13 minutes. The 23 skips are existing project exclusions. No new skips or baseline updates. A trial merge with v10 phase 5 (e3ee87b1) succeeds. Refresh the v10 base after the phase 1 review to keep unrelated product changes out of its diff.

1/b 82fa3c16 replaces network idle with observed readiness, checks request order through the first index fetch, and moves landing tests by subject. All 1,300 existing browser titles remain with 96 moves and four added project cases. I compared all 21 skip expressions before and after, including the seven flagged by check-lane. They are identical. The second link can drift after hydration. A separate fix must keep it aligned, release on user input, and preserve browser restoration.

The follow-up to 1/b owns landing-anchor.ts, its unit tests and the integrated browser spec only. Require deterministic growth above the second link, the original 0 to 120px alignment, correct listener and timer cleanup, and no interference with inputs, smooth navigation or history restoration.

Checked the continuing v10 diff for new test directories. The new publisher and chrome Playwright cases check real computed styles and font advances. Added vanilla theme to 3/b. Recheck the scope whenever the v10 base moves.

Phase 1 gate on 7066cc95. Build, lint, typecheck, boundaries, generated assets, tree-shaking and bundle checks passed. Vitest reports 15,832 passed, including three expected failures, with the same six conditional skips. Of 33 removed or renamed titles, 23 are the updated adapter cases and 10 are lifecycle and selection cases. Four new cases. All 9 static and 277 script checks passed. Site lint has nine existing CSS warnings, check has zero errors and all 3,177 unit tests passed. The original inventory predates one v10 tile test.

CI site shards passed 1,254 browser cases with 50 platform exclusions and no flaky cases. Combined the four Playwright reports and ran the repository's timing writer. Under the new assignment all 1,304 cases are listed exactly once with timing data for every project and file. The measured work per shard is 406.9 to 407.4 seconds. Run the anchor fix separately before tagging.

Phase 1 review accepted both findings. The port rules had manual CLI checks only. The config now takes the Ladle command, URL and reuse policy from scripts/ladle-server.mjs. Tests cover local and CI defaults, isolated ports, both boundaries and malformed values. All 13 failed under at least one of ten deliberate changes and passed alone. A real run on 61126 passed, with the same project and title list. The review also found Svelte restored timers too late if mounting failed. Vue had the same gap. In both adapters, a simulated setup failure broke the following case on the old code. With restoration registered immediately after the clock starts, only the injected failure remains. All 35 adapter table cases pass without the injection.

Integrated the three anchor files from 10f9f2cc (t3/fix-landing-anchor-hydration-drift, base 5259bd63), keeping unrelated v10 work out of this phase. Growing the page 600px above the second destination left it at 648 and 688 on the original site. The rebuilt site held both inside the 0 to 120 band. The Navigation API distinguishes links to sections from browser traversal. Without that signal the browser retains control. Repeated identical hashes and vocabulary filters do not trigger a new section hold. The site cannot distinguish an input-free assistive scroll during an ongoing browser scroll.

The original twelve-second test passed with eleven- and thirteen-second cutoffs. Checking the actual target at 11,999ms and 12,000ms detects both. The smooth-scroll test now checks intermediate positions, since a jump can also emit multiple events. A forced jump failed both projects. The final 25 anchor cases passed with one existing mobile exclusion. Updated just the two anchor timings. The four shards collect all 1,312 project cases once.

The second review confirmed all three corrections with no regressions. The live Playwright smoke run verifies the config calls the port helper. The script suite has 290 passing tests and root Vitest reports 15,829 ordinary passes, three expected failures and six exclusions. The rebuilt site passed all 3,202 unit, 1,035 acceptance and 14 local Pages checks. Tag 9095652c retains the reviewed anchor work with stricter timing and scrolling tests. After tagging, included the original anchor commit and its v10 ancestry, resolving both test conflicts to the reviewed versions. Phase 2/c now includes the new v10 paint directory.

Updated the landing base to v10 at 5f3aa7bf in 706453f2. This is mid-phase 7. All nine files failing the updated baseline are unchanged from that v10 commit. With the same test refactor on the last green v10 tag (5657b01d), 16,353 ordinary tests, 317 script tests and both bundle checks pass. On 5f3aa7bf, 16 cases fail in publisher-families, theme-tokens, race shell and mount, and static map parity and goldens. Three script checks fail for pending API approval and a cyclic chrome.subtitle overflowing visitStyleTree before validation. Eight entries exceed the current tree-shaking budgets. Recheck the next stable v10 tag, including existing /chrome/subtitle path and cycle-safe rendering. Keep the tests, snapshots and budgets intact. Resolve any remaining defects separately before integration.

Merged v10 through 02fdc53e. A forced update to an equal Svelte race spec produced five unexpected DOM mutations. The combined case checks both radii, keyboard focus, speed and fractional playhead. All 55 race adapter tests passed. Direct migration checks detect dropped dual-axis theme, y to theta, string chrome color and string curve arrow changes missed by the captured stories. The object curve default survived, so 2/f owns a separate check.

2/d 473355dc checks real chart rendering, Replay, clipboard texts, all 19 channel sets and label geometry. The 33 mutations include a wrong chrome color and chart remount. All 42 changed cases passed in isolation. Kept one capture compilation per suite and moved the arc approval data to a fixture. The review found unchecked connector endpoints and a duplicate Ajv setup. Both fixed. Moving the arrow target to the placed label and accepting version 2 now fail their respective tests. The chart name uses the singular for one point. Verified the four expected one-byte SVG edits. On the integrated tree all 3,718 core, example and static cases passed, as did five mixed trend browser cases with exact chart names. Related counts are assigned to 4/c.

At 78818582 all 317 Node tests pass, including the approved API and cyclic-input cases. Generated files, package boundaries and library bundle pass. The v10 base still has 11 entries over the tree-shaking budgets. The two new paint suites from 053d91e7 postdate the phase 2/a starting point. Their playback case accepts an empty result. Added 3/e.

The full suite at 78818582 reports 16,632 passes including three inverted cases and six existing exclusions. The seven removed or renamed titles match the keeper table. Site and browser discovery did not change. At 4d3b7c8e, including v10 through 053d91e7, all 730 compiler and playback cases and 9 packaged static cases passed. Returning an empty frame or setting every rendered fill to var(--brand) still passed the new headless case. Both changes were restored. Recheck both in 3/e.

2/a 9e1732b3 covers series membership, legend state, layer paint order, clipped rows and error paths. The pure split retained all 601 static test declarations I compared. Of the 3,853 original cases only 16 changed names. Ignoring hiddenSeries now fails on an unexpected second line. The integrated suites passed 3,868 cases with the existing expected legend failure. A follow-up audit will finish reviewing the single-assertion candidates. The accessibility table exposes all rows even for hidden series, and independent layers can repeat endpoint labels. No specified contract yet requires these to match the legend.

2/c 1495eddf covers stacked bars, line and scatter groups, signed bands, ribbons, connector suppression and actual comparisons in the placement sweep. No test body changed across the 388 static declarations in the move commit. The positive leader control detects ignoring connector false. Forcing every placement to score poorly now fails for lack of comparisons. All 1,805 integrated cases passed. The dense facet fixture exercises only suppressed outside labels. The default bar label case does not yet distinguish auto from all, so follow up with a crowded chart.

Inspection of the remaining lines validation, sequence annotations and fit suites confirmed real accepted and rejected inputs, expected paths and projected output. Sequence validation leaves error codes open, now assigned to 3/f. The bar density filter treats auto and all identically regardless of crowding, so a default check must instead detect endpoints or none and compare actual output. 3/f covers this and the positive facet control. Checked live references to the renamed files. The compiler mark-options suite is unchanged, and the two annotation resolver suites still exist.

Rechecked v10 at 2e79b7ee in 821ad1e8. All 50 related paint cases, generated artifacts and tree-shaking budgets passed, including the eleven updated on the v10 branch. No budget edits in this work. The sequence check still accepts invalid-sequence for an invalid-timing overlap. The default bar check rejects none and accepts all as predicted. All 172 cases passed after restoring the originals. Added precise observer checks to the vanilla briefs after reviewing the latest v10 tests.

At 821ad1e8 root Vitest passed 16,654 cases including the three known inverted checks, with six exclusions. Browser and site discovery stayed unchanged. Checked the expanded inventory for 28 renamed or removed titles. Six had the wrong suite name, ten split the June sweep, two connector cases share a positive and negative control, one clarified theme priority and nine replaced 11px reference labels with 12px. Since v8 migration explicitly supplies 11px labels, restored those nine rows alongside the 12px and 14px rows. All nine failed under incorrect bounds, ignored offsets or skipped collision placement, and passed in isolation after restoring the source. All 41 reference-line cases passed together.

Synced v10 phase 7 at 0d3376b7. All 83 affected Race cases, 317 Node checks and bundle checks passed. The v10 workspace remains independent.

2/b 2d674279 preserves all 437 test bodies in the move commit, including 235 moves. I verified TopoJSON now decodes the three intended polygons. The projection keeper failed on ignored parallels, and assigning Texas data to California failed the join test. All 1,214 cases passed on the combined tree and their expanded names matched exactly. The additional small viewport probe was temporary. Lane 2/h will retain it. The separate geo type check still has 19 existing errors.

Integrated v10 replacement handling at 4732aae4. The 15 entrance case bodies are unchanged and the new replacement case runs on all six mounts. The combined adapter and lifecycle run passed 639 cases with four existing exclusions. All 46 relevant Chromium cases passed, covering publisher changes, paint, map sizes, interaction and mixed trends.

9855b299 introduced a map assertion comparing two undefined legend properties. I verified the original passed with the key entirely absent. The integrated check in 7bfbc72a names the three features, their colors and bins, six swatches, five tick values and the full continuousLegend. Dropping the legend or using brownTeal instead of redBlue now fails. All 1,215 map cases passed after restoration.

2/h 46f84c08 adds 50 rows across three widths and two text sizes. The input files match 2/b exactly. Changing the overlay inset from 18 to 10 failed all six top-left cases, and the complete map suite passed 1,265 cases after restoration. The 330px overlay overflows on host-measured text. Lane 2/i owns the fix and removal of its exception. The region bar width excludes its context text, which fits in the band. The renderer does not use that width for text clipping.

The 2/f review found that chart.schema.json could accept categorical and the credit test checked a control without the credit. Both shared schema cases now reject that enum and rendering the original document checks the exact unknown source error. Before the fixes, adding the enum or silently dropping a saved credit in the rebuilt static entry passed. All three now fail and pass alone on restoration. The release cases use local bare Git repos and a recording gh executable. I also checked the script groups that received a pattern scan. Replaced the shard split self-comparison with exact memberships for both discovery orders. A 1s fallback, reversed tie order and shortest-first scheduling each passed before and failed after. The other groups check bundled artifacts, generated rules, CI YAML and dry-run recipes, so their structural checks are appropriate.

2/f abc04c7c includes the two reviewed corrections and the shard check. Verified all 28 static test declarations through the script moves. Each of the five v8 changes now fails independently, including the previously missed object arrow. All 1,648 migration and parity cases and 321 Node checks passed. This includes v10's own API inventory update from 3fb7f982. The new packed Chromium exercise reaches WebGL but detects the known provider issue on all three adapters at that commit. Each uses 23px with no diagnostic for a bad local size instead of the provider's 27px. Keep the exact expectation and rerun test:packed-browser after v10 phase 8.

2/e Integrated 429a7849. Compared 117 moved cases, passed 1,366 tests and ran the 200-key benchmark separately. Disabling frame reuse cost three draws for two playheads. Freezing the first period lost four units from the domain. Both failed the new cases. CI guards work per frame. Host-dependent latency stays in the manual benchmark. Kept population variance and standard deviation as already implemented and tested in OpenChart. The existing OpenChart tests specify population statistics for both operations.

2/g Integrated b5dbb3a3. Of 103 candidates, 37 were strengthened and 66 retained with rationale. All 476 affected tests passed. Removing the symbol clamp and ignoring the column budget failed their cases. Reproduced a fourth row with maxRows 3 and assigned the overflow fix to 4/d. Kept the negative legacy-label check alongside exact endpoint, legend and warning checks to catch a reintroduction.

2/i Verified the three input files against 74ceb3c5 before taking the two add/add outputs from 96d0b1d4. Restoring the missing gutter condition failed the overlay case. Confirmed visually at 330px that the final word wraps intact. All 1,306 integrated geo tests passed. The isolated run counted 1,361 because it still had the unsplit v10 cases alongside the new files. The 200px tile probes bar width only. Very narrow tiles can exceed the inset for unbreakable category text and active-value rows.

Phase 2 tagged 427e7769. All six phase commands passed. Root Vitest reported 16,820 including three expected failures, plus six skips. The demo reported 12,162 passes and one expected failure, scripts 321 and dist 9. Compared discovery and expanded runs. All 23 changed or retired leaf titles since ac-landed are covered by the map, graph, playback and compiler audits or the upstream mount validation changes. All 40 map sizing and font browser checks passed. Generated files, boundaries and library bundle passed.

The isolated e88e0cd4 control produced the same 17 screenshot failures out of 160, with byte-identical actual images in both runs. It exceeded the same ten tree-shaking budgets. Eight byte counts were identical. Static PNG increased by 20 bytes with the singular noun and createGeoMap shrank by six. No budgets or baselines updated. Recheck after v10 phase 8 and design integration.

Phase 3 includes v10 binding tests that appeared after phase 1. Git reapplied the revised React controller test to Chart.sequence.test.tsx on the merge. Include new export tests and host font changes in the vanilla audit.

The e1ea336c sync passed the packed React, Vue, Svelte and WebGL publisher checks and the merged adapter suites.

Phase 2 review. Accepted the nice-boundary issue for 3/h and the horizontal column issue for 4/d. OpenChart documents both options. Declined changing variance and stdev to sample estimates. OpenChart at 11b66425 already tested 6666.667 and 81.65 for 150, 250 and 50. Changing those numbers would alter published charts. The separate sample estimate for the density bandwidth serves a different calculation. Document the denominator explicitly.

3. The refreshed v10 base at 44b4f00d passed all 815 adapter and export checks, 17,064 root results including three expected failures, six skips and 321 scripts. Traced the six retired titles to the graph restyles and the changed controller contract. The legend column check now verifies all eight labels and placements across four rows without prescribing the unintended three-entry row. Removing a position and collapsing row four both failed. The case passed alone and all 58 related tests passed. Regenerated the aggregate reference and checked generated outputs.

3/d Integrated b79ecd36. Matched all 100 declarations, 96 untouched bodies and four changed cases. All 1,036 acceptance cases passed in 56 seconds, down from 192 in the isolated baseline. A throwing Astro config failed both variants and left no directories. Missing bunx used to produce undefined and null. Propagating spawnSync errors revealed ENOENT, then the keyed case passed alone. Updated the suite references. Site lint passed with nine existing warnings and Astro check had zero errors.

Integrated v10 through e0b1e53b, including its measured phase 8 size budgets and new Race geometry. All 19 affected root files passed (667 cases and 14 skips) and 820 site cases passed. Packed browser consumers, package scripts, generated files, boundaries, library bundle and tree-shaking passed. The ten new Vue skips are inapplicable structural variants introduced by v10. Audit their real membership in 3/g. Watch for the overlapping Race export changes when integrating 3/b.

3/c Integrated 2a07a44f and its review fixes through 3f78b92b. Confirmed 72 cases moved verbatim, 388 demos still validated including 42 former per-page checks, 86 blog figures each rendered once, and 36 distribution and correlation demos checked for source and size. Opus verified compatibility with old links. The review found one leaking interval, five observers, incomplete diagnostics and assertion-dependent analytics teardown. The probes now show zero intervals and observers, no client or URL leak on failure, and three previously missed error mutations caught. The full run exposed a separate ResizeFrame worker hang. Awaiting both imports and disabling ScrollTrigger removed eight teardown errors from its isolated run. All 3217 site cases now exit cleanly. Astro check and lint passed with nine existing CSS warnings. Synced v10 through 125b062d, preserving the strict React fallback probe and the phase 1 real Race tests. All 312 React cases, packed consumers, publication stress and generated checks passed.

3/h Integrated bf78565e with the exact 2/e input. Explicit nice now rounds the width and aligns boundaries. The initial change also aligned omitted nice, which shifted a real histogram from a $20 start to $0, regrouping donations, changing one screenshot and failing eight v8 parity cases. Kept the documented and shipped rounded width and original minimum for omitted nice, and documented all three cases. A new compiled example fails under that unintended default change. Restoring the old implementation failed nine cases. All 13 targeted cases passed individually, 6848 combined results include one expected failure, all three screenshots, generated files and build passed without approval edits. Nonpositive step and maxbins in authored specs are an existing validation gap.

3/e Integrated 93def31f. All four playback mutations escaped the previous test. The restored combined tree passed 214 tests. Returning an empty frame failed at t=0. Existing sequence coverage caught all four sequence mutations. A valid key repeating across periods triggers a false identity.invalid-key diagnostic in the internal envelope. See 3/i.

Merged the v10 design through 5ccc0bac. The isolated v10 control failed 260 tests in 12 files. All failures matched the integration, which had six more failures in four files. Corrected all six by exercising the new contrast rules. Cyan now distinguishes light and dark in all adapters. A forced darkening mutation failed each parity case. A missing adjustment failed all three adapter checks. The named graph ramp now accounts for edge contrast. Two hundred thirty-five affected cases passed. The publisher migration probe found the square bar drawn as a rect. Querying its data-mark checks both shapes in eight browser cases and caught a wrong CSS fill in both modes. No approvals or baselines changed. Recheck the shared failures as v10 integrates its design.

3/f Integrated 04a31aa8 after matching all three 9efdfc86 inputs exactly. Preserved the 117 rejected inputs. Relabeling scheduler issues invalid-sequence failed 19 cases. All 422 bar and sequence cases passed, including 178 in the three files. Narrowing data to rectangle marks resolved the three reported country type errors. Both all and auto submit every bar label to the collision pass. Check the density documentation and crowded rows in the final pass.

Synced v10 fcbd84a1 and 49fb9da4. At fcbd84a1 the parity dump matched untouched v10 byte for byte across 526 entries with the same 233 failed comparisons. Tree-shaking had the same 11 overages. Static PNG and SVG were each 366 bytes larger, geo six bytes smaller. No limits changed. Packed publishers, 339 scripts, 1565 affected tests, 32 motion and map cases, 1036 site acceptance cases and 14 deployment checks passed. The later v10 commit supplied reviewed static output. Its 226 affected checks passed. Preserved the migration check that asserts the full set of painted bars.

Synced 8130fcb5. The zero-baseline article found no bars with its old rounded-path selector. The v10 rect selector passed all four cases. Updated LabelDensity guidance for bars and columns in the reference, comparison and type documentation. The all mode offers all labels for placement and still resolves collisions. Both schemas and llms-full were regenerated. Generated checks and the 76 schema and public API cases passed without approval changes.

Synced v10 reference labels and Sankey through db7ce07b. All 259 affected tests, nine dist tests, generated checks and 339 scripts passed. The 526 parity results matched a separate db7ce07b build byte for byte. The same 237 cases differ from the pre-design reference in both. The fcbd84a1 browser run passed 480 with 17 skips in Chromium library projects. Site had 1,259 passes, 50 existing skips and three failures in the 3/j brief. Its unit run passed 3,217.

Synced v10 through 0da77e84, including its graph paint, Canvas and WebGL regressions and measured bundle limits. All 676 graph cases passed. Tree-shaking passed with the published v10 budgets. Static SVG is close to its limit. The desktop playground analytics case passed isolated with unchanged timeouts. New Race palette overlap discovered in the v10 theme audit is covered by 3/l.

3/g Merged f746f060, preserving newer v10 callbacks. All 843 adapter cases and three Svelte packaging tests passed. Dropping warning delivery failed the Svelte handler case, which passed after restoration. Both React suites use one corpus helper after the integrated lifecycle suite reached 804 lines. All 88 cases in those suites passed. Updated graph lifecycle guidance. Kept the strict React fallback probe and the Svelte work-count budget. Four Svelte components expose no export handle, so tests check their visible content and leave export to the public vanilla and sibling interfaces. Ten Vue rows removed were never runnable because those props cannot recreate the mount.

3/i Merged 31d4f9e0. Both public compilers now accept an observation that recurs once per period. Same-period duplicates still fail. Missing keys are skipped with the existing warning. All 334 affected tests passed and omitting the diagnostic time channel failed the three targeted cases. Two more defects reproduced directly against built packages, stale suggested fixes and disappearing keyed playback bars, will be addressed separately. Visual comparison at 0da77e84 had 74 passing screenshots and 86 differences. Every changed image was byte-identical to the v10 control. No baseline edits.

Synced v10 reference ink through bef8986b. All 371 affected tests passed. With the playback diagnostics the static SVG and PNG entries exceeded their limits by 434 and 10 bytes. Check the fix with the unchanged v10 budgets.

Entry size. Consolidated duplicate token names and inclusion rules in theme-tokens.ts. Measured static SVG fell from 1,035,698 to 1,034,001 bytes, saving 1,697. All 888 serialized SVG states matched the original across 37 themes, two modes, four mount contexts and three lifecycle states. The 17 focused visuals had five passes and twelve existing v10 diffs which matched the control image bytes exactly. Vanilla passed 4,284 with two expected failures and six skips. Static, scripts, package and boundary checks passed.

Synced v10 through 22fb2437, including its exact design approvals and publisher hairline assertions. All 1,662 affected cases passed. The 1,587 migration cases passed in the standalone v10 control and the 526 signatures matched byte for byte. Moved the unchanged geometry and style allowances into migration-v8-allowlists.ts so the single compiler pass stays in a 664-line suite. The full entry size check passed after the token consolidation.

The separate test-file type scan against 22fb2437 caught a TableState import from the wrong package and two contextual spread errors after sharing the React fixture. Fixed the import and constrained the helper to objects. All 97 affected cases passed. The six-package comparison has 975 diagnostics against 1,082 upstream, with no new messages found on added lines. Package typechecks exclude these test files.

The integrated Vitest run identified two mismatches. Restored v10’s literal named ramp expectation because cef097c7 protects authored edge colors. Kept full CSS token names in the shared property writer so the role registry can find both spacing consumers. All 888 output checks and 55 focused tests passed.

3/a Merged 632d6107. The four conflicting preimages were identical to the 1862ca1f inputs, so the split versions keep both sets of behavior. Verified all 466 declarations before assertion changes by AST. Integrated 230 files with 3062 passes, two v10 expected failures and six existing skips plus nine dist cases. Kept the newer mount-binding and export contracts. Proof in 3a-proof.md.

3/b Integrated 6b936dae. Matched all 445 declarations at the pure split by AST. Transferred both v10 graph additions and retained the upstream detached GIF and uncommitted restyle tests, including their hooks. Verified all 334 vanilla files with 4292 passes, two expected failures for 4/d and six existing skips. Three no-throw candidates and a duplicate canvas case warrant a focused pass. Proof in 3b-proof.md.

Synced v10 to d13f8294. Both clean v10 and the combined build failed the same 123 cases by title while v10 was promoting its new defaults. The additional 13 failures matched the intended changes to stroke, fill, sequential colors, tick size and type metrics. Use the promoted literal colors, the map's center and log plot edges as anchors, and verify projected tick visibility and opacity at three frames. All 175 affected tests pass. Breaking alignment, label admission, log-axis color, scale range, legend slots or endpoint colors fails those checks. Bundle limits, generation and boundary checks pass, and the 888 token states still match the v10 control. The phase gate follows upstream's pending migrations.

## Follow-ups
