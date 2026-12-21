# Phase 1 (MVP) Briefs

## Lane 1/a: Hero charts

- **Goal** Fix the three electricity chart reports on the landing page.
- **Contract** Read site/src/landing/hero.ts and site/src/components/landing/hero/hero-specs.test.ts. Preserve buildHeroSpec, the data, headlines, useful callouts and focus controls. Use the existing chart grammar.
- **Key behaviors and edge cases** Keep callout text clear of data and endpoint marks, leaders and labels for all fuels, especially Solar and Hydro at 5.8%. Use the y-axis gutter on small multiples so plotted lines start beyond the labels. Set explicit area order so all six bands keep their All positions through every focus. Avoid plot jumps from legends and endpoint widths where possible. Preserve muted styling and accurate identification.
- **Quick proof** Reproduce first, then test real compiled geometry across spotlights at 904x480 and widths 330, 360, 680 with axisTick 12 and 14. Verify output including normalized boundaries by series, not paint order.
- **Out of scope** Library defaults, unrelated forms, new dependencies.
- **Done when** In site, bunx vitest run src/components/landing/hero and make check pass. Confirm check-lane.

## Lane 1/b: Vocabulary wall

- **Goal** Frame the Network at a useful scale and visually distinguish Scatter from Trend line.
- **Contract** Read site/src/landing/vocabulary.ts and site/src/scripts/demo-mount.ts. Keep links, filtering and full-size docs intact. Use existing demos and graph options.
- **Key behaviors and edge cases** The Network currently fills only a third of the tile width. Enlarge it substantially while keeping all nodes within the tile on mobile and desktop. Verify the canvas at rest. Show only points on Scatter and a clear fitted line on Trend line in both static and live tiles.
- **Quick proof** Reproduce first. Test actual tile marks and network framing through public interfaces, with a browser test if needed. Use PORT_E2E=4378 for isolated Playwright.
- **Out of scope** Changes to defaults, full-size graph behavior or unrelated demos.
- **Done when** In site, bunx vitest run src/components/landing/vocabulary src/components/shared/tiles src/scripts/demo-mount.test.ts and make check pass. Confirm check-lane.
