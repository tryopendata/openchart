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
Scaffold: 72f1ddca05e2988b48aca84d045685aa295b268d
Tag: map-gallery-phase-1

| Lane | Size | Owns files | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- |
| a | M | examples/src/data/county-presidential-margin-2024.ts, site/src/demos/maps/county-election.ts, site/src/demos/maps/county-election.test.ts | opus | merged | sprint/map-gallery-1a | make lint check test pass; totals within 1% of certified |
| b | M | examples/src/data/wdi-life-expectancy-world.ts, site/src/demos/maps/world-life-expectancy.ts, site/src/demos/maps/world-life-expectancy.test.ts | sonnet | merged | sprint/map-gallery-1b | make lint check test pass; no aggregate codes, all ids join |
| c | M | site/src/demos/maps/earthquake-tour.ts, site/src/demos/maps/earthquake-tour.test.ts, site/e2e/map-camera-tour.spec.ts, site/src/content/docs/behavior/scrollytelling.mdx, site/src/demos/behavior/scrollytelling.ts, site/src/lib/demo/controls.ts, site/src/lib/demo/controls.test.ts, site/src/scripts/demo-mount.ts, site/src/scripts/demo-mount.test.ts, site/src/scripts/demo-controls.ts, site/src/scripts/demo-controls.test.ts, site/src/demos/catalog.test.ts | opus | merged | sprint/map-gallery-1c | make lint check test pass; Playwright camera spec passes |
| d | M | examples/src/data/eia-power-plants.ts, site/src/demos/maps/power-plants.ts, site/src/demos/maps/power-plants.test.ts | sonnet | merged | sprint/map-gallery-1d | make lint check test pass; 1,000 to 2,000 points |

### Phase 2: custom boundary assets

Demo: `cd site && make build && make preview`, open the Austin districts and congressional districts entry pages.
Depends on: phase 1
Checkpoint: none (no timebox)
Scaffold: 974db5caa218ba44b8d10bdbf2cff242eb30ece2
Tag: map-gallery-phase-2

| Lane | Size | Owns files | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- |
| a | M | site/src/demos/maps/custom-boundaries/austin-council-districts.topo.json, site/src/demos/maps/custom-boundaries/austin-council-districts.ts, examples/src/data/austin-311-by-district.ts, site/src/demos/maps/austin-districts.ts, site/src/demos/maps/austin-districts.test.ts | sonnet | merged | sprint/map-gallery-2a | make lint check test pass; 10 districts join; asset <= 60 KB |
| b | M | site/src/demos/maps/custom-boundaries/congressional-districts-118.topo.json, site/src/demos/maps/custom-boundaries/congressional-districts-118.ts, examples/src/data/acs-congressional-district-income.ts, site/src/demos/maps/congressional-districts.ts, site/src/demos/maps/congressional-districts.test.ts | opus | merged | sprint/map-gallery-2b | make lint check test pass; 435 districts join; asset under budget |


## Log

- Plan DA (pre-execution): found that map demos can't take `controls.states` (controls.ts, catalog.test.ts, demo-mount.ts). Moved into lane 1c and posted a correction on #188. Also adopted: boundary JSON is Biome-ignored, lanes run the full `make test`, lanes measure sizes with a temporary build, plus the mapshaper option details.
- Scaffold 72f1ddca: geography keys `austin`/`cd118`, custom-boundaries README, Biome ignore. A throwaway asset passed lint, check and test. The OpenData REST API works with the key: views go in `"view"`, `row_limit` max 10000.
- #185 landed inline (f71480ed). countyPopulation and usgsEarthquakes202601 match OpenData exactly (3,144 counties with the same 2020 and 2024 totals; 33 events, max M6.5). The first build failed the 500 KB cap: tiles opted out of `/demo-data` files and inlined the 546 KB county topology into the wall (1.2 MB) and three neighbour entry pages (~900 KB). Fixed by letting tiles externalize (`figure.ts`), with a test that fails without it. The wall is now 140 KB. Running lanes were told to apply the line for their size builds.
- 1c merged (9659c8b3). Map state buttons, generic `storyStates`, the camera tour on the scrollytelling docs page. `rotate: [-140, 0]`, not #188's `[-160, 0]`: -160 split the ocean ridges across the map edge (focus box 48.6% wide). Regions come from matching text in each event's place name; an unmatched place throws.
- 1a merged. The snapshot recomputes to D 74,373,360 and R 76,190,055 (Louisiana excluded); Wisconsin matches OpenData exactly. Data quirks are in the module header: candidate-name matching, TOTAL rows for the two candidates only, Kansas City's 36000 counted in Jackson County 29095, 46113 recoded to 46102, and Connecticut drawn because its 8 old counties match the atlas. Gallery description reworded to drop an unverified claim that Harris's counties were more populous.
- 1b merged. 2,344 rows, 166 to 168 countries per frame. CEPII's Comtrade codes for France, Norway, India, the USA and Switzerland are mapped back to M49. Five-country averages for 1960 and 2023 match OpenData.
- 1d merged. Threshold 250 MW gives 1,307 plants, matching OpenData. Gas has 652, about half: the entry title says "about half".
- Wall: the Phase 1 entries add three wide tiles and one standard, so power plants takes `standard`. Rows placed with `arrangeWall`: [world life expectancy wide, power plants] before household-income-ramp, and [county election wide, camera tour] before state-birth-spikes.
- Tile files: `withoutAccessibilityAttributes` drops `role` and `aria-label` (tiles are `<img alt="">`), so national county tiles go from 684 KB to 549 KB. The rest is path data and fills.
- Phase 1 gate: lint, check, test (2,320), build (1,012) and e2e (1,082 passed). Two landing tests failed under load during a 21.6-minute run alongside another session's builds: the resize-frame arrow keys, and 390px with no horizontal scroll. Both pass on rerun on desktop and mobile. The sprint doesn't touch either.
- Phase 1 review (code-reviewer, opus, d7a9fc9c..map-gallery-phase-1): Clean.
- 2a merged. Mapshaper `-simplify 5% keep-shapes` gives a 34 KB asset; 10 districts match OpenData; 311 counts match #190 (290,730 plus 8,202 with no district). Mapshaper reported 15 intersections it could not repair, to check by eye.
- 2b merged. 436 districts (435 plus DC 1198); 128,877-byte asset. ACS rows dropped: Puerto Rico (7298) and the 09ZZ/17ZZ/33ZZ "not defined" rows (population 0, income -666666666). Lowest and highest incomes match OpenData. A linear color scale was used because the default bins gave 4 fills.
- Phase 2 wall row [congressional wide, Austin] placed before population-world-map. Gate: lint, check, test (2,343), build (1,018).
- Final review (opus, d7a9fc9c..phase-2): Clean.
- Live check: the congressional map's linear ramp left most districts in the palest band and its continuous-key labels overlapped. Switched to quantile classes; the test now asserts no class holds more than twice its share (fails on the linear ramp). Full gate: lint, check, test (2,343), build (1,018), e2e (1,084).
- Follow-ups closed before merge: engine region tooltips now use each tooltip channel's own `format` (election demo drops its text workaround); `foldTargets` records every path an object appears at, so `splitSharedValues` folds repeats (congressional demo drops its shallow copy); PresetScrub test disables ScrollTrigger after the file. County tiles left as is: integer path data, about 65 KB brotli on the wire. Root gate and site gate green; one e2e flake (`blog.spec.ts:160`, 1px on a table post, about 2 in 35 runs) predates the branch.

## Follow-ups

- National county tile files are still about 549 KB each (110 KB gzipped). A coarser tile-only geometry would cut them further; `coarsenTopology` exists.
- `site/src/lib/demo/fold-targets.ts:117` skips a value already seen by reference, so a topology used in both `geo.features` and a detail layer is folded only once and the second copy goes inline (129 KB). 2b works around it with `{ ...congressionalDistricts118 }`, which hashes to the same `/demo-data` file. A real fix also has to keep `jsonWithMarkers` writing one marker per occurrence.
- Engine: map feature tooltips ignore a tooltip channel's own `format` and use the color channel's (`packages/engine/src/geo/compile-geo-map.ts:1506`). 1a works around it with a preformatted `marginLabel` field. Library bug, file it as an issue.
- `site/src/components/landing/styles/PresetScrub.test.tsx`: flaky unhandled `requestAnimationFrame is not defined` (1 of 3 full `make test` runs on the scaffold; also seen with no sprint changes). Pre-existing, outside sprint scope.
