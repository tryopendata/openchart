# OpenChart v10 authored spec contract

This report covers the [RFC](rfc-v10-spec-contract.md) and [delivery plan](v10-contract.md). The control is OpenChart 10.0.0-rc.2 at `22747d6f`. The repository still uses the RC version number. Publishing and downstream rollout are separate release operations.

## What changed

| Local checkpoint | What to try |
| --- | --- |
| `v10-contract-phase-1` | Pass a nested layer to `compileChart`. A line and its points survive. Call the disposer returned by `registerChartRenderer`. Clear overrides and check that the built-in renderer still draws. |
| `v10-contract-phase-2` | Run [recipe 10](../../docs/agent-patterns.md#10-aggregation). The six sales give West 80,000, East 103,000 and Central 60,000. Compare with an explicit aggregate transform. Check shared positions, independent y and channel legends. |
| `v10-contract-phase-3` | Pass wrapped rows and an inherited layer through the installed framework components. Check `valid` before accessing `result.spec`. Reuse a warning callback across compiles. |
| Final integration | Check signed stacks, temporal clipping, tooltip values at earlier periods and accessible tables with observations from more than one layer. Use [the migration checklist](../../docs/migrating-v10.md) before updating saved figures. |

The phase tags are checkpoints. The final integration includes the fixes from reviewing those checkpoints. Ordinary interval bars with categorical positions use the RFC's rejection option. Use the range mark with `style: "bar"` to show both endpoints. Independent y requires exactly two leaves. A chart with multiple leaves cannot facet. Unsupported grouping, missing fields and unsupported legend placements produce errors at the authored JSON Pointer.

## Review decisions

- The first review found unsound type narrowing for mixed and partial records, invalid channel combinations and generic forwarding failures. The fix retains uncertainty for arbitrary records and uses the authored family types for validated inputs. Later malformed rows, epoch time inputs in recommendations, inherited rule positions and deferred label-placement diagnostics all gained regression cases.
- The second review found six reproducible problems in panel grouping, effective position types, bar scale overrides, shared palettes, aggregate axis labels and the owner of an independent-axis bound. Nine failing examples confirmed the problems before repair.
- Final review covered the engine, adapters, playback and release checks separately. The implementation now clips dates by timestamp, checks count compatibility, rejects invisible group splits, applies waffle bucketing after transforms and preserves accessible names for measures even when an axis title is blank. Stacks use separate positive and negative accumulators. Centered and normalized aggregate stacks reject negative totals with a grouped-bar repair. Binned counts stack only with an explicit request.
- Shared quantitative keys and marks use the same scale. The first explicit setting in layer order wins. Independent panel scales omit their global key because a single key would misstate the values. Later data layers contribute to accessibility. Repeated overlays are deduplicated without joining unrelated measures or counting decorative labels as additional observations.
- Playback keeps prepared category ranks and per-period numeric tooltip values. Two tooltip slots reading the same invalid field have distinct warning paths, even when the matrix stores a single column. A legend toggle uses the rendered series after filtering and overrides.
- The release checks now execute the published migration helper, compile the generated React snippet, check both orientations of stacked recipes and load the typed schema fixture on Node releases where type stripping is opt-in. Testing the generated JSX caught a stylesheet import and widened field names. The example uses an explicit row type and a CSS import in the stylesheet.
- Rejected in-place edits leave the last accepted rows available to resize and CSV export. Replacement validates a chart with its sequence before teardown. React, Vue and Svelte retain the companion when a family switch fails. The fix review identified a second consequence of protecting the accepted data. Readers now recognize a private copy as the same revision, so both duplicate-key observation pins and unkeyed slice pins survive rejection and resize.
- The engine fix review exposed four further edge cases, all reproduced before repair. An object cannot identify a time frame. A size range needs two nonnegative numbers. Normalized and centered interval stacks refuse negative totals. The mount reads waffle categories from visible cells, so an excluded category still counts when protecting the last visible series. Adding a series key to every cell changed the v8 styling comparison. Reading the drawn cells kept those fixtures intact. Hidden SVG cells retain their primary label while their fallback tables include all measures.
- The cookbook tests check the positions of both endpoints where adjoining segments meet. Those assertions detect accidental grouping. The separate measure and stack tests check totals and plot containment.

## Saved figures and consumer checks

The original [49 documents](../../scripts/verification/inputs.json) were copied and passed through `migrateSpecV9`. All remained valid with no repairs or input mutations. The comparison used the source theme and locale defaults (en-US host), deterministic static IDs, the recorded desktop and phone heights, 330, 360 and 680 px widths, and both forced dark and light mode. There were 282 SVGs and 12 headless graph or Sankey layouts. No capture failed.

Only 24 SVG hashes changed. Both scatter examples lost the implicit fit and retained their point geometry and paint. The direct-label overlay now counts ten observations, excluding five duplicate labels. The bars and average-rule example reserves space for its key and counts twelve observations, excluding the rule. The [v10 control](../../scripts/verification/v10-output.json) updates only those hashes. The v9 control and input corpus are unchanged. Seven browser screenshot expectations changed for opt-in regression.

The cookbook's live playground link showed all three regional totals at 1,440 and 390 px. Hovering West displayed $80,000. Editing the field to `revenu` suggested `revenue` and left the last good chart visible. Restoring the field, wrapping the rows and raising one sale by $10,000 changed West to $90,000. East and Central stayed unchanged.

**Downstream action required.** An archived copy of OpenStudio at `ae1453ff` passed its original typecheck and exposed callers of `normalized` and assumptions about canonical inputs with the candidate packages. The read-only import audit of the app and core source reported 32 manual reviews in 3,174 files. In the disposable copy only, the trial migration read `spec`, guarded the editor's canonical subset, updated synthetic test inputs and stopped carrying a source-row ID into a histogram. That ID cannot identify an aggregate bin. Typechecking and 870 focused tests then passed.

Running the full core suite exposed four more differences. The rc.2 control passed all 6,753 tests. The trial migration initially passed 6,749. Two callers needed changes. A density sample cannot inherit an individual source ID, and the editor must keep a fold after a calculation that reads the wide sales column. A third caller sorted the source rows instead of the calculated values. The fourth check counted duplicate errors instead of identifying the missing field. The trial now checks the order B, A, C, calculated margins 2, 2, 4, 4 and the exact pointer `/encoding/x/field`. All 6,753 core tests passed after the trial changes.

This exercise left the real OpenStudio checkout and lockfile untouched. The trial included adjustments to synthetic test inputs. It did not exercise the whole app or a published RC. Coordinate the consumer migration and rerun those checks against the released packages before promotion.


## Cost of the changes

Two independent reviews supported adjusting only the six chart and static import ceilings. Ordered validation, inline aggregation, layer scales, guides, warning ownership and accepted chart snapshots account for the common growth. The import check now detects the current chart planner and the layer and measure validators in narrow bundles. No bare-import or specialized family ceiling changed.

The numbers below use KiB (1,024 bytes) and the repository's minified consumer builds. The limit is the measured byte count rounded up to a whole KiB.

| Entry | rc.2 | Candidate | rc.2 gzip | Candidate gzip | New limit |
| --- | ---: | ---: | ---: | ---: | ---: |
| `renderStaticSVG from vanilla/static` | 1016.0 | 1044.0 | 351.0 | 362.7 | 1045 |
| `renderStaticPNG from vanilla/static-png` | 1025.6 | 1053.6 | 354.9 | 366.6 | 1054 |
| `createChart from vanilla` | 874.0 | 903.6 | 296.0 | 307.7 | 904 |
| `Chart from react` | 927.0 | 955.8 | 313.9 | 325.2 | 956 |
| `Chart from vue` | 927.2 | 956.2 | 314.0 | 325.3 | 957 |
| `Chart from svelte` | 925.7 | 954.6 | 313.7 | 325.0 | 955 |

[Validation benchmark](../../scripts/verification/validation-benchmark.mjs) on Node 24.21.0. Each entry gives median / p95 microseconds per call for 51 batches of 50 after ten warmup batches. The rejection case supplies an invalid chrome block. The control rejects the valid sparse fixture because its first row omits fields. A timing there would compare different work.

| Input | rc.2 valid | Candidate valid | rc.2 invalid | Candidate invalid |
| --- | ---: | ---: | ---: | ---: |
| Small bar | 26.4 / 32.9 | 29.6 / 41.7 | 26.3 / 30.4 | 30.9 / 42.6 |
| Two layers | 69.7 / 123.1 | 76.3 / 100.7 | 104.8 / 160.8 | 71.0 / 83.2 |
| Sparse | — | 105.7 / 123.8 | — | 106.0 / 117.0 |
| 6,000 rows | 52.2 / 57.2 | 379.6 / 613.9 | 53.9 / 58.3 | 356.0 / 564.7 |
| 100 rows, 160 extra columns | 41.0 / 49.3 | 516.6 / 740.8 | 43.0 / 48.5 | 510.9 / 939.0 |

The extra cost on dense and wide input comes from examining own keys and checking scalar identities across rows. Restricting discovery to the first row would miss valid sparse columns. Keep these fixtures when optimizing validation.

Declaration build observations in milliseconds from sequential runs on the same machine. Host load varies and these single runs are diagnostic only. Svelte uses its own packager and reported no separate declaration duration.

| Package | rc.2 | Candidate |
| --- | ---: | ---: |
| core | 8393 | 3819 |
| engine | 7052 | 8771 |
| vanilla | 11007 | 7159 |
| react | 2484 | 2313 |
| vue | 3163 | 1828 |

## Verification and rollout

The [API approval list](../../scripts/verification/api/approved-changes.json) matched both revisions with their own approvals. Relative to rc.2, 112 approval records were added and 55 superseded, with no new package entry point. These are declaration and export records. Several can represent one public change across packages.

- All 935 package test files passed with 18,318 tests passing and six skipped. The run used eight workers after an overloaded first run timed out in a WebP export check. No timeout or assertion was relaxed.
- All 160 visual comparisons passed. Layout invariants and accessibility passed 636 checks with 23 skips, including two reruns after a development server reload interrupted browser evaluation. The unchanged v8 waffle styling fixtures and both hidden SVG cell comparisons passed.
- The six packages built. Lint, workspace typechecking, boundary checks, generated outputs, library bundle checks and tree shaking passed. Packed consumers exercised the React, Vue, Svelte and WebGL publisher paths. Nine static tests and 393 script tests passed. The scripts suite covered headless and server rendering, type narrowing, subpath resolution and example execution.
- The documentation site passed lint and typechecking, 3,309 tests and 1,069 build checks over 198 pages. The site checker reported five hints.
- Local phase checkpoints remain available with `git show v10-contract-phase-1` and its phase 2 and 3 counterparts. To exercise the combined result, run `bun run build`, then `bun run test -- figure-routing inline-measures shared-coordinates channel-legend`. Run `bun run test:scripts` to exercise the cookbook and installed consumer paths.

### Remaining work

Use the release workflow to produce a new RC and rerun consumer verification with the published versions. Keep the prior lockfile and original saved documents until output checks and the OpenStudio migration are complete. On a regression, hold stable promotion, restore the prior consumer versions and address the failing case under a new version. No npm version was changed or published.

The deferred work spans [issue #224](https://github.com/tryopendata/openchart/issues/224) through [issue #240](https://github.com/tryopendata/openchart/issues/240). Two existing compact rendering limits also remain. A large sparkline bubble can clip at the top even with no legend. With single-character labels, a very narrow legend can shorten its overflow count to `+...`. Neither issue was introduced by the guide changes.
