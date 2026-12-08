/**
 * Demos for the symbol map page (docs/maps/symbol-map). Points use the
 * coordinates of an event or join a data row to a region in the geography.
 */
import { countyPopulation } from "@datasets/county-population";
import { populationByCountry } from "@datasets/population";
import { stateEconomies } from "@datasets/state-economies";
import { statePopulationChange } from "@datasets/state-population-change";
import { usStateUnemployment } from "@datasets/us-state-unemployment";
import { usgsEarthquakes202601 } from "@datasets/usgs-earthquakes-2026-01";
import { sourceOf } from "../source";
import { defineDemo } from "../types";
import {
  SOUTHEAST,
  southeastStates,
  usCounties,
  usStatesBasemap,
  worldCountries,
} from "./geography";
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

const BASE_MAGNITUDE = 5.5;
const earthquakePoints = usgsEarthquakes202601.data.map((quake) => ({
  ...quake,
  amplitudeRatio: 10 ** (quake.mag - BASE_MAGNITUDE),
}));
const largestMagnitude = Math.max(...earthquakePoints.map(({ mag }) => mag));

/**
 * Places January 2026 earthquakes by their epicenter coordinates.
 *
 * @throws {TypeError} If the demo id or width is invalid.
 */
export const earthquakeSymbolMap = defineDemo({
  id: "maps/symbol-earthquakes",
  title: "Earthquakes worldwide in January 2026",
  source: sourceWithGeography(usgsEarthquakes202601, "world"),
  height: 395,
  phoneHeight: 435,
  static: false,
  spec: {
    type: "map",
    geo: { features: worldCountries, projection: "equalEarth", objectKey: "countries" },
    data: [],
    encoding: {},
    points: {
      data: earthquakePoints,
      longitude: { field: "lon", type: "quantitative" },
      latitude: { field: "lat", type: "quantitative" },
      key: { field: "id", type: "nominal" },
      size: {
        field: "amplitudeRatio",
        type: "quantitative",
        title: "Relative wave amplitude",
        format: ".1f",
        scale: { domain: [0, 10 ** (largestMagnitude - BASE_MAGNITUDE)], range: [0, 16] },
      },
      tooltip: [
        { field: "place", type: "nominal", title: "Location" },
        { field: "mag", type: "quantitative", title: "Magnitude", format: ".1f" },
        { field: "date", type: "nominal", title: "Date" },
      ],
    },
    chrome: {
      title: `The largest earthquake shown was magnitude ${largestMagnitude}`,
      subtitle: `Earthquakes of magnitude ${BASE_MAGNITUDE} and above, January 2026`,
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

const southeastTotals = new Map<string, number>();
for (const { state, pop2024 } of countyPopulation.data) {
  if (SOUTHEAST.includes(state)) {
    southeastTotals.set(state, (southeastTotals.get(state) ?? 0) + pop2024);
  }
}
const southeastPopulation = Array.from(southeastTotals, ([state, pop2024]) => ({ state, pop2024 }));
const largestSoutheastState = southeastPopulation.reduce((largest, row) =>
  row.pop2024 > largest.pop2024 ? row : largest,
);
const stateNameKey = { field: "state", type: "nominal", title: "State" } as const;
const residents = { field: "pop2024", type: "quantitative", title: "Residents" } as const;

/**
 * Draws squares sized by the sum of county population estimates in each Southeast state shown.
 *
 * @throws {TypeError} If the demo id or width is invalid.
 */
export const squareSymbolMap = defineDemo({
  id: "maps/symbol-square",
  title: "Population totals in the Southeast",
  source: sourceWithGeography(countyPopulation, "us"),
  width: 530,
  height: 390,
  static: false,
  spec: {
    type: "map",
    geo: { features: southeastStates, idField: "name", projection: "conicEqualArea" },
    data: [],
    encoding: {},
    points: {
      data: southeastPopulation,
      feature: stateNameKey,
      key: stateNameKey,
      shape: "square",
      size: {
        ...residents,
        format: ".2s",
        scale: { domain: [0, largestSoutheastState.pop2024], range: [0, 16] },
      },
      tooltip: [stateNameKey, { ...residents, format: ",d" }],
    },
    legend: { position: "bottom-right" },
    chrome: {
      title: `${largestSoutheastState.state} was the most populous state shown`,
      subtitle: "Total residents by state, July 2024",
    },
  },
});

const populationChangePoints = statePopulationChange.data.map((row) => ({
  ...row,
  direction: row.change < 0 ? "Decline" : "Growth",
}));
const statesWithDeclines = statePopulationChange.data.filter(({ change }) => change < 0);

/** A shape channel distinguishes states with population growth from states with a decline. */
export const categoricalSymbolMap = defineDemo({
  id: "maps/symbol-shape-channel",
  title: "Population growth and decline by state",
  source: sourceWithGeography(statePopulationChange, "us"),
  height: 410,
  static: false,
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

const countyShapes = usCounties.objects.counties;
if (countyShapes?.type !== "GeometryCollection") {
  throw new Error('The county spike map needs a "counties" geometry collection.');
}
const countyIds = new Set(countyShapes.geometries.map(({ id }) => id));
const countyPoints = countyPopulation.data
  .filter(({ fips }) => countyIds.has(fips))
  .map(({ fips, county, pop2024 }) => ({ fips, county, pop2024 }));
const largestCounty = countyPoints.reduce((largest, row) =>
  row.pop2024 > largest.pop2024 ? row : largest,
);
const countyKey = { field: "fips", type: "nominal" } as const;

/**
 * Sizes spikes by the population of every county with a matching atlas shape.
 *
 * @throws {TypeError} If the demo id or width is invalid.
 */
export const spikeSymbolMap = defineDemo({
  id: "maps/symbol-spikes",
  title: "Population totals by US county",
  source: sourceWithGeography(countyPopulation, "us"),
  caption:
    "The estimates use newer boundaries than the map for Connecticut and two Alaska census areas. Those areas have no spikes.",
  height: 505,
  phoneHeight: 435,
  static: false,
  entrance: false,
  spec: {
    type: "map",
    geo: { features: usCounties, objectKey: "counties", projection: "albersUsa", zoom: true },
    data: [],
    encoding: {},
    points: {
      data: countyPoints,
      feature: countyKey,
      key: countyKey,
      shape: "spike",
      size: { ...residents, format: ".2s", scale: { domain: [0, largestCounty.pop2024] } },
      tooltip: [
        { field: "county", type: "nominal", title: "County" },
        { ...residents, format: ",d" },
      ],
    },
    chrome: {
      title: `${largestCounty.county} had the most residents`,
      subtitle: "Total residents by county, July 2024",
    },
  },
});
