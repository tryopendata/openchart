/**
 * Congressional districts of the 118th Congress, with the state borders
 * between them, for maps that join on district GEOID.
 *
 * Source: US Census Bureau cartographic boundary file `cb_2022_us_cd118_20m`
 * (2022 vintage, 1:20,000,000), downloaded 2026-12-08 from
 * https://www2.census.gov/geo/tiger/GENZ2022/shp/cb_2022_us_cd118_20m.zip
 *
 * Converted with mapshaper (not a dependency):
 *   npx -y mapshaper@0.6 cb_2022_us_cd118_20m.shp \
 *     -filter 'STATEFP != "72"' \
 *     -filter-fields GEOID,STATEFP \
 *     -rename-layers districts \
 *     -simplify 30% keep-shapes \
 *     -dissolve STATEFP + name=states \
 *     -innerlines target=states + name=state_lines \
 *     -filter-fields target=districts GEOID \
 *     -o target=districts,state_lines format=topojson quantization=1e5 id-field=GEOID \
 *     congressional-districts-118.topo.json
 *
 * Objects: `districts` (436 polygons: the 435 voting districts and DC's
 * delegate district 1198; Puerto Rico's 7298 is filtered out) with `id` set to
 * GEOID, state FIPS plus district number ("0601", at-large "0200"); and
 * `state_lines`, the borders between states without coastlines. Every
 * geometry's properties are empty. Minified size: 128,877 bytes.
 */
import type { Topology } from "topojson-specification";
import districtsTopology from "./congressional-districts-118.topo.json";

/** The size budget the committed `.topo.json` stays under, in bytes. */
export const CONGRESSIONAL_DISTRICTS_BUDGET_BYTES = 150_000;

/** 118th Congress districts (object "districts") and state borders (object "state_lines"). */
export const congressionalDistricts118 = districtsTopology as unknown as Topology;
