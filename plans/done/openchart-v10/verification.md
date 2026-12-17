# Verification and rollout

## Reproduce the comparison

Baseline revision `8a297532133594ee1544cac9032f37cfe68a1858`, version 9.18.1. [Frozen inputs](../../../scripts/verification/inputs.json) contain 49 site demo specs, original heights, phone heights and sequence details. The SHA-256 of the compact file is `483189396522365e3ba132691a2984d469572652c5397d31663fc758e1e3611a`. Preserve this copy through the project. Use Bun and the system XML checker `xmllint`. Capture from a clean built revision, then from each candidate build, always using these inputs. From the repository root run the following with a new output directory.

```sh
study="$PWD/scripts/verification"
out="$(mktemp -d)"
bun "$study/capture.mjs" "$out/render" "$study/inputs.json"
xmllint --nonet --noout "$out"/render/*.svg
```

[The replay helper](../../../scripts/verification/capture.mjs) loads the local built engine and vanilla entry points. Omitting the last argument reconstructs the inputs from site sources on the pinned revision only. Record revision, runtime, browser, fonts, mode, dimensions, source hash and route with each artifact. Store images and manifests with the review build. On the pinned build only, check the corrected manifest digest below. This verifies recorded colors and geometry as well as the individual SVG hashes.

```sh
echo "c6b67f81013da017b77b40cceadccd5983a135ee1bf956429f5531f0e4b7ad69  $out/render/manifest.json" | shasum -a 256 -c -
```

The digest was reproduced using Bun `1.4.2`. A different runtime may require inspecting serialization differences. The fixtures and replay live in the tracked verification harness.

Widths 330, 360 and 680 in `off` and `force` modes give 294 cases. Require 282 parseable SVGs and 12 successful graph/Sankey compiles. Verify input hashes, unchanged specs, route and dimensions. The static API takes `off` or `force`. Engine compilers take a boolean. Assert the effective mode and record actual SVG view boxes, graph and Sankey dimensions, chrome heights and text colors. In v9 the two flow fixtures use `#09090b` in light mode and `#f7f8f8` in dark mode. The terminal preset deliberately resolves dark on its own surface even with mode off. Compare hashes for deterministic repeats of the same build. For different versions review geometry and rendered differences. The static capture excludes external captions, host CSS and browser font measurement. It captures sequence zoom, settled race output and row-dependent table heights. It cannot validate live graphs, Sankey, color contrast or interaction.

## Refactor gates before the design change

Run the [public contract tests](public-contracts.md#whole-library-proof-and-release-decision) and release checklist at the v9 control, after the export migration, after strict validation and on the combined v10 candidate. For each isolated change, test against its immediate parent using the same appearance, browser versions, fonts and frozen inputs. Keep the API manifest, spec diagnostics, consumer builds, benchmark results and visual diffs with that revision. An unexplained regression blocks promotion. Establish a new visual reference only during design review.

## First design review

The [publication design review](design-review.md) records the chosen treatments, measurements and remaining limits.

Lead with `comparison/bar-basic`, `comparison/bar-grouped`, `change-over-time/line-series`, `correlation/scatter-basic`, `correlation/heatmap-basic`, `maps/choropleth-basic`, `tables/basic`, `flow/sankey-basic`, `flow/graph-basic`, `change-over-time/race`, `framing/chrome-byline` and `style/presets-broadsheet`. Render v9, shared theme alone and theme plus family changes with the same inputs. Use a bare mount first, then the site's `chartTheme` separately. Review actual-size stills and live cases. Record the chosen approach, rationale and remaining risks for each family. Freeze approved values in the registry and update the migration table.

Add stress fixtures alongside the frozen set for missing chrome, empty data where supported, one value, zero, negatives, long translated labels, dense categories, overflow palettes, layers, independent axes, facets, custom annotations, tiny parts, dark transparent hosts and partial presets. Include examples of every supported mark and every mount beyond the 49. Check the site's demo index against the family list when adding a new mark.

## Required tests

| Boundary | Observable pass condition |
| --- | --- |
| Package API | Compare the reviewed type and value inventory to packaged imports. Test retained imports, migrated examples, intentional removals, registration identity, optional subpaths, isolated framework builds and OpenStudio. |
| Strict runtime validation | Exercise all four schema roots, every public compiler, sequence companions, nested shorthand and all mount families. Require matching structural verdicts, stable authored paths, non-destructive migration and recovery after a rejected update. |
| Core and compiler | Assert full resolved roles, final scale assignments, formatted labels, plot bounds and diagnostics. Test missing, unknown, invalid, empty, zero and explicitly cleared inputs. Invalid specs fail at public validation. Unvalidated options and CSS fall back by field. Preserve frozen input and no unexplained changes under v9 values. |
| Equivalent inputs | With a shared measure function and fonts, compare CSS `--oc-title-size: 24px`, `--oc-title-weight: 700` and `--oc-text: #1b2025` against `{"chrome":{"title":{"fontSize":24,"fontWeight":700}},"colors":{"text":"#1b2025"}}` in the spec and separately in options. Assert identical wraps, bounds, ink and supported detached output. Repeat for spacing, annotations, strokes and fills, both modes, automatic mode transitions and authored dark pairs. |
| Conflicts and isolation | Mount two publishers plus a nested chart. Change one publisher's font, size, surface and series colors. Override weight in spec, provider and component, remove each and recover the prior result. Check retained explicit mark colors, no cross-talk and matching keys. Test plain CSS, Tailwind aliases, invalid values, late fonts, refresh and teardown through React, Vue and Svelte. Give the axis rule and tick text distinct colors. Cover external and registered variables in authored paints, including fallback, removal and detached output. |
| Fitting | Sweep default, 12px and 14px ticks at 330, 360 and 680px, plus 320px and the existing one-wide-label regression. Check 99, 100, 150, 199 and 200px heights, fixed and growing layouts, zoom, system fonts and the candidate font. Measure clipping, overlap, missing labels, baseline, gutter alignment and chrome reservations. Compare actual tabular and proportional numeric widths, combining characters and tracking against live and outlined glyphs. Exercise the [family checks](product-design.md). |
| Lifecycle | For chart, table, graph, Sankey, tile map, bar list, geo map and race, exercise create, successful and rejected update, resize, restyle, font load, export where supported and destroy. Reject a simultaneous invalid spec and valid appearance update, then verify old ink, geometry, state and export after resize. Retry the same appearance with a valid spec and verify both commit. For 3D inspect alpha during highlight, entrance and settle and inspect label sprites after a font reload. Verify surviving state listed in [the runtime contract](theming.md). Include deferred drag and cancellation, waiting and completed entrances, reduced motion, rapid theme changes, adapter recreation, destroyed mounts and stale async work. |
| Export and static | Compare live and detached SVG, `svg-with-fonts`, PNG, JPG, WebP, GIF and sequence outputs where supported. Exercise explicit export themes, embedded font priority and playback. Compare CSV content. Check actual colors, opacity, class-based styles, fallback fonts, transparent backgrounds, CSS-independent output and absence of unsafe markup. Verify headless imports and server/client handoff. Capture graph and Sankey in a browser. |
| Accessibility | Inspect keyboard order, focus, descriptions, data alternatives and non-color cues. Test real adjacent and composited colors on known surfaces. Require [4.5:1 for normal text and 3:1 for large text](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html) and [3:1 for required graphical distinctions](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html) where applicable. Include color-vision simulation and grayscale. Report author-controlled exceptions separately. |
| Cost | Compare v9 and candidate on the same machine with warm-up and repeated runs of mount, resize, font reload and bulk publisher change. Include the six-series temporal endpoint benchmark and a twelve-chart host class change. Check an OS-mode flip without resize. Record median and p95 time, computed-style work and retained observers after destroy. No work proportional to mark count for CSS reads, observer loops or leaked subscriptions. Require existing performance and bundle budgets. Investigate reproducible regressions before approval. |

Include the [architecture checks](architecture-debt.md) in their delivery slices. Test through public results. Demonstrate each new regression test fails against the unfixed behavior or a deliberate fault, restore the implementation and rerun. Keep the changed snapshots reviewable by family. Follow the [visual verification protocol](../../../.claude/rules/visual-verification.md) and [baseline rules](../../../.claude/rules/visual-regression.md) for compact and full-size stories. Record intended differences before refreshing baselines. Reject new unexplained clipping, missing encodings, unreadable default contrast, lost state or unsupported changes in output routes.

## Release checklist

Run from a built workspace with the repository’s specified dependencies and Playwright browsers. The [current CI workflow](../../../.github/workflows/ci.yml) runs three Chromium invariant projects and accessibility. The tracked visual baselines are Darwin-specific. Use a matching macOS runner for visual comparisons and attach the reports for the remaining WebKit, visual, animation and performance projects to the candidate review. A green default CI run does not cover those gates. Keep the project rules and CI configuration authoritative if command names change.

```sh
bun run build
bun run test
bun run lint
bun run typecheck
bun run check:boundaries
bun run check:library-bundle
bun run check:tree-shaking
bun run check:generated
bun run test:static
bun run test:scripts
bun run test:packed-browser
bun run test:visual
bun run test:invariants
bunx playwright test --project=a11y --project=motion --project=motion-webkit
bunx playwright test --project=chart-map-design --project=chart-map-design-webkit --project=annotation-invariants --project=annotation-invariants-webkit --project=gif
bun run test:perf
(cd site && make lint && make check && make test && make build)
```

Update the codebase map, architecture, CSS reference, schema and generated artifacts, examples, site, migration guide, package references and changelog. Check installed packages outside the workspace. Record the six matching versions and exercise a v9 consumer upgrade and rollback with saved documents.

Use the existing [release procedure](../../../.claude/rules/releasing.md) for an explicitly authorized candidate on `next`. Verify packaged output and publisher upgrades before authorizing stable promotion. A failed candidate stays off `latest`. Revert the isolated change on the integration branch or issue a fixed candidate. After release, pin consumers back to known-good v9 versions and original documents if needed, preserve existing assets, then publish a reviewed fix. Never overwrite an existing version.
