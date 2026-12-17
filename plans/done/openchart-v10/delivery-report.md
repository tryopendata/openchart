# OpenChart v10 delivery record

The comparison starts at v9.18.1, commit `8a297532`. Consumer tests staged the six packages locally as `10.0.0-rc.0`. The first public candidate is `10.0.0-rc.1`. See the [migration guide](../../../docs/migrating-v10.md) for installation and compatibility.

## Reproduce the change

From a built checkout, run `bun run test:packed-browser` to exercise installed React, Vue, Svelte and WebGL consumers. Run `node scripts/verification/live/check-publication.mjs` to check typography, palettes and color separation. For the visual comparison use the [offline browser replay](../../../scripts/verification/live/README.md) and [design decisions](design-review.md). See the [upgrade guide](../../../docs/migrating-v10.md) for the CSS example, the retired imports and a saved-document migration.

## Checkpoints

Each tag uses the prefix `openchart-v10-phase-` followed by its phase number. Test totals count passing Vitest cases at the checkpoint, excluding expected failures and skips.

| Phase | Commit | Tests | Delivered |
| --- | --- | ---: | --- |
| 1 | 8ee35cc9 | 14,849 | Frozen v9 inputs and output, public API inventory, browser replay and packaged consumers |
| 2 | cdaf1631 | 14,872 | Retired 20 layout metrics and five geometry functions from the public roots |
| 3 | f5ae9ea6 | 14,941 | Published the authored grammar and exercised it before enforcing it |
| 4 | f946a530 | 15,825 | Strict runtime checks, v9 migration and recoverable update errors |
| 5 | e3ee87b1 | 16,220 | Shared theme resolution, validation and font measurement inputs |
| 6 | 5657b01d | 16,349 | Scoped publisher CSS, per-document observation and chart and table updates |
| 7 | 0d3376b7 | 16,623 | Appearance across all eight mounts, portable paint and detached image exports |
| 8 | 8314183b | 17,095 | Shared adapter decisions, rejected-draft recovery, controlled state and provider support |
| 9 | 22fb2437 | 17,253 | Family-specific fitting, contrast and comparison against v9 |
| 10 | 3ad1544b | 17,402 | Promoted defaults, migration parity, upgraded docs, site and installed-consumer checks |

## Review decisions

- Kept the established strict React error boundary for unhandled failures. A caller can opt into invalid-spec handling. When a replacement also fails to render, the aggregate must surface the renderer failure.
- Kept the deprecated `clarity` import and OpenStudio's two automatic-height helpers after checking real consumers. The 680px four-panel example exports at 465px with the new ticks. Setting 12px ticks restores 467px.
- Fixed feedback from library CSS into nested mounts, mismatched host and authored color handling, late fonts, repeated diagnostics, rejected edits losing state, and detached GIFs inheriting uncommitted page styles.
- Preserved explicit publisher choices. Automatic contrast and spacing changes do not guarantee readability for every custom combination. Keep direct labels or other redundant cues in grayscale. The display face is optional and never downloaded by the library.
- Chose row association over placing a dense grouped value beside a different series. The two reviewed mobile stories retain every value. In saved 390px migration fixtures, 10 of 33 and 4 of 15 values cannot fit their own rows and are hidden. The tests pin exactly which values are omitted. Data is retained.
- The [size record](architecture-debt.md) lists the measured increases. The final audit found no change to import or residue checks. At the phase 10 tag, React DataTable and Sankey had two and three bytes of headroom respectively.

## Verification at the phase 10 tag

- Build, lint, typecheck, generated artifacts, package boundaries, library bundles and tree shaking passed. All 866 test files passed. The three expected failures track legend wrapping and a narrow pie layout. Sixteen tests were skipped. All nine static tests and all 325 script tests passed.
- The site passed lint, checks, 3,181 unit tests, the build and 1,036 build assertions. The isolated OpenStudio build and typecheck passed. React, Vue, Svelte and WebGL consumers ran from installed tarballs. Rolling back to the six v9 packages reproduced the original SVG hashes of both saved documents.
- Reviewed 150 changed Darwin captures, including 27 corrected comparisons. Ten matched without changes. All 28 standalone image comparisons passed visual review.
- A Chromium publisher exercise changed a title from 23px to 30px through inherited CSS. An export issued before the next frame kept the old palette. A simultaneous invalid spec and 33px override returned `INVALID_SPEC` at `/chrome/subtitel` and retained the 30px chart and export. Correcting the spelling applied 33px. The OS theme changed its ink without resizing. Destroy removed all content.
- The import audit detected an aliased retired metric, retained the supported facet helper and returned an error status without editing the file. It found no migrations in the eleven packaged consumer fixtures.

## Cost on the phase 10 build

The same machine ran the frozen v9 controls and v10 in alternating order after warm-up. These are milliseconds, reported as median / p95. Other work shared the machine. Use these measurements to locate costs, not to predict rendering time on a particular device.

| Operation | v9 | v10 |
| --- | ---: | ---: |
| Mount | 34.70 / 35.40 | 40.90 / 42.30 |
| Resize | 29.85 / 32.10 | 30.85 / 31.90 |
| Late fonts | 15.06 / 19.96 | 16.02 / 19.05 |
| Change one publisher class above twelve charts | 33.35 / 37.10 | 40.35 / 44.00 |
| Computed styles in that class change | 8.67 / 8.90 | 8.91 / 9.78 |

The largest added median costs were 6.20ms to mount and 7.00ms to refresh the twelve charts. The style portion of that refresh grew by 0.24ms. The teardown check found no remaining drawing or workers. Median validation time for accepted small, dense and layered inputs was 25, 56 and 71 microseconds. The 5,000-point scatter check passed at a 12.82ms mean and 33.4ms p95.

## Checks after integration

The testing changes through `ea7d542e` are included. The independent check of `404f64ba` confirmed all nine corrections. These cover the plot boundary for column labels, full font metrics in facet measurements, the scope of the migration rule checks, React recovery after an initially invalid spec, the 3D graph node cap in all three adapters, JSX import auditing, production compiler parity, wrong-type theme diagnostics and appearance option documentation.

The 294 frozen output routes still cover the same 49 documents in two modes at three widths. The plot boundary fix changed six long-category column outputs. All seven values remained visible. The combined build has more room under the existing limits after the shared token changes. For example, the React table now takes 239.9 KiB of its 241 KiB limit.

The combined checks ran on remote hosts through `rr`. The Linux unit run passed 17,608 tests in 903 files, with three expected failures and six skips. The first sync omitted the static PNGs because of a top-level ignore pattern. Restoring the 28 tracked fixtures to the runner let all 50 static PNG checks run against the original files. No pixel tolerance changed.

On macOS, lint, build, typecheck, boundaries, library bundles, tree shaking and generated outputs passed. All nine static cases and 343 script checks passed. Installed React, Vue, Svelte and WebGL consumers and the publication check also passed.

The plot boundary fix also changed four desktop screenshots. In `bar-vertical`, `long-axis-labels`, `rotated-labels-with-source` and `simple-columns-flat`, the tallest column leaves insufficient vertical room for the larger value text. Comparing the captured pairs at their original size confirmed the fallback from 13px to 10px retained all 12, 7, 6 and 8 values respectively, with the same marks, categories, titles and sources.

Across Chromium and WebKit, 883 browser checks outside the screenshot projects passed and 23 were skipped. The skips are conditional on the device, input mode or browser. Only the four reviewed desktop captures differed in the first run. The full screenshot rerun matched all 136 desktop and 24 mobile baselines with updates disabled. Both performance cases passed on the M1 Mac, with a 22.01ms mean and 33.4ms p95 for the scatter case. The M1 and development-machine timings were measured on different hardware.

I supplied the 18 tracked site PNGs that the remote sync omitted. The site passed lint, type checking and 3,220 unit tests on Linux. I stopped the first build test run when the host was spending most of its time paging. A two-worker rerun on the M4 Mac rebuilt the 198 pages and passed 1,036 assertions.

A further [testing update](../openchart-test-quality.md) through `89ed6428` included horizontal bar placement, the split migration checks and a root ignore exception for the 28 static PNGs. The testing agent compared all 294 outputs. Four stacked-bar SVGs changed at 330px and 360px in both modes. Two Transport values had been drawn 15.84px off their rows. Those values are now hidden in the SVG, with all 25 bars retained. The updated checks passed 343 script cases and the bundle limits.

I rebuilt the joined tree on the M4 and ran the whole package suite with six workers. It passed 17,649 tests in 904 files, plus nine static checks. Three expected failures and six skips remain. All 160 Darwin screenshots matched again on the M1. The site results and broad browser matrix above predate the second testing update. After that update, the targeted Chromium and WebKit run covering bars, motion, accessibility and interaction passed 62 cases with three conditional skips.

## Remaining limitations

The [follow-ups](delivery.md#follow-ups) cover stopping a synchronous batch of diagnostics when a handler destroys its mount, splitting compiler validation helpers, sharing the adapter warning formatter and checking migration label contrast against the actual painted background. Exact migration pairs are enforced today. Independent rule checks cover a subset.

Some limitations predate v10. The compact slope example has overlapping tied endpoints. A signed bar value can be omitted where adaptive placement runs out of space. The dark draw-it-yourself fixture still shows a pale title against a light surface. Small map regions and gray reproductions need review at publication size. The [family notes](design-review.md) record the measured tradeoffs.

The [final testing changes](../openchart-test-quality.md) through `f942e4b3` fixed the legend and pie cases recorded as expected failures above. The final layout sweep covered 40,000 layouts without exemptions.
