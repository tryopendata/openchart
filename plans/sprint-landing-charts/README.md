# Sprint: Landing charts

Skill: sprint. On resume, re-read `/Users/riley/.codex/plugins/cache/claude-essentials/ce/6.3.2/skills/sprint/SKILL.md` and this file first.
plan_graph: /Users/riley/.codex/plugins/cache/claude-essentials/ce/6.3.2/shared/scripts/plan_graph.py
Started: 1797847750. Timebox: none. Landing branch: sprint/landing-charts.
Gate: `bun run build && bun run test && bun run lint && bun run typecheck`, repository CI checks, site lint, check, test, build and browser checks.
Filtered tests: `cd site && bunx vitest run src/components/landing/hero src/components/landing/vocabulary`. Typecheck: `cd site && make check`.
Worktree setup: `bun install --frozen-lockfile && bun run build`.
Demo: `cd site && make dev`, then open http://localhost:4321/ and cycle Focus under each chart. Filter the vocabulary wall to Flow and Correlation.

## Spec

Fix the reported landing and examples chart defects on desktop and mobile. Keep the electricity data, focus controls, inspectable specs and docs links accurate. Use existing chart options and preserve the library defaults. Keep the existing validation and mount failure handling.

## Contracts and layout

The hero uses buildHeroSpec in site/src/landing/hero.ts. The wall chooses demos in site/src/landing/vocabulary.ts and uses the shared tile and demo mount code. No shared API changes. Use Astra for implementation and Gemini Neon for the final ce:code-reviewer pass. Merge to main locally and push when ready.

## Phase dictionary and cut line

| Phase | Band | Focus | Brief file |
| --- | --- | --- | --- |
| Phase 1 (MVP) | Committed | Hero, vocabulary wall, examples, docs home and playground links | [phase-1-mvp.md](phase-1-mvp.md) |

### Cut line: Deferred

No second feature phase. Library-wide default changes, a redesign and deployment are outside this sprint.

## Phases

### Phase 1: Landing chart fixes (MVP)
Scaffold: 799ea9de31f97898996c9870c5005c847f5eca67
Tag: landing-charts-phase-1

Demo: `cd site && make dev` and check the forms and tiles listed above.

| Lane | Size | Owns files | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- |
| a | M | site/src/landing/hero.ts, site/src/components/landing/hero/hero-specs.test.ts, site/src/components/landing/hero/hero-layout.test.ts, site/e2e/landing-desk.spec.ts | astra | merged | t3/fix-landing-electricity-charts | Callouts clear endpoints, facet plots clear ticks, bands keep their positions |
| b | M | site/src/landing/vocabulary.ts, site/src/components/landing/vocabulary/vocabulary-tiles.test.ts, site/src/scripts/demo-mount.ts, site/src/scripts/demo-mount.test.ts, site/src/components/shared/tiles/tile-spec.ts, site/src/components/shared/tiles/tile-spec.test.ts, site/e2e/landing-vocabulary.spec.ts, site/src/styles/tiles.css, site/src/styles/landing-wall.css | astra | merged | t3/scale-network-distinguish-trends | Network fills its cell safely and only Trend line has a fit |
| c | M | site/src/components/gallery/tile-size.ts, site/src/components/gallery/tile-options.ts, site/src/components/gallery/GalleryTile.astro, site/src/components/gallery/tile-size.test.ts, site/src/lib/gallery.ts, site/src/styles/gallery.css, site/e2e/gallery-layout.spec.ts, site/docs/DEVELOPMENT.md | astra | merged | t3/tall-choropleth-pyramid-tiles | Map details fill the available space and all pyramid ages fit |
| d | M | site/src/lib/demo/example-spec.ts, site/src/lib/demo/example-spec.test.ts | astra | merged | t3/extract-example-specs | Static examples yield their exact spec, while incomplete or dynamic examples are skipped |

The integration pass also restores all twelve GDP country labels in the gallery preview, including the static tiles. Use explicit country ticks to preserve the other previews. On the docs home page, remove the Guides sentence and promote Getting started while preserving navigation. Use a shared Link component to open runnable docs code examples and demo toolbars in a new playground tab. Keep the existing figure URLs. Plain examples use compressed spec fragments.

## Log

- Merged hero b914e652, vocabulary c4975c41 and gallery 7e24098d. Verified focused tests and site checks.
- Added the examples, docs home and playground requests as they came in. Lane d started from 7e24098d and merged in a0e6f83e.
- Checked all 38 standalone links in Chromium and tightened the docs toolbar at 320px to fit the Copied state.
- Base 74fb11aa. Use the existing stack order from All and the built-in y-axis gutter.
- Review corrected the wall stylesheet path and added checks for 540px phone charts, auto-height facets and resizing a settled graph.

### Gemini Neon review

- Restricted the playground link to its label and put it in one toolbar with the optional title and Copy. The desktop hit area measured 669px for a 127px label before the fix.
- Added tests for the blog exclusion and for opening the titled Motion example through the MDX build.
- Applied minimum gallery heights independently of row shape and checked both static sizes.
- Anchored the Network host, set its scale on mount, and preserved its last visible scale while filtered out. Added a theme and teardown test.
- Normalized the language of Vue and Svelte scripts before looking up the parser.

The scoped recheck confirmed all five fixes. It caught a narrow-screen wrap when copying fails and a title style that reached the live status. Grouped the two controls so they wrap together and isolated the status from the title styles. Checked the failure state at 320, 390 and 400px.

## Follow-ups

None.
