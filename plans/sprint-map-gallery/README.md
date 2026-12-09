# Sprint: map gallery variety (#185 to #191)

Skill: sprint. On resume, re-read `/Users/riley/.claude/plugins/cache/claude-essentials/ce/6.2.0/skills/sprint/SKILL.md` and this file first.
plan_graph: /Users/riley/.claude/plugins/cache/claude-essentials/ce/6.2.0/shared/scripts/plan_graph.py
Started: 1796777236. Timebox: none. Landing branch: sprint/map-gallery (from main at d7a9fc9c, v9.14.1).
Gate: `cd site && make lint && make check && make test && make build && make e2e`.
Filtered tests: `cd site && bunx vitest run <file>`. Typecheck: `cd site && make check`.
Worktree setup: `bun install --frozen-lockfile && bun run build`.
Demo: `cd site && make build && make preview`, then open http://localhost:4321/examples/#kind=maps and each new `/examples/<slug>/` page.

## Spec

Seven site-only gallery examples from GitHub issues #185 to #191 (tracking issue #193), so the maps filter shows county, world, city-district, congressional-district, lat/long point and camera-tour maps rather than mostly US-state choropleths. Each issue body (read it with `gh issue view <n>`) is the lane's spec, including its "How a map gallery example gets added" section; the lane briefs in the phase files add only what differs from or goes beyond the issue.

- In scope (MVP): #185 promoted inline, then #186 to #189 as four lanes.
- Error model: content and demo mistakes fail the site build with the existing typed errors (`InvalidDemoError`, `GalleryEntryError`, `WallLayoutError`); a map state-control mount on the wrong spec type throws `DemoMountError`.
- Assumptions: #192 (flow layer) is out of scope (separate sprint). Builders may download the Census `cb_2022_us_cd118_20m.zip`, Austin's `w3v2-cj58.geojson`, and run mapshaper via `npx`, all into a scratch folder outside the repo. Nothing merges to main or is pushed until the user asks.

## Contracts and layout

- Data: lanes pull snapshots from the OpenData REST API, `POST https://api.tryopendata.ai/v1/datasets/<provider>/<dataset>/query` with body `{"sql": "... FROM data ..."}` and header `Authorization: Bearer $OPENDATA_API_KEY`, using a throwaway script outside the worktree. The SQL goes in the dataset module's header comment.
- Orchestrator-owned files (lanes never commit edits to them): `site/src/lib/gallery.ts`, `site/tests/build.test.ts` (`TIER_1_LABELS`), `examples/src/data/index.ts`, `site/src/demos/maps/sources.ts`, `docs/codebase-map.md`. Lanes report a ready-to-paste gallery entry with every `GalleryEntry` field (`slug`, `demo`, `kind`, `title`, `description`, `docs`, `shape`, `keepKey`), a tier-1 line with its OpenData comment, and a barrel export line.
- Demo ids live under `maps/` (never `gallery/`).
- `sourceWithGeography(dataset, geography)` takes `keyof typeof GEOGRAPHY_SOURCE`: `us`, `world`, `austin`, `cd118` (scaffold).
- Custom boundary assets: `site/src/demos/maps/custom-boundaries/` holds `<name>.topo.json` (compact, Biome-ignored) plus a `<name>.ts` wrapper with the provenance header; see that folder's README (scaffold).

## Phase dictionary and cut line

| Phase | Band | Focus | Brief file |
| --- | --- | --- | --- |
| Phase 1 (MVP) | Committed | #185 inline, plus #186 to #189 on the current engine | [phase-1-mvp.md](phase-1-mvp.md) |
| Phase 2 | Committed | #190 and #191, custom boundary assets | [phase-2.md](phase-2.md) |

### Cut line: Deferred (ask before starting)

- **#192 flow line layer** - Out of scope by the user's decision; a separate sprint.

## Phases

### Phase 1: current-engine examples (MVP)

Demo: `cd site && make build && make preview`, open `/examples/#kind=maps`, the county election, world life expectancy, power plant entry pages, and `/docs/behavior/scrollytelling/` for the camera tour.
Checkpoint: none (no timebox)

| Lane | Size | Owns files | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- |
| a | M | examples/src/data/county-presidential-margin-2024.ts, site/src/demos/maps/county-election.ts, site/src/demos/maps/county-election.test.ts | opus | pending | | make lint check test pass; totals within 1% of certified |
| b | M | examples/src/data/wdi-life-expectancy-world.ts, site/src/demos/maps/world-life-expectancy.ts, site/src/demos/maps/world-life-expectancy.test.ts | sonnet | pending | | make lint check test pass; no aggregate codes, all ids join |
| c | M | site/src/demos/maps/earthquake-tour.ts, site/src/demos/maps/earthquake-tour.test.ts, site/e2e/map-camera-tour.spec.ts, site/src/content/docs/behavior/scrollytelling.mdx, site/src/demos/behavior/scrollytelling.ts, site/src/lib/demo/controls.ts, site/src/lib/demo/controls.test.ts, site/src/scripts/demo-mount.ts, site/src/scripts/demo-mount.test.ts, site/src/scripts/demo-controls.ts, site/src/scripts/demo-controls.test.ts, site/src/demos/catalog.test.ts | opus | pending | | make lint check test pass; Playwright camera spec passes |
| d | M | examples/src/data/eia-power-plants.ts, site/src/demos/maps/power-plants.ts, site/src/demos/maps/power-plants.test.ts | sonnet | pending | | make lint check test pass; 1,000 to 2,000 points |

### Phase 2: custom boundary assets

Demo: `cd site && make build && make preview`, open the Austin districts and congressional districts entry pages.
Depends on: phase 1
Checkpoint: none (no timebox)

| Lane | Size | Owns files | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- |
| a | M | | sonnet | pending | | |
| b | M | | opus | pending | | |

(Fill Phase 2 Owns files and write phase-2.md while Phase 1 runs.)

## Log

## Follow-ups
