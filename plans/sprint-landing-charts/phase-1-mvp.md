# Phase 1 (MVP) Briefs

## Lane 1/a: Hero charts

- **Goal** Fix the three electricity chart reports on the landing page.
- **Contract** Read site/src/landing/hero.ts and site/src/components/landing/hero/hero-specs.test.ts. Preserve buildHeroSpec, the data, headlines, useful callouts and focus controls. Use the existing chart grammar.
- **Key behaviors and edge cases** Keep callout text clear of data and endpoint marks, leaders and labels for all fuels, especially Solar and Hydro at 5.8%. Use the y-axis gutter on small multiples so plotted lines start beyond the labels. Set explicit area order so all six bands keep their All positions through every focus. Avoid plot jumps from legends and endpoint widths where possible. Preserve muted styling and accurate identification.
- **Quick proof** Reproduce first, then test real compiled geometry across spotlights at 904x480 and widths 330, 360, 680 at height 540 (also check auto-height facets) with axisTick 12 and 14. Verify output including normalized boundaries by series, not paint order.
- **Out of scope** Library defaults, unrelated forms, new dependencies.
- **Done when** In site, bunx vitest run src/components/landing/hero and make check pass. Confirm check-lane.

## Lane 1/b: Vocabulary wall

- **Goal** Frame the Network at a useful scale and visually distinguish Scatter from Trend line.
- **Contract** Read site/src/landing/vocabulary.ts and site/src/scripts/demo-mount.ts. Keep links, filtering and full-size docs intact. Use existing demos and graph options.
- **Key behaviors and edge cases** The Network currently fills only a third of the tile width. Enlarge it substantially while keeping all nodes within the tile on mobile and desktop. Verify the canvas at rest and after desktop-to-phone resize. Show only points on Scatter and a clear fitted line on Trend line in both static and live tiles.
- **Quick proof** Reproduce first. Test actual tile marks and network framing through public interfaces, with a browser test if needed. Use PORT_E2E=4378 for isolated Playwright.
- **Out of scope** Changes to defaults, full-size graph behavior or unrelated demos.
- **Done when** In site, bunx vitest run src/components/landing/vocabulary src/components/shared/tiles src/scripts/demo-mount.test.ts and make check pass. Confirm check-lane.

## Lane 1/c: Examples gallery sizing

- **Goal** Give the two wide US choropleths and the Japan population pyramid enough vertical space in /examples/.
- **Contract** Read site/src/components/gallery/tile-size.ts and tile-options.ts. Keep static and live stage sizes consistent, and preserve grid packing and links.
- **Key behaviors and edge cases** Congressional district income and 2024 county presidential margin currently use about a third of the available width. Fit US outlines and legends without clipping, distortion or large side gaps. Give all 21 age labels room throughout Japan playback. Check narrow, filtered and full layouts, with no layout shift or broken adjacent rows.
- **Quick proof** Reproduce first and test the rendered map bounds and age text separation in site/e2e/gallery-layout.spec.ts. Check mobile and desktop, using PORT_E2E=4379 for Playwright. Avoid fixed sleeps.
- **Out of scope** The separate GDP label fix, landing and library changes.
- **Done when** In site, bunx vitest run src/components/gallery and make check pass, plus the new browser test on a fresh build.

## Integration: GDP per person

Keep every column identifiable from the United States to India on the examples wall. Test real rendered category labels in rank order across phone and desktop sizes, without losing the compact numeric scale. Keep the same data and linked demo.

## Integration: Docs home

Remove the introductory sentence under Guides on /docs/. Use Getting started as the heading without repeating it, and keep the existing links and navigation targets. Check the generated page.

## Lane 1/d: Static documentation examples

- **Goal** Identify complete, runnable chart specs in plain docs code blocks for a playground link.
- **Contract** Export exampleSpec(language: string, body: string): VizSpec | undefined from site/src/lib/demo/example-spec.ts. Use collectSpecProblems or findSpecProblems from validate.ts and the existing TypeScript parser to read literal values without executing code.
- **Key behaviors and edge cases** Support plain JSON specs and a single self-contained literal const spec in JS, TS, JSX, TSX and Vue/Svelte script blocks such as docs/getting-started.md. Skip malformed, ambiguous, dynamic and partial specs. Never run code or access external data.
- **Quick proof** Check representative real examples and unsafe inputs. Ensure the returned spec matches the displayed one.
- **Out of scope** Rendering links, wiring Markdown, dependencies and the playground itself.
- **Done when** Focused Vitest and site typecheck pass.

## Integration: Playground links

Use a shared server-rendered Link component for demo toolbars and valid standalone docs examples. Open each in a new tab with opener protection. Verify the original docs page stays put and the matching chart loads with no copy or layout regressions.
