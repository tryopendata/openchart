/**
 * Austin's 10 city council districts as TopoJSON, for `geo.features`.
 *
 * Source: City of Austin open data, "Council Districts"
 * (https://data.austintexas.gov/resource/w3v2-cj58), the same layer OpenData
 * serves as austin/council-districts. Downloaded 2026-12-08 as
 * `w3v2-cj58.geojson` (10 features, district_number 1 to 10, matching the
 * OpenData rows).
 *
 * Built with mapshaper 0.6 (run from the folder holding the download; mapshaper
 * is not a dependency):
 *
 *   npx -y mapshaper@0.6 w3v2-cj58.geojson -simplify 5% keep-shapes \
 *     -filter-fields district_number,district_name -rename-layers districts \
 *     -o format=topojson quantization=1e5 id-field=district_number \
 *     austin-council-districts.topo.json
 *
 * Object: `districts`. Feature `id`: the district number as a string ("1" to
 * "10"), also kept as the `district_number` property. Minified size of the
 * `.topo.json`: 34,169 bytes.
 */
import type { Topology } from "topojson-specification";
import districts from "./austin-council-districts.topo.json";

// TypeScript widens JSON modules to plain strings and arrays, so the file is cast
// to the TopoJSON shape it has, as ../geography.ts does with the atlases.
export const austinCouncilDistricts = districts as unknown as Topology;

/** The name of the TopoJSON object that holds the districts. */
export const AUSTIN_DISTRICTS_OBJECT = "districts";
