/**
 * Demos for the symbol map page (docs/maps/symbol-map). Each point joins
 * a data row to a region in the map's geography.
 */
import { populationByCountry } from "@datasets/population";
import { stateEconomies } from "@datasets/state-economies";
import { stateMedianHouseholdIncome } from "@datasets/state-median-household-income";
import { statePopulationChange } from "@datasets/state-population-change";
import { usStateUnemployment } from "@datasets/us-state-unemployment";
import { sourceOf } from "../source";
import { defineDemo } from "../types";
import { SOUTHEAST, southeastStates, usStatesBasemap, worldCountries } from "./geography";
import { sourceWithGeography } from "./sources";
import { FIPS_BY_STATE, rowsByFips } from "./state-fips";

/** The ten largest state economies with the FIPS codes used by us-atlas. */
const statePoints = stateEconomies.data.map((row) => ({
  ...row,
  id: FIPS_BY_STATE[row.label],
}));

/** Where world-atlas names a country differently from the dataset. */
const ATLAS_NAMES: Record<string, string> = { "United States": "United States of America" };

/** The ten most populous countries with names that match world-atlas. */
const countryPoints = populationByCountry.data.map((row) => ({
  ...row,
  region: ATLAS_NAMES[row.country] ?? row.country,
}));

const featureId = { field: "id", type: "nominal" } as const;
const stateKey = { field: "label", type: "nominal" } as const;
const gdpSize = { field: "gdp", type: "quantitative", title: "GDP ($ trillions)" } as const;
const stateTooltip = [
  { field: "state", type: "nominal", title: "State" },
  { field: "gdp", type: "quantitative", title: "GDP ($ trillions)" },
  { field: "pop", type: "quantitative", title: "Population (millions)" },
] as const;

/** GDP circles joined to states by FIPS code. */
export const basicSymbolMap = defineDemo({
  id: "maps/symbol-basic",
  title: "GDP of the ten largest state economies",
  source: sourceWithGeography(stateEconomies, "us"),
  height: 440,
  spec: {
    type: "map",
    geo: { features: usStatesBasemap, projection: "albersUsa" },
    data: [],
    encoding: { key: { field: "id", type: "nominal" } },
    points: {
      data: statePoints,
      feature: featureId,
      size: gdpSize,
      key: stateKey,
      tooltip: [...stateTooltip],
    },
    chrome: {
      title: "California's economy is half again the size of Texas's",
      subtitle: "GDP of the ten largest state economies, 2023 ($ trillions)",
    },
  },
});

/** GDP circles with population encoded in their fill. */
export const coloredSymbolMap = defineDemo({
  id: "maps/symbol-color",
  title: "State GDP sized, population colored",
  source: sourceWithGeography(stateEconomies, "us"),
  height: 520,
  spec: {
    type: "map",
    geo: { features: usStatesBasemap, projection: "albersUsa" },
    data: [],
    encoding: { key: { field: "id", type: "nominal" } },
    points: {
      data: statePoints,
      feature: featureId,
      size: gdpSize,
      color: { field: "pop", type: "quantitative", title: "Population (millions)" },
      key: stateKey,
      tooltip: [...stateTooltip],
    },
    legend: { position: "bottom-right" },
    chrome: {
      title: "Florida has more people than New York and a smaller economy",
      subtitle: "Ten largest state economies, 2023: size is GDP, color is population",
    },
  },
});

/** Population circles joined to country names in world-atlas. */
export const worldSymbolMap = defineDemo({
  id: "maps/symbol-world",
  title: "The ten most populous countries",
  source: sourceWithGeography(populationByCountry, "world"),
  height: 420,
  static: false,
  spec: {
    type: "map",
    geo: { features: worldCountries, idField: "name", projection: "equalEarth" },
    data: [],
    encoding: { key: { field: "id", type: "nominal" } },
    points: {
      data: countryPoints,
      feature: { field: "region", type: "nominal" },
      size: { field: "population", type: "quantitative", title: "Population" },
      key: { field: "country", type: "nominal" },
      tooltip: [
        { field: "country", type: "nominal", title: "Country" },
        { field: "population", type: "quantitative", title: "Population", format: ",.0f" },
      ],
    },
    chrome: {
      title: "India and China each hold more than 1.4 billion people",
      subtitle: "Population of the ten most populous countries, 2025",
    },
  },
});

/** GDP circles on a choropleth of state unemployment rates. */
export const symbolsOverChoropleth = defineDemo({
  id: "maps/symbol-over-choropleth",
  title: "State GDP over the unemployment rate",
  source: {
    label: `${sourceOf(usStateUnemployment).label}; ${sourceWithGeography(stateEconomies, "us").label}`,
  },
  height: 460,
  phoneHeight: 540,
  // Drawing this map in the browser keeps the page within its HTML budget.
  static: false,
  spec: {
    type: "map",
    geo: { features: usStatesBasemap, projection: "albersUsa" },
    data: rowsByFips(usStateUnemployment.data, "rate"),
    encoding: {
      key: { field: "id", type: "nominal" },
      color: {
        field: "rate",
        type: "quantitative",
        format: ".1f",
        title: "Unemployment rate (%)",
      },
    },
    points: {
      data: statePoints,
      feature: featureId,
      size: gdpSize,
      key: stateKey,
      tooltip: [...stateTooltip],
    },
    chrome: {
      title: "Eight of the ten largest state economies have unemployment above 4%",
      subtitle: "Unemployment rate (%) by state, with GDP of the ten largest state economies",
    },
  },
});

const incomeRows = stateMedianHouseholdIncome.data;
const southeastIncome = incomeRows.filter(({ state_name }) => SOUTHEAST.includes(state_name));
const highestSoutheastIncome = southeastIncome.toSorted((a, b) => b.income_2024 - a.income_2024)[0];
if (!highestSoutheastIncome) throw new Error("The income dataset contains no Southeast states.");
const stateName = { field: "state_name", type: "nominal", title: "State" } as const;
const income = {
  field: "income_2024",
  type: "quantitative",
  title: "Median household income",
  format: "$,.0f",
} as const;
const incomeSize = { ...income, title: "Income ($)", format: ",.0f" } as const;
const incomeSubtitle = "Median household income in 2024 (US dollars)";

/** Fixed squares sized by median household income in the Southeast. */
export const squareSymbolMap = defineDemo({
  id: "maps/symbol-square",
  title: "Median household income in the Southeast",
  source: sourceWithGeography(stateMedianHouseholdIncome, "us"),
  width: 530,
  height: 390,
  spec: {
    type: "map",
    geo: { features: southeastStates, idField: "name", projection: "conicEqualArea" },
    data: [],
    encoding: {},
    points: {
      data: southeastIncome,
      feature: stateName,
      key: stateName,
      shape: "square",
      size: {
        ...incomeSize,
        scale: { domain: [0, highestSoutheastIncome.income_2024], range: [0, 16] },
      },
      tooltip: [stateName, income],
    },
    legend: { position: "bottom-right" },
    chrome: {
      title: `${highestSoutheastIncome.state_name} led these ${southeastIncome.length} states in median household income`,
      subtitle: incomeSubtitle,
    },
  },
});

const populationChangePoints = statePopulationChange.data.map((row) => ({
  ...row,
  direction: row.change < 0 ? "Decline" : "Growth",
}));
const statesWithDeclines = statePopulationChange.data.filter(({ change }) => change < 0);
const stateNameKey = { field: "state", type: "nominal", title: "State" } as const;

/** A shape channel distinguishes states with population growth from states with a decline. */
export const categoricalSymbolMap = defineDemo({
  id: "maps/symbol-shape-channel",
  title: "Population growth and decline by state",
  source: sourceWithGeography(statePopulationChange, "us"),
  height: 410,
  spec: {
    type: "map",
    geo: { features: usStatesBasemap, idField: "name", projection: "albersUsa" },
    data: [],
    encoding: {},
    points: {
      data: populationChangePoints,
      feature: stateNameKey,
      key: stateNameKey,
      shape: {
        field: "direction",
        type: "nominal",
        title: "Population change",
        scale: { domain: ["Growth", "Decline"], range: ["circle", "diamond"] },
      },
      tooltip: [
        stateNameKey,
        { field: "change", type: "quantitative", title: "Population change (%)" },
      ],
    },
    chrome: {
      title: `Population fell in ${statesWithDeclines.length} of the ${populationChangePoints.length} states shown`,
      subtitle: "State population change from April 2020 to July 2024 (%)",
    },
  },
});

const highestIncome = Math.max(...incomeRows.map(({ income_2024 }) => income_2024));
const incomeThreshold = 100_000;
const aboveThreshold = incomeRows.filter(
  ({ state_name, income_2024 }) =>
    state_name !== "District of Columbia" && income_2024 > incomeThreshold,
);

/** Spike heights show median household income for the 50 states and DC. */
export const spikeSymbolMap = defineDemo({
  id: "maps/symbol-spikes",
  title: "Median household income by state",
  source: sourceWithGeography(stateMedianHouseholdIncome, "us"),
  height: 500,
  spec: {
    type: "map",
    geo: { features: usStatesBasemap, idField: "name", projection: "albersUsa" },
    data: [],
    encoding: {},
    points: {
      data: [...incomeRows],
      feature: stateName,
      key: stateName,
      shape: "spike",
      size: { ...incomeSize, scale: { domain: [0, highestIncome], range: [0, 60] } },
      tooltip: [stateName, income],
    },
    chrome: {
      title: `Median household income topped $${incomeThreshold.toLocaleString("en-US")} in ${aboveThreshold.length} states and DC`,
      subtitle: incomeSubtitle,
    },
  },
});
