/**
 * The boundary guide maps one county population dataset at three geographic
 * levels, then shows a name join and a pre-projected file.
 */
import { countyPopulation } from "@datasets/county-population";
import { stateMedianHouseholdIncome } from "@datasets/state-median-household-income";
import type { DataRow, GeoMapSpec } from "@opendata-ai/openchart-core";
import projectedStates from "us-atlas/states-albers-10m.json";
import { defineDemo } from "../types";
import { guideCountiesTopology } from "./boundary-files";
import { SOUTHEAST, southeastStates } from "./geography";
import { sourceWithGeography } from "./sources";

type BoundarySettings = Omit<GeoMapSpec["geo"], "features">;

/** Build the map spec shared by the guide's three loading recipes. */
export function mapSpec(
  features: unknown,
  rows: DataRow[],
  settings: BoundarySettings = {},
): GeoMapSpec {
  return {
    type: "map",
    geo: { ...settings, features },
    data: rows,
    encoding: {
      key: { field: "place", type: "nominal" },
      color: { field: "value", type: "quantitative", title: "Value" },
    },
  };
}

const populationSource = sourceWithGeography(countyPopulation, "us");
const incomeSource = sourceWithGeography(stateMedianHouseholdIncome, "us");
const populationSubtitle = "Estimated resident population, July 2024";
const incomeSubtitle = "Median household income in current US dollars, 2024";

const northernNewEngland = [
  { place: "23", name: "Maine" },
  { place: "33", name: "New Hampshire" },
  { place: "50", name: "Vermont" },
];

const statePopulations = northernNewEngland
  .map((state) => ({
    ...state,
    value: countyPopulation.data.reduce(
      (sum, county) => sum + (county.state === state.name ? county.pop2024 : 0),
      0,
    ),
  }))
  .sort((a, b) => a.value - b.value);
const vermontCounties = countyPopulation.data
  .filter(({ state }) => state === "Vermont")
  .map(({ fips, county, pop2024 }) => ({ place: fips, name: county, value: pop2024 }))
  .sort((a, b) => b.value - a.value);
const usPopulation = countyPopulation.data.reduce((sum, row) => sum + row.pop2024, 0);
const usPopulationChange = countyPopulation.data.reduce(
  (sum, row) => sum + row.pop2024 - row.pop2020,
  0,
);

function populationMap(
  objectKey: string,
  rows: DataRow[],
  title: string,
  subtitle = populationSubtitle,
): GeoMapSpec {
  const spec = mapSpec(guideCountiesTopology, rows, { objectKey, projection: "albersUsa" });
  return {
    ...spec,
    encoding: {
      ...spec.encoding,
      color: { field: "value", type: "quantitative", title: "Residents", format: "~s" },
      tooltip: { field: "value", type: "quantitative", title: "Residents", format: ",d" },
    },
    chrome: { title, subtitle },
  };
}

/** The country outline selected from the counties atlas. */
export const nationBoundary = defineDemo({
  id: "maps/boundaries-nation",
  title: "US outline from the counties file",
  source: populationSource,
  height: 340,
  phoneHeight: 300,
  // The national outline would emit four large SVGs across themes and sizes.
  static: false,
  spec: {
    ...populationMap(
      "nation",
      [{ place: "US", value: usPopulation }],
      `The US added ${usPopulationChange.toLocaleString("en-US")} residents`,
      "Estimated resident population, July 2020 to July 2024",
    ),
    legend: { show: false },
  },
});

/** The northern New England state outlines selected from the same atlas. */
export const stateBoundaries = defineDemo({
  id: "maps/boundaries-states",
  title: "Northern New England state outlines from the counties file",
  source: populationSource,
  height: 350,
  spec: populationMap(
    "states",
    statePopulations,
    `${statePopulations[0]?.name} had the fewest residents shown`,
  ),
});

/** Vermont's county outlines selected from the same atlas. */
export const countyBoundaries = defineDemo({
  id: "maps/boundaries-counties",
  title: "Vermont county outlines from the counties file",
  source: populationSource,
  height: 400,
  spec: populationMap(
    "counties",
    vermontCounties,
    `${vermontCounties[0]?.name} had the most residents`,
  ),
});

const incomeRows = stateMedianHouseholdIncome.data.map(({ state_name, income_2024 }) => ({
  place: state_name,
  value: income_2024,
}));
const southeastIncome = incomeRows.filter(({ place }) => SOUTHEAST.includes(place));
const byHighestIncome = (a: { value: number }, b: { value: number }) => b.value - a.value;
const highestSoutheastIncome = [...southeastIncome].sort(byHighestIncome)[0];
const lowestIncome = incomeRows.reduce((a, b) => (a.value < b.value ? a : b));

function incomeMap(
  features: unknown,
  rows: DataRow[],
  projection: "albersUsa" | "identity",
  title: string,
): GeoMapSpec {
  const spec = mapSpec(features, rows, { objectKey: "states", idField: "name", projection });
  return {
    ...spec,
    encoding: {
      ...spec.encoding,
      color: { field: "value", type: "quantitative", title: "Median income ($)", format: "~s" },
      tooltip: { field: "value", type: "quantitative", title: "Median income", format: "$,d" },
    },
    chrome: { title, subtitle: incomeSubtitle },
  };
}

/** Southeast state income joined to the boundary names. */
export const namedBoundaries = defineDemo({
  id: "maps/boundaries-by-name",
  title: "State boundaries joined by name",
  source: incomeSource,
  height: 365,
  phoneHeight: 340,
  spec: incomeMap(
    southeastStates,
    southeastIncome,
    "albersUsa",
    `${highestSoutheastIncome?.place} had the highest income shown`,
  ),
});

/** State income drawn on the atlas that already has pixel coordinates. */
export const projectedBoundaries = defineDemo({
  id: "maps/boundaries-identity",
  title: "US states drawn from pixel coordinates",
  source: incomeSource,
  height: 390,
  phoneHeight: 320,
  static: false,
  spec: incomeMap(
    projectedStates,
    incomeRows,
    "identity",
    `Median income was lowest in ${lowestIncome.place}`,
  ),
});
