/**
 * The map camera tour in the examples gallery:
 * the January 2026 earthquakes from `maps/symbol-earthquakes`, grouped into
 * five regions, with one state per region that sets `geo.focus` on that
 * region's points. Pressing a state button updates the live map, and the map
 * mount tweens its camera to the new focus. The scrollytelling page tells the
 * same tour as a scroll story from `tourBase` and `regionStep`.
 */
import { usgsEarthquakes202601 } from "@datasets/usgs-earthquakes-2026-01";
import {
  type DataRow,
  type GeoMapPointsLayer,
  type GeoMapProjectionConfig,
  type GeoMapSpec,
  isGeoMapSpec,
} from "@opendata-ai/openchart-core";
import { storyStates } from "../behavior/story-specs";
import { defineDemo } from "../types";
import { sourceWithGeography } from "./sources";
import { earthquakeSymbolMap } from "./symbol-map";

/** A tour region: its name (the `region` value and button label), how titles place it, and the places it holds. */
type QuakeRegion = { name: string; within: string; places: RegExp };

/** Matched in order against each event's USGS `place` text; every event matches exactly one. */
export const QUAKE_REGIONS: readonly QuakeRegion[] = [
  {
    name: "Western Pacific",
    within: "in the Western Pacific",
    places: /Russia|Japan|Philippines|Indonesia|Papua New Guinea/,
  },
  {
    name: "Southwest Pacific",
    within: "in the Southwest Pacific",
    places: /Fiji|Vanuatu|New Caledonia|Macquarie/,
  },
  {
    name: "The Americas",
    within: "in the Americas",
    places: /Alaska|Oregon|Mexico|Ecuador|Easter Island/,
  },
  { name: "Mainland Asia", within: "in mainland Asia", places: /Pakistan|China/ },
  {
    name: "Ocean ridges and islands",
    within: "on the ocean ridges and islands",
    places: /Ridge|South Sandwich|Prince Edward|Mauritius/,
  },
];

/** Thrown when an event's place matches no tour region, so the tour would leave it out. */
export class UnplacedEarthquakeError extends Error {}

/**
 * The tour region an event belongs to, from its USGS place text.
 *
 * @throws {UnplacedEarthquakeError} When the place matches no region.
 */
export function regionOf(place: string): QuakeRegion {
  const region = QUAKE_REGIONS.find(({ places }) => places.test(place));
  if (!region) {
    throw new UnplacedEarthquakeError(
      `No tour region matches the earthquake at "${place}". Add its place to a region in QUAKE_REGIONS.`,
    );
  }
  return region;
}

/** One region's findings, computed from its rows. */
export type RegionSummary = { region: QuakeRegion; count: number; largestMagnitude: number };

/** Each region's event count and largest magnitude, in QUAKE_REGIONS order. */
export function summarizeRegions(rows: readonly { place: string; mag: number }[]): RegionSummary[] {
  return QUAKE_REGIONS.map((region) => {
    const mags = rows.filter(({ place }) => regionOf(place) === region).map(({ mag }) => mag);
    return { region, count: mags.length, largestMagnitude: Math.max(...mags) };
  });
}

/** The symbol map this tour builds on, and its points layer. */
function symbolMap(): { symbol: GeoMapSpec; symbolPoints: GeoMapPointsLayer } {
  const { spec } = earthquakeSymbolMap;
  if (!isGeoMapSpec(spec) || !spec.points) {
    throw new Error(
      'The camera tour builds on "maps/symbol-earthquakes", which needs a points layer.',
    );
  }
  return { symbol: spec, symbolPoints: spec.points };
}

const { symbol, symbolPoints } = symbolMap();
const quakeCount = usgsEarthquakes202601.data.length;
/** Each tour region's event count and largest magnitude, in tour order. */
export const tourSummaries = summarizeRegions(usgsEarthquakes202601.data);
const summaries = tourSummaries;
const busiest = summaries.reduce((most, summary) => (summary.count > most.count ? summary : most));

/** The symbol map's points, each with its tour region. */
export const tourPoints: DataRow[] = symbolPoints.data.map((row) => ({
  ...row,
  region: regionOf(String(row.place)).name,
}));

/**
 * Pacific-centered, with the map's edge at 40°W, between Ecuador and the South
 * Sandwich Islands. At -160 the edge would fall at 20°W and split the ocean
 * ridges between the map's two sides, so their camera would barely move.
 */
const TOUR_PROJECTION: GeoMapProjectionConfig = { type: "equalEarth", rotate: [-140, 0] };
/** Space around a region's points when the camera fits them, in px. */
const FOCUS_PADDING = 40;
const SUBTITLE = "Earthquakes of magnitude 5.5 and above, January 2026";

/** The tour's world view, before any region; the scrollytelling page's map story starts here too. */
export const tourBase: GeoMapSpec = {
  ...symbol,
  geo: { ...symbol.geo, projection: TOUR_PROJECTION },
  points: {
    ...symbolPoints,
    data: tourPoints,
    tooltip: [
      ...[symbolPoints.tooltip ?? []].flat(),
      { field: "region", type: "nominal", title: "Region" },
    ],
  },
  chrome: {
    title: `${busiest.count} of the ${quakeCount} earthquakes were ${busiest.region.within}`,
    subtitle: SUBTITLE,
  },
};

/** A region's state: the camera on its points, and a title with its largest magnitude. */
export function regionStep({ region, count, largestMagnitude }: RegionSummary) {
  return {
    label: region.name,
    patch: {
      geo: { focus: { points: { field: "region", value: region.name }, padding: FOCUS_PADDING } },
      chrome: {
        title: `The largest earthquake ${region.within} was magnitude ${largestMagnitude.toFixed(1)}`,
        subtitle: `${count} of the ${quakeCount} earthquakes of magnitude 5.5 and above, January 2026`,
      },
    },
  };
}

/**
 * A stepped camera tour: World shows every event, and each region state
 * focuses the camera on that region's points.
 */
export const earthquakeTour = defineDemo({
  id: "maps/earthquake-tour",
  title: "A camera tour of January 2026 earthquakes by region",
  source: sourceWithGeography(usgsEarthquakes202601, "world"),
  caption: "Each button moves the map camera to one region.",
  height: earthquakeSymbolMap.height,
  phoneHeight: earthquakeSymbolMap.phoneHeight,
  static: false,
  spec: tourBase,
  controls: {
    states: { initialLabel: "World", others: storyStates(tourBase, summaries.map(regionStep)) },
  },
});
