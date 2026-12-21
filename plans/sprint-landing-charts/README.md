# Sprint: Landing charts

Skill: sprint. On resume, re-read `/Users/riley/.codex/plugins/cache/claude-essentials/ce/6.3.2/skills/sprint/SKILL.md` and this file first.
plan_graph: /Users/riley/.codex/plugins/cache/claude-essentials/ce/6.3.2/shared/scripts/plan_graph.py
Started: 1797847750. Timebox: none. Landing branch: sprint/landing-charts.
Gate: `bun run build && bun run test && bun run lint && bun run typecheck`, repository CI checks, site lint, check, test, build and browser checks.
Filtered tests: `cd site && bunx vitest run src/components/landing/hero src/components/landing/vocabulary`. Typecheck: `cd site && make check`.
Worktree setup: `bun install --frozen-lockfile && bun run build`.
Demo: `cd site && make dev`, then open http://localhost:4321/ and cycle Focus under each chart. Filter the vocabulary wall to Flow and Correlation.

## Spec

Fix the five reported landing chart defects on desktop and mobile. Keep the electricity data, focus controls, inspectable specs and docs links accurate. Use existing chart options and preserve the library defaults. Keep the existing validation and mount failure handling.

## Contracts and layout

The hero uses buildHeroSpec in site/src/landing/hero.ts. The wall chooses demos in site/src/landing/vocabulary.ts and uses the shared tile and demo mount code. No shared API changes. Use Astra for implementation and review.

## Phase dictionary and cut line

| Phase | Band | Focus | Brief file |
| --- | --- | --- | --- |
| Phase 1 (MVP) | Committed | Hero and vocabulary wall fixes | [phase-1-mvp.md](phase-1-mvp.md) |

### Cut line: Deferred

No second feature phase. Library-wide default changes, a redesign and deployment are outside this sprint.

## Phases

### Phase 1: Landing chart fixes (MVP)

Demo: `cd site && make dev` and check the forms and tiles listed above.

| Lane | Size | Owns files | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- |
| a | M | site/src/landing/hero.ts, site/src/components/landing/hero/hero-specs.test.ts, site/src/components/landing/hero/hero-layout.test.ts, site/e2e/landing-desk.spec.ts | astra | pending | | Callouts clear endpoints, facet plots clear ticks, bands keep their positions |
| b | M | site/src/landing/vocabulary.ts, site/src/components/landing/vocabulary/vocabulary-tiles.test.ts, site/src/scripts/demo-mount.ts, site/src/scripts/demo-mount.test.ts, site/src/components/shared/tiles/tile-spec.ts, site/src/components/shared/tiles/tile-spec.test.ts, site/e2e/landing-vocabulary.spec.ts, site/src/styles/tiles.css, site/src/styles/landing-vocabulary.css | astra | pending | | Network fills its cell safely and only Trend line has a fit |

## Log

- Base 74fb11aa. Use the existing stack order from All and the built-in y-axis gutter.

## Follow-ups

None.
