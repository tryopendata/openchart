# Phase 2 Briefs

Both lanes follow "Rules for every lane" in [phase-1-mvp.md](phase-1-mvp.md) (data pulls, orchestrator-owned files, verification, the temporary size-measuring build, the final report items). Read that section first. Phase 2 lanes branch from the Phase 2 `Scaffold:` SHA in README.md, which includes every Phase 1 demo.

## Boundary pipeline (both lanes)

The user approved these downloads into a scratch folder outside the worktree (for example `$TMPDIR/<lane>`): the Census `cb_2022_us_cd118_20m.zip` and Austin's `w3v2-cj58.geojson`. Run mapshaper with `npx -y mapshaper@0.6`; never add it as a dependency.

- Produce the asset pair described in `site/src/demos/maps/custom-boundaries/README.md`: `<name>.topo.json` (compact, written by mapshaper, never reformatted by hand) and `<name>.ts` (wrapper with the provenance header and `as unknown as Topology` cast).
- Write the output with `-o format=topojson quantization=1e5 id-field=<id> <path>.topo.json`.
- Keep only the fields you use with `-filter-fields <id>,<name>`. Name the layers yourself with `-rename-layers`. The spec sets `geo.objectKey` to that name. Without it, the object is named after the input file and the engine picks the first object.
- Record the exact command in the wrapper's header, along with the minified `.topo.json` byte size.
- Cite with `sourceWithGeography(dataset, "austin" | "cd118")`, whose keys the scaffold already added to `site/src/demos/maps/sources.ts`. Don't edit that file.

## Lane 2/a: Austin council districts shaded by 311 requests (#190)

- **Goal:** Ship the Austin council district choropleth from #190.
- **Contract:** This brief replaces #190's boundary steps 1 to 3 (WKT parsing, `toMapTopology`, `quantize`, `coarsenTopology`) with the mapshaper pipeline above. Files:
  - `site/src/demos/maps/custom-boundaries/austin-council-districts.topo.json` and `.ts`.
  - The dataset `examples/src/data/austin-311-by-district.ts`, with rows `{ district, requests }`.
  - The demo `site/src/demos/maps/austin-districts.ts`, a `defineDemo` under `maps/`.
  - Pattern files: `maps/choropleth-geojson` in `site/src/demos/maps/choropleth.ts`, and `docs/geographic-labels.md` for the `text` channel.
- **Key behaviors and edge cases:**
  - Download `https://data.austintexas.gov/resource/w3v2-cj58.geojson`. Before converting, check that it has the same 10 districts as OpenData `austin/council-districts`: compare the count and the `district_number` values against a REST query.
  - Simplify toward an asset of 60 KB or less with `-simplify`, which keeps shared borders shared, while the districts still read as their real shapes at 375px.
  - Socrata properties are strings (`"district_number": "1"`), so use the same string type for the 311 rows' `district`.
  - The 311 counts come from `austin/service-requests-311`: requests created in 2025, grouped by `sr_location_council_district`. They must match #190's table. Rows with no district are left out of the data, and the subtitle says how many (8,202).
  - Set an explicit projection (`conicConformal` or `mercator`), never the default.
  - Sequential color on requests, and a `text` channel that labels each district number.
  - The title gives District 9's lead, computed from the rows.
  - If the GeoJSON endpoint fails, fall back to #190's WKT steps through the OpenData REST API.
- **Quick proof:** The test asserts:
  - the spec validates;
  - all 10 district ids join, with no no-data features and no unmatched rows;
  - the `.topo.json` file is 60 KB or less (read its size with `fs.statSync` relative to the test file);
  - the requests total 290,730 (the sum of #190's 10 district counts);
  - the title's numbers come from the rows.
- **Out of scope:** `/docs/maps/boundaries/` content, `sources.ts`, `docs/codebase-map.md`, the gallery entry (report it).
- **Done when:** `make lint check test` pass, sizes are measured, and `check-lane` is clean.

## Lane 2/b: Congressional district median income, 118th Congress (#191)

- **Goal:** Ship the congressional district choropleth from #191.
- **Contract:** Files:
  - `site/src/demos/maps/custom-boundaries/congressional-districts-118.topo.json` and `.ts`.
  - The dataset `examples/src/data/acs-congressional-district-income.ts`, with rows `{ geoid, name, state, income }`.
  - The demo `site/src/demos/maps/congressional-districts.ts`.
  - Pattern files: `site/src/demos/maps/county-map.ts` (the `detailLayers` state lines at line 60, zoom, `static: false`) and `site/src/demos/maps/geography.ts` (dropping STATEFP 72).
- **Key behaviors and edge cases:**
  - Download `https://www2.census.gov/geo/tiger/GENZ2022/shp/cb_2022_us_cd118_20m.zip`. If that path 404s, find the 2022 cartographic boundary page on census.gov and report the URL you used.
  - Filter out STATEFP 72 and any `ZZ`/unassigned district codes. Keep DC (11) if its geometry is present.
  - Simplify with `-simplify`, aiming for about 300 KB or less.
  - Build the state-border mesh in the same run: `-dissolve STATEFP + name=states`, then `-innerlines target=states + name=state_lines`, written with `-o target=districts,state_lines`. Without `+`, `-innerlines` replaces its target.
  - Wire the mesh as `geo.detailLayers: [{ id: "state-lines", features: <same topology>, objectKey: "state_lines", minZoom: 1 }]`.
  - Values come from `census/acs-political-geography`. Join on `GEOID = state_fips + district_number`, where at-large states use `00` and DC uses `98`. Check that DC's code matches the boundary file's GEOID for DC. If it doesn't, map it explicitly and say so in a comment.
  - Inspect the 440 rows and drop those that aren't districts drawn on the map: Puerto Rico, plus anything else, named in the dataset header comment.
  - Spec settings: `albersUsa`, `zoom: true`, `static: false`, sequential color on income, `keepKey`. The tooltip shows `district_name`.
  - The title states a finding computed from the rows, for example the highest and lowest districts.
- **Quick proof:** The test asserts:
  - the spec validates;
  - all 435 voting districts (plus DC if drawn) join, with no no-data features and no unmatched rows;
  - the six at-large states have exactly one district each;
  - the `.topo.json` file stays under its stated budget;
  - the title's numbers come from the rows.
- **Out of scope:** `sources.ts`, `docs/codebase-map.md`, docs pages, the gallery entry (report it). The report also says whether `/docs/maps/boundaries/` should show this demo; don't add it there.
- **Done when:** `make lint check test` pass, sizes are measured (the asset, `/examples/<slug>/`, and the tile), and `check-lane` is clean.
