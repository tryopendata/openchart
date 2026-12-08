/**
 * The geography every map demo draws, reduced from the atlas packages so a
 * page of maps stays small (see topology.ts). US states come from us-atlas
 * (Census Bureau cartographic boundaries) and countries from world-atlas
 * (Natural Earth, 1:110m), both unprojected, so the maps choose their
 * projection and can place points by longitude and latitude.
 */
import type { FeatureCollection } from "geojson";
import { feature, meshArcs } from "topojson-client";
import type { Topology } from "topojson-specification";
import countyAtlas from "us-atlas/counties-10m.json";
import usAtlas from "us-atlas/states-10m.json";
import worldAtlas from "world-atlas/countries-110m.json";
import {
  type AtlasGeometry,
  type AtlasTopology,
  type CoarsenOptions,
  coarsenTopology,
} from "./topology";

// The JSON modules are typed from their contents, which TypeScript widens to
// plain strings and arrays; their shape is the atlas format AtlasTopology names.
const usStatesAtlas = usAtlas as unknown as AtlasTopology;
const worldCountriesAtlas = worldAtlas as unknown as AtlasTopology;

function countyGeometry(
  geometry: (typeof countyAtlas.objects.counties.geometries)[number],
): AtlasGeometry {
  const { type, arcs } = geometry;
  const isRing = (ring: number[] | number[][]): ring is number[] =>
    ring.every((index) => typeof index === "number");
  const isPolygon = (polygon: number[] | number[][]): polygon is number[][] =>
    polygon.every((ring) => Array.isArray(ring) && isRing(ring));
  if (type === "Polygon" && arcs.every(isRing)) return { ...geometry, type, arcs };
  if (type === "MultiPolygon" && arcs.every(isPolygon)) return { ...geometry, type, arcs };
  throw new Error(`County "${geometry.id}" needs polygon arcs.`);
}

const usCountiesAtlas: AtlasTopology = {
  type: "Topology",
  arcs: countyAtlas.arcs,
  transform: countyAtlas.transform,
  objects: {
    counties: {
      type: "GeometryCollection",
      geometries: countyAtlas.objects.counties.geometries.map(countyGeometry),
    },
  },
};

/** FIPS codes from 60 up are territories, which the albersUsa projection leaves out. */
const isStateOrDc = (id: unknown) => Number(id) < 60;

/** US states: simplified to a quarter degree, less for small states. */
const US_STATES: CoarsenOptions = {
  object: "states",
  keep: (geometry) => isStateOrDc(geometry.id),
  tolerance: 0.25,
  relativeTolerance: 0.1,
  minArea: 0.1,
};

/**
 * World reduction: up to 0.8 degrees of simplification on large countries,
 * capped by `relativeTolerance` on small ones so each keeps at least 80% of its
 * area, and islands under 3 square degrees dropped. Exported for the tests.
 */
export const WORLD_COUNTRIES: CoarsenOptions = {
  object: "countries",
  keep: (geometry) => geometry.properties?.name !== "Antarctica",
  tolerance: 0.8,
  relativeTolerance: 0.1,
  minArea: 3,
};

/** The 50 states and DC, keyed by two-digit FIPS code, with `name` properties. Object "states". */
export const usStates: Topology = coarsenTopology(usStatesAtlas, US_STATES);

/**
 * The states as a basemap under symbols: islands under half a square degree
 * are dropped as well, since no data colors them.
 */
export const usStatesBasemap: Topology = coarsenTopology(usStatesAtlas, {
  ...US_STATES,
  minArea: 0.5,
});

/** The names of ten states in the Southeast, for a regional map. */
export const SOUTHEAST = [
  "Alabama",
  "Florida",
  "Georgia",
  "Kentucky",
  "Mississippi",
  "North Carolina",
  "South Carolina",
  "Tennessee",
  "Virginia",
  "West Virginia",
];

/** The ten Southeast states alone, so the map fits them. Object "states". */
export const southeastStates: Topology = coarsenTopology(usStatesAtlas, {
  ...US_STATES,
  keep: (geometry) => SOUTHEAST.includes(String(geometry.properties?.name)),
});

/** Countries keyed by ISO 3166-1 numeric code, with `name` properties, except Antarctica. Object "countries". */
export const worldCountries: Topology = coarsenTopology(worldCountriesAtlas, WORLD_COUNTRIES);

/** All land as one shape, for a basemap under symbols. Object "land". */
export const worldLand: Topology = coarsenTopology(worldCountriesAtlas, {
  ...WORLD_COUNTRIES,
  object: "land",
  keep: undefined,
});

/** Countries in the South, East and Southeast Asian view. */
export const ASIA_COUNTRIES: ReadonlySet<string> = new Set([
  "Afghanistan",
  "Bangladesh",
  "Bhutan",
  "Brunei",
  "Cambodia",
  "China",
  "India",
  "Indonesia",
  "Japan",
  "Laos",
  "Malaysia",
  "Mongolia",
  "Myanmar",
  "Nepal",
  "North Korea",
  "Pakistan",
  "Philippines",
  "South Korea",
  "Sri Lanka",
  "Taiwan",
  "Thailand",
  "Timor-Leste",
  "Vietnam",
]);

/** The Asian subset with its own bounds for projection inference. */
export const asiaCountries: Topology = coarsenTopology(worldCountriesAtlas, {
  ...WORLD_COUNTRIES,
  keep: ({ properties }) => ASIA_COUNTRIES.has(String(properties?.name)),
});

/**
 * The reduced world boundaries as a GeoJSON FeatureCollection.
 *
 * @throws If the reduced world topology has no countries collection.
 */
export const worldCountriesGeoJson: FeatureCollection = worldFeatureCollection();

function worldFeatureCollection(): FeatureCollection {
  const countries = worldCountries.objects.countries;
  if (countries?.type !== "GeometryCollection") {
    throw new Error('The reduced world topology needs a "countries" geometry collection.');
  }
  return feature(worldCountries, countries);
}

const EAST_ASIA = new Set(["China", "Japan", "Mongolia", "North Korea", "South Korea", "Taiwan"]);

/** The world collection limited to East Asia for the GeoJSON demo. */
export const eastAsiaGeoJson: FeatureCollection = {
  type: "FeatureCollection",
  features: worldCountriesGeoJson.features.filter(({ properties }) =>
    EAST_ASIA.has(String(properties?.name)),
  ),
};

/** The state boundaries with Puerto Rico (FIPS 72), for the inset recipe. */
export const statesWithPuertoRico: Topology = coarsenTopology(usStatesAtlas, {
  ...US_STATES,
  keep: ({ id }) => isStateOrDc(id) || id === "72",
});

/**
 * The 50 states' and DC's counties and equivalents for a national Albers USA map.
 *
 * @throws If the atlas has no counties object.
 */
export const usCounties: Topology = coarsenTopology(usCountiesAtlas, {
  object: "counties",
  keep: ({ id }) => isStateOrDc(String(id).slice(0, 2)),
  tolerance: 0.4,
  relativeTolerance: 0.4,
  minArea: 0.08,
});

/**
 * State lines made from the same shared arcs as the national county fills.
 *
 * @throws If the national county collection is missing.
 */
function countyStateLines(): Topology {
  const counties = usCounties.objects.counties;
  if (counties?.type !== "GeometryCollection") {
    throw new Error('The reduced county topology needs a "counties" geometry collection.');
  }
  const shapes = counties.geometries.map(({ id, ...shape }) => {
    if (shape.type !== "Polygon" && shape.type !== "MultiPolygon") {
      throw new Error(`County "${id}" needs a polygon boundary.`);
    }
    return { ...shape, id, properties: shape.properties ?? undefined };
  });
  const lines = meshArcs(
    usCounties,
    { type: "GeometryCollection", geometries: shapes },
    (a, b) => String(a.id).slice(0, 2) !== String(b.id).slice(0, 2),
  );
  const arcs: Topology["arcs"] = [];
  const borders = lines.arcs.map((line) =>
    line.map((index) => {
      const arc = usCounties.arcs[index < 0 ? ~index : index];
      if (!arc) throw new Error(`Missing county border arc ${index}.`);
      const next = arcs.push(arc) - 1;
      return index < 0 ? ~next : next;
    }),
  );
  return {
    type: "Topology",
    transform: usCounties.transform,
    arcs,
    objects: { borders: { type: "MultiLineString", arcs: borders } },
  };
}

/**
 * The state lines that separate counties in different states, without coastlines.
 *
 * @throws If the national county collection is malformed or a border arc is missing.
 */
export const usCountyStateLines: Topology = countyStateLines();

/**
 * A county subset with just its own arcs, simplified for a closer view.
 *
 * @throws If the atlas has no counties object.
 */
export function localCounties(keep: (fips: string) => boolean): Topology {
  return coarsenTopology(usCountiesAtlas, {
    object: "counties",
    keep: ({ id }) => keep(String(id)),
    tolerance: 0.015,
    relativeTolerance: 0.06,
    minArea: 0.0002,
  });
}
