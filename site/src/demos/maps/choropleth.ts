/**
 * Demos for the choropleth page (docs/maps/choropleth). The boundaries come
 * from geography.ts and each map draws a published dataset from examples/src/data.
 */
import { stateMedianHouseholdIncome } from "@datasets/state-median-household-income";
import { statePopulationChange } from "@datasets/state-population-change";
import { usStateUnemployment } from "@datasets/us-state-unemployment";
import { worldGdp } from "@datasets/world-gdp";
import type { EncodingChannel, GeoMapSpec } from "@opendata-ai/openchart-core";
import { defineDemo } from "../types";
import {
  ASIA_COUNTRIES,
  asiaCountries,
  eastAsiaGeoJson,
  SOUTHEAST,
  southeastStates,
  usStates,
  worldCountries,
  worldCountriesGeoJson,
} from "./geography";
import { sourceWithGeography } from "./sources";
import { rowsByFips } from "./state-fips";

/** Unemployment rates in the US on the default class scale. */
export const basicChoropleth = defineDemo({
  id: "maps/choropleth-basic",
  title: "Unemployment rate by state",
  source: sourceWithGeography(usStateUnemployment, "us"),
  height: 460,
  spec: {
    type: "map",
    geo: { features: usStates, projection: "albersUsa" },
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
    chrome: {
      title: "Unemployment is highest in DC and lowest in South Dakota",
      subtitle: "Unemployment rate by state (%)",
    },
  },
});

/** GDP per capita on an Equal Earth projection with a classed key. */
export const worldChoropleth = defineDemo({
  id: "maps/choropleth-world",
  title: "GDP per capita for 30 countries",
  caption:
    "GDP per capita for 30 countries; the rest show the no-data fill. Antarctica is left out",
  // The dataset's own header calls its values approximate, so the caption says so.
  source: sourceWithGeography({ source: `${worldGdp.source}, approximate values` }, "world"),
  height: 440,
  // The world's coastlines make the heaviest static SVG on the page; it draws in the browser instead.
  static: false,
  spec: {
    type: "map",
    geo: { features: worldCountries, projection: "equalEarth" },
    data: [...worldGdp.data],
    encoding: {
      key: { field: "id", type: "nominal" },
      color: { field: "gdp", type: "quantitative", format: "$,.0f", title: "GDP per capita" },
    },
    legend: { position: "right" },
    chrome: {
      title: "Switzerland tops these 30 countries at $99,994",
      subtitle: "GDP per capita, current US dollars, 2023",
    },
  },
});

/** The dataset's rows for the Southeast states the regional map draws. */
const southeastChange = statePopulationChange.data.filter((row) => SOUTHEAST.includes(row.state));

/** Population change in the Southeast, joined by state name. */
export const divergingChoropleth = defineDemo({
  id: "maps/choropleth-diverging",
  title: "Population change in the Southeast, joined by name",
  caption:
    "Population change in ten Southeast states, joined by state name. The dataset covers 5 of them",
  source: sourceWithGeography(statePopulationChange, "us"),
  height: 440,
  spec: {
    type: "map",
    geo: { features: southeastStates, projection: "albersUsa", idField: "name" },
    data: southeastChange,
    encoding: {
      key: { field: "state", type: "nominal" },
      color: {
        field: "change",
        type: "quantitative",
        format: "+.1f",
        title: "Population change (%)",
        scale: { scheme: "redBlue" },
      },
    },
    legend: { position: "right" },
    chrome: {
      title: "Florida grew fastest of these five states; West Virginia shrank",
      subtitle: "Population change, April 2020 to July 2024 (%)",
    },
  },
});

const gdpSource = sourceWithGeography(
  { source: `${worldGdp.source}, approximate values` },
  "world",
);
const gdpSubtitle = "GDP per capita, current US dollars, 2023";
const gdpColor: EncodingChannel = {
  field: "gdp",
  type: "quantitative",
  format: "~s",
  title: "GDP per capita ($)",
};
const gdpEncoding: GeoMapSpec["encoding"] = {
  key: { field: "id", type: "nominal" },
  color: gdpColor,
};
const gdpByCountry = worldCountriesGeoJson.features
  .flatMap(({ id, properties }) => {
    const row = worldGdp.data.find((entry) => entry.id === id);
    return row ? [{ ...row, country: String(properties?.name) }] : [];
  })
  .sort((first, second) => second.gdp - first.gdp);
const asiaGdp = gdpByCountry.filter(({ country }) => ASIA_COUNTRIES.has(country));
const asiaGdpLeaders = asiaGdp
  .slice(0, 2)
  .map(({ country }) => country)
  .join(" and ");
const lowestAsiaGdp = asiaGdp.reduce((lowest, row) => (row.gdp < lowest.gdp ? row : lowest));
const eastAsiaGdp = gdpByCountry.filter(({ id }) =>
  eastAsiaGeoJson.features.some((country) => country.id === id),
);
const lowestEastAsiaGdp = eastAsiaGdp.reduce((lowest, row) =>
  row.gdp < lowest.gdp ? row : lowest,
);

/** GDP per capita in Asia on an inferred conic equal-area projection. */
export const inferredProjectionChoropleth = defineDemo({
  id: "maps/choropleth-inferred-projection",
  title: "Inferred projection for Asia",
  source: gdpSource,
  width: 560,
  height: 440,
  phoneHeight: 405,
  static: false,
  spec: {
    type: "map",
    geo: { features: asiaCountries },
    data: asiaGdp,
    encoding: gdpEncoding,
    legend: { position: "right" },
    chrome: {
      title: `${asiaGdpLeaders} led in GDP per person`,
      subtitle: gdpSubtitle,
    },
  },
});

/** The same region with explicit rotation and standard parallels. */
export const configuredProjectionChoropleth = defineDemo({
  id: "maps/choropleth-configured-projection",
  title: "Configured projection for Asia",
  source: gdpSource,
  width: 560,
  height: 440,
  phoneHeight: 405,
  static: false,
  spec: {
    type: "map",
    geo: {
      features: asiaCountries,
      projection: { type: "conicEqualArea", rotate: [-105, 0], parallels: [10, 40] },
    },
    data: asiaGdp,
    encoding: gdpEncoding,
    legend: { position: "right" },
    chrome: {
      title: `${lowestAsiaGdp.country} had the lowest GDP per person shown`,
      subtitle: gdpSubtitle,
    },
  },
});

/** East Asian GDP per capita joined to a GeoJSON FeatureCollection. */
export const geoJsonChoropleth = defineDemo({
  id: "maps/choropleth-geojson",
  title: "East Asia map with GeoJSON",
  source: gdpSource,
  width: 560,
  height: 360,
  spec: {
    type: "map",
    geo: { features: eastAsiaGeoJson, projection: "conicEqualArea" },
    data: eastAsiaGdp,
    encoding: gdpEncoding,
    legend: { position: "right" },
    chrome: {
      title: `${lowestEastAsiaGdp.country}'s GDP per person was $${lowestEastAsiaGdp.gdp.toLocaleString("en-US")}`,
      subtitle: gdpSubtitle,
    },
  },
});

const southeastIncome = stateMedianHouseholdIncome.data.filter(({ state_name }) =>
  SOUTHEAST.includes(state_name),
);
const highestIncome = southeastIncome.reduce((highest, state) =>
  state.income_2024 > highest.income_2024 ? state : highest,
);

/** Median household income in the Southeast on a linear color ramp. */
export const linearChoropleth = defineDemo({
  id: "maps/choropleth-linear",
  title: "Median household income on a linear ramp",
  source: sourceWithGeography(stateMedianHouseholdIncome, "us"),
  width: 560,
  height: 400,
  spec: {
    type: "map",
    geo: { features: southeastStates, projection: "albersUsa", idField: "name" },
    data: southeastIncome,
    encoding: {
      key: { field: "state_name", type: "nominal" },
      color: {
        field: "income_2024",
        type: "quantitative",
        format: "~s",
        title: "Median household income ($)",
        scale: { type: "linear", domain: [50_000, 100_000] },
      },
    },
    legend: { position: "right" },
    chrome: {
      title: `${highestIncome.state_name} had the highest income shown`,
      subtitle: "Median household income in current US dollars, Southeast states, 2024",
    },
  },
});

const lowGdpThreshold = 10_000;
const countriesBelowThreshold = worldGdp.data.filter(({ gdp }) => gdp < lowGdpThreshold).length;

/** World GDP per capita on a logarithmic color ramp. */
export const logChoropleth = defineDemo({
  id: "maps/choropleth-log",
  title: "GDP per capita on a logarithmic ramp",
  source: gdpSource,
  height: 470,
  phoneHeight: 355,
  static: false,
  spec: {
    type: "map",
    geo: { features: worldCountries, projection: "equalEarth" },
    data: [...worldGdp.data],
    encoding: {
      ...gdpEncoding,
      color: { ...gdpColor, scale: { type: "log", domain: [1_000, 100_000] } },
    },
    chrome: {
      title: `GDP per person was below $${lowGdpThreshold.toLocaleString("en-US")} in ${countriesBelowThreshold} countries`,
      subtitle: gdpSubtitle,
    },
  },
});

const declineCount = southeastChange.filter(({ change }) => change < 0).length;

/** Population change in the Southeast on a ramp centered at zero. */
export const midpointChoropleth = defineDemo({
  id: "maps/choropleth-midpoint",
  title: "Population change on a ramp centered at zero",
  source: sourceWithGeography(statePopulationChange, "us"),
  width: 560,
  height: 400,
  spec: {
    type: "map",
    geo: { features: southeastStates, projection: "albersUsa", idField: "name" },
    data: southeastChange,
    encoding: {
      key: { field: "state", type: "nominal" },
      color: {
        field: "change",
        type: "quantitative",
        format: "~g",
        title: "Population change (%)",
        scale: { type: "linear", scheme: "redBlue", domain: [-2, 10], domainMid: 0 },
      },
    },
    legend: { position: "right" },
    chrome: {
      title: `Population fell in ${declineCount} of ${southeastChange.length} states with data`,
      subtitle: "Population change, Southeast states, April 2020 to July 2024 (%)",
    },
  },
});
