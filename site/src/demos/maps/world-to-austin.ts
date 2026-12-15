/** A fixed world projection with progressively finer boundaries around Austin. */
import { austin311ByDistrict } from "@datasets/austin-311-by-district";
import type { GeoMapSpec } from "@opendata-ai/openchart-core";
import { toMapTopology } from "@opendata-ai/openchart-engine";
import { geoCentroid, geoContains } from "d3-geo";
import type { Feature, Position } from "geojson";
import { feature, merge, quantize } from "topojson-client";
import type { MultiPolygon, Objects, Polygon, Topology } from "topojson-specification";
import { defineDemo } from "../types";
import {
  AUSTIN_DISTRICTS_OBJECT,
  austinCouncilDistricts,
} from "./custom-boundaries/austin-council-districts";
import { usStates, worldCountriesGeoJson } from "./geography";

function areas(atlas: Topology, key: string) {
  const collection = atlas.objects[key];
  if (collection?.type !== "GeometryCollection") throw new Error(`Missing map collection: ${key}`);
  return feature(atlas, collection).features;
}

// Derive the US mainland outline from the same arcs as the state lines.
// Alaska stays on the globe but does not enlarge the camera target.
const states = usStates.objects.states;
if (states?.type !== "GeometryCollection") throw new Error("Missing state boundaries.");
const contiguous = merge(
  usStates,
  states.geometries.filter(
    (g): g is Polygon | MultiPolygon =>
      (g.type === "Polygon" || g.type === "MultiPolygon") && g.id !== "02" && g.id !== "15",
  ),
);

// A border must use the same vertices on both sides. Follow the Census
// outline in reverse where Canada and Mexico shared the old US outline.
const usa = worldCountriesGeoJson.features.find(({ id }) => id === "840")?.geometry;
function mainlandRing(polygons: Position[][][]) {
  const ring = polygons.find((coordinates) =>
    geoContains({ type: "Polygon", coordinates }, [-98, 39]),
  )?.[0];
  if (!ring) throw new Error("Missing mainland US outline.");
  return ring.slice(0, -1);
}
if (usa?.type !== "MultiPolygon") throw new Error("Missing US polygons.");
const oldBorder = new Set(mainlandRing(usa.coordinates).map(String));
const outline = mainlandRing(contiguous.coordinates).reverse();
function nearest([x = 0, y = 0]: Position) {
  const distances = outline.map(([lon = 0, lat = 0]) => Math.hypot(lon - x, lat - y));
  return distances.indexOf(Math.min(...distances));
}
function alignBorder(ring: Position[]) {
  const points = ring.slice(0, -1);
  const start = points.findIndex((point) => !oldBorder.has(String(point)));
  const rotated = points.slice(start).concat(points.slice(0, start));
  const shared = rotated.filter((point) => oldBorder.has(String(point)));
  const first = shared.at(0);
  const last = shared.at(-1);
  if (!first || !last) return ring;
  const from = nearest(first);
  const to = nearest(last);
  const border = outline.concat(outline).slice(from, (to < from ? to + outline.length : to) + 1);
  rotated.splice(rotated.indexOf(first), shared.length, ...border);
  return [...rotated, rotated[0] ?? first];
}

function countries(country: Feature): Feature[] {
  const { geometry, properties } = country;
  if (country.id === "484" && geometry.type === "Polygon")
    return [
      { ...country, geometry: { ...geometry, coordinates: geometry.coordinates.map(alignBorder) } },
    ];
  if (country.id === "124" && geometry.type === "MultiPolygon")
    return [
      {
        ...country,
        geometry: {
          ...geometry,
          coordinates: geometry.coordinates.map((polygon) => polygon.map(alignBorder)),
        },
      },
    ];
  if (country.id !== "840" || geometry.type !== "MultiPolygon")
    return [{ ...country, id: country.id ?? String(properties?.name) }];
  return geometry.coordinates.map((coordinates, index) => {
    const polygon = { type: "Polygon" as const, coordinates };
    const mainland = geoContains(polygon, [-98, 39]);
    return {
      type: "Feature",
      id: mainland ? "us" : `us-${index}`,
      properties,
      geometry: mainland ? contiguous : polygon,
    };
  });
}

const texas = areas(usStates, "states").find(({ id }) => id === "48");
if (!texas) throw new Error("The state atlas is missing Texas.");
const districts = areas(austinCouncilDistricts, AUSTIN_DISTRICTS_OBJECT).map((district) => ({
  ...district,
  id: `austin-${district.id}`,
  properties: { name: `Austin district ${district.id}` },
}));
const regions = [
  ...worldCountriesGeoJson.features.flatMap(countries),
  { ...texas, id: "texas" },
  ...districts,
];
// Keep sub-city precision when encoding the combined topology at world scale.
const boundaries = quantize(
  toMapTopology({ type: "FeatureCollection", features: regions }) as Topology<Objects>,
  10_000_000,
);
const districtIds = districts.map(({ id }) => id);
const busiest = austin311ByDistrict.data.reduce((a, b) => (a.requests > b.requests ? a : b));
const highlightId = `austin-${busiest.district}`;
const highlight = districts.find((district) => district.id === highlightId);
if (!highlight) throw new Error(`Missing Austin district ${busiest.district}.`);
const [lon, lat] = geoCentroid(highlight);
const districtName = `District ${busiest.district}`;
function marker(name: string): GeoMapSpec["points"] {
  return {
    data: [{ id: "austin", name, lon, lat }],
    key: { field: "id", type: "nominal" },
    longitude: { field: "lon", type: "quantitative" },
    latitude: { field: "lat", type: "quantitative" },
    text: { field: "name", type: "nominal" },
    color: { value: "#cf5e16" },
    tooltip: [{ field: "name", type: "nominal", title: "Place" }],
  };
}
const groups = ["World", "United States", "Texas", "Austin", districtName];
function category(id: string) {
  if (id === highlightId) return districtName;
  if (id.startsWith("austin-")) return "Austin";
  if (id === "texas") return "Texas";
  if (id === "us" || id.startsWith("us-")) return "United States";
  return "World";
}

const base: GeoMapSpec = {
  type: "map",
  geo: {
    features: boundaries,
    projection: { type: "equalEarth", rotate: [97, 0] },
    detailLayers: [
      { id: "states", features: usStates, objectKey: "states", minZoom: 2.5, maxZoom: 65 },
    ],
    zoom: { maxZoom: 1024, controls: false },
  },
  data: regions.map(({ id, properties }) => {
    const district = austin311ByDistrict.data.find((row) => id === `austin-${row.district}`);
    return {
      id: String(id),
      name: String(properties?.name),
      group: category(String(id)),
      requests: district?.requests ?? null,
    };
  }),
  encoding: {
    key: { field: "id", type: "nominal" },
    color: {
      field: "group",
      type: "nominal",
      scale: { domain: groups, range: ["#d8e0e5", "#8fcacb", "#248792", "#66c0c3", "#d47728"] },
    },
    tooltip: [
      { field: "name", type: "nominal", title: "Place" },
      { field: "requests", type: "quantitative", format: ",.0f", title: "311 requests" },
    ],
  },
  points: marker("Austin"),
  legend: { show: false },
  chrome: { title: "Where is Austin?", subtitle: "Start with the United States, then find Texas." },
};
function view(label: string, ids: string[], padding: number, title: string, subtitle: string) {
  return {
    label,
    spec: {
      ...base,
      geo: { ...base.geo, focus: { features: ids, padding } },
      points: marker(label === "Austin" ? districtName : "Austin"),
      chrome: { title, subtitle },
    },
  };
}
export const worldToAustin = defineDemo({
  id: "maps/world-to-austin",
  title: "From a world map to Austin’s ten council districts",
  source: {
    label: "Natural Earth, US Census Bureau and City of Austin, 2025 service requests",
    url: austin311ByDistrict.url,
  },
  height: 420,
  phoneHeight: 315,
  entrance: false,
  static: false,
  spec: base,
  controls: {
    states: {
      initialLabel: "World",
      others: [
        view(
          "United States",
          ["us", "texas"],
          3,
          "Contiguous United States",
          "The darker state on the Gulf Coast is Texas.",
        ),
        view(
          "Texas",
          ["texas"],
          1,
          "Austin is in central Texas",
          "The dot marks Austin’s central district.",
        ),
        view(
          "Austin",
          districtIds,
          0.035,
          "Austin’s ten council districts",
          `${districtName} led with ${busiest.requests.toLocaleString("en-US")} requests in 2025.`,
        ),
      ],
    },
  },
});
