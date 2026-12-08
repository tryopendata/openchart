/**
 * County maps from Census population estimates, with fills for change and
 * circles for totals. Each map joins on five-digit county FIPS codes.
 */
import { countyPopulation } from "@datasets/county-population";
import type { GeoMapSpec } from "@opendata-ai/openchart-core";
import { defineDemo } from "../types";
import { localCounties, usCounties, usCountyStateLines } from "./geography";
import { sourceWithGeography } from "./sources";

const source = sourceWithGeography(countyPopulation, "us");
const changePeriod = "Population change, July 2020 to July 2024";
const key = { field: "fips", type: "nominal" } satisfies GeoMapSpec["encoding"]["key"];
const changeEncoding = {
  key,
  color: {
    field: "change",
    type: "quantitative",
    format: "+.0%",
    title: "Population change",
    scale: { type: "linear", scheme: "redBlue", domainMid: 0 },
  },
} satisfies GeoMapSpec["encoding"];

const countyChanges = countyPopulation.data.map(({ fips, pop2020, pop2024 }) => ({
  fips,
  change: (pop2024 - pop2020) / pop2020,
}));

const nationalShapes = usCounties.objects.counties;
if (nationalShapes?.type !== "GeometryCollection") {
  throw new Error('The national county demo needs a "counties" geometry collection.');
}
const nationalIds = new Set(nationalShapes.geometries.map(({ id }) => id));
const nationalGrowth = countyChanges
  .filter(({ fips, change }) => nationalIds.has(fips) && change > 0)
  .length.toLocaleString("en-US");

/**
 * County population change in the 50 states and DC, with state lines.
 *
 * @throws If the demo id or width is invalid.
 */
export const nationalCountyMap = defineDemo({
  id: "maps/counties-national",
  title: "Population change by county",
  source,
  caption:
    "The no-data pattern marks Connecticut’s former counties and Alaska’s former Valdez-Cordova Census Area. The population estimates use newer boundaries there.",
  height: 485,
  phoneHeight: 345,
  static: false,
  entrance: false,
  spec: {
    type: "map",
    geo: {
      features: usCounties,
      objectKey: "counties",
      projection: "albersUsa",
      detailLayers: [{ id: "state-lines", features: usCountyStateLines, minZoom: 1 }],
      zoom: true,
    },
    data: countyChanges,
    encoding: {
      ...changeEncoding,
      color: {
        ...changeEncoding.color,
        scale: { ...changeEncoding.color.scale, domain: [-0.15, 0.15] },
      },
    },
    chrome: {
      title: `Population grew in ${nationalGrowth} mapped counties`,
      subtitle: `${changePeriod}, 50 states and DC`,
    },
  },
});

const inGeorgia = (fips: string) => fips.startsWith("13");
const georgiaChanges = countyChanges.filter(({ fips }) => inGeorgia(fips));
const georgiaGrowth = georgiaChanges.filter(({ change }) => change > 0).length;

/**
 * Georgia counties fitted to a regional conic projection.
 *
 * @throws If the demo id or width is invalid.
 */
export const georgiaCountyMap = defineDemo({
  id: "maps/counties-georgia",
  title: "Population change in Georgia counties",
  source,
  width: 520,
  height: 425,
  phoneHeight: 405,
  static: false,
  spec: {
    type: "map",
    geo: {
      features: localCounties(inGeorgia),
      objectKey: "counties",
      projection: "conicEqualArea",
    },
    data: georgiaChanges,
    encoding: changeEncoding,
    chrome: {
      title: `Population grew in ${georgiaGrowth} of Georgia’s ${georgiaChanges.length} counties`,
      subtitle: changePeriod,
    },
  },
});

const BOROUGHS = new Map([
  ["36005", "Bronx"],
  ["36047", "Brooklyn"],
  ["36061", "Manhattan"],
  ["36081", "Queens"],
  ["36085", "Staten Island"],
]);
const boroughChanges = countyChanges
  .filter(({ fips }) => BOROUGHS.has(fips))
  .map((row) => ({ ...row, label: BOROUGHS.get(row.fips) }));
const growingBoroughs = boroughChanges.filter(({ change }) => change > 0);
const growingBorough = growingBoroughs.length === 1 ? growingBoroughs[0]?.label : undefined;

/**
 * The five boroughs of New York City, labeled with their borough names.
 *
 * @throws If the demo id or width is invalid.
 */
export const boroughMap = defineDemo({
  id: "maps/counties-nyc",
  title: "Population change in New York City’s boroughs",
  source,
  width: 510,
  height: 395,
  phoneHeight: 385,
  spec: {
    type: "map",
    geo: {
      features: localCounties((fips) => BOROUGHS.has(fips)),
      objectKey: "counties",
      projection: "conicEqualArea",
    },
    data: boroughChanges,
    encoding: {
      ...changeEncoding,
      color: { ...changeEncoding.color, format: "+.1%" },
      text: { field: "label", type: "nominal" },
    },
    chrome: {
      title: growingBorough
        ? `${growingBorough} was the only borough to grow`
        : `Population grew in ${growingBoroughs.length} of New York City’s boroughs`,
      subtitle: changePeriod,
    },
  },
});

const BAY_AREA = new Set([
  "06001",
  "06013",
  "06041",
  "06055",
  "06075",
  "06081",
  "06085",
  "06095",
  "06097",
]);
const bayAreaCounties = localCounties((fips) => BAY_AREA.has(fips));
const bayAreaRows = countyPopulation.data.filter(({ fips }) => BAY_AREA.has(fips));
const bayAreaChanges = countyChanges.filter(({ fips }) => BAY_AREA.has(fips));
const bayAreaDecline = bayAreaChanges.filter(({ change }) => change < 0).length;
const bayAreaGeo = {
  features: bayAreaCounties,
  objectKey: "counties",
  projection: "conicEqualArea",
} satisfies GeoMapSpec["geo"];

/**
 * Population change in the nine San Francisco Bay Area counties.
 *
 * @throws If the demo id or width is invalid.
 */
export const bayAreaCountyMap = defineDemo({
  id: "maps/counties-bay-area",
  title: "Population change in the San Francisco Bay Area",
  source,
  width: 510,
  height: 410,
  phoneHeight: 380,
  spec: {
    type: "map",
    geo: bayAreaGeo,
    data: bayAreaChanges,
    encoding: {
      ...changeEncoding,
      color: { ...changeEncoding.color, format: "+.1%" },
      text: { field: "name", type: "nominal" },
    },
    chrome: {
      title: `Population fell in ${bayAreaDecline} of ${bayAreaChanges.length} Bay Area counties`,
      subtitle: changePeriod,
    },
  },
});

const largestBayCounty = bayAreaRows.reduce((largest, row) =>
  row.pop2024 > largest.pop2024 ? row : largest,
);

/**
 * Circles anchored to Bay Area counties and sized by total population.
 *
 * @throws If the demo id or width is invalid.
 */
export const bayAreaPopulationMap = defineDemo({
  id: "maps/counties-bay-area-symbols",
  title: "Population totals in the San Francisco Bay Area",
  source,
  width: 510,
  height: 420,
  phoneHeight: 410,
  spec: {
    type: "map",
    geo: bayAreaGeo,
    data: [],
    encoding: {},
    points: {
      data: bayAreaRows.map(({ fips, county, pop2024 }) => ({ fips, county, pop2024 })),
      feature: key,
      size: { field: "pop2024", type: "quantitative", title: "Residents", format: ".2s" },
      tooltip: [
        { field: "county", type: "nominal", title: "County" },
        { field: "pop2024", type: "quantitative", title: "Residents", format: ",d" },
      ],
    },
    chrome: {
      title: `${largestBayCounty.county} had the most residents in the Bay Area`,
      subtitle: "Population by county, July 2024",
    },
  },
});
