/**
 * Demo for the custom boundaries page (docs/maps/boundaries): Austin's council
 * districts, drawn from a committed TopoJSON asset and shaded by 311 requests.
 */
import { austin311ByDistrict } from "@datasets/austin-311-by-district";
import { defineDemo } from "../types";
import {
  AUSTIN_DISTRICTS_OBJECT,
  austinCouncilDistricts,
} from "./custom-boundaries/austin-council-districts";
import { sourceWithGeography } from "./sources";

const rows = austin311ByDistrict.data;

/** The two districts with the most requests, in that order. */
function topTwoDistricts() {
  const [first, second] = [...rows].sort((a, b) => b.requests - a.requests);
  if (!first || !second) throw new Error("The 311 snapshot needs at least two districts.");
  return { first, second };
}

const { first, second } = topTwoDistricts();
const lead = (first.requests - second.requests).toLocaleString("en-US");
const unassigned = austin311ByDistrict.unassigned.toLocaleString("en-US");

/**
 * Shades Austin's 10 council districts by their 2025 311 requests and labels
 * each with its number.
 *
 * @throws {TypeError} If the demo id is invalid.
 */
export const austinDistrictMap = defineDemo({
  id: "maps/austin-districts",
  title: "Austin council districts shaded by 311 requests",
  source: sourceWithGeography(austin311ByDistrict, "austin"),
  height: 440,
  spec: {
    type: "map",
    geo: {
      features: austinCouncilDistricts,
      objectKey: AUSTIN_DISTRICTS_OBJECT,
      projection: "conicConformal",
    },
    data: [...rows],
    encoding: {
      key: { field: "district", type: "nominal" },
      color: {
        field: "requests",
        type: "quantitative",
        format: ",.0f",
        title: "311 requests, 2025",
      },
      text: { field: "district", type: "nominal" },
    },
    legend: { position: "right" },
    chrome: {
      title: `District ${first.district} had the most 311 requests, ${lead} more than District ${second.district}`,
      subtitle: `311 service requests created in 2025, by council district. ${unassigned} requests with no district are left out`,
    },
  },
});
