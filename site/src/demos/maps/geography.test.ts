// The reduced atlases the map demos draw: they must keep every shape the maps
// join data to, keep each country close to its true area, never collapse a ring
// into a line (which a map projection reads as the whole globe), and place
// symbols inside their shapes.
import { compileGeoMap } from "@opendata-ai/openchart-engine";
import { geoArea, geoContains } from "d3-geo";
import { feature } from "topojson-client";
import type { Topology } from "topojson-specification";
import countyAtlas from "us-atlas/counties-10m.json";
import usAtlas from "us-atlas/states-10m.json";
import { describe, expect, it } from "vitest";
import worldAtlas from "world-atlas/countries-110m.json";
import { centerOf } from "./centers";
import {
  asiaCountries,
  eastAsiaGeoJson,
  localCounties,
  statesWithPuertoRico,
  usCounties,
  usCountyStateLines,
  usStates,
  WORLD_COUNTRIES,
  worldCountries,
  worldCountriesGeoJson,
  worldLand,
} from "./geography";

type Ring = number[][];

function rings(topology: Topology, object: string): Ring[] {
  const geometries = topology.objects[object];
  if (!geometries) throw new Error(`No object "${object}" in the topology.`);
  const collection = feature(topology, geometries);
  const features = "features" in collection ? collection.features : [collection];
  return features.flatMap(({ geometry }) => {
    if (geometry?.type === "Polygon") return geometry.coordinates;
    if (geometry?.type === "MultiPolygon") return geometry.coordinates.flat();
    return [];
  });
}

const distinctPoints = (ring: Ring) => new Set(ring.map(([x, y]) => `${x},${y}`)).size;

function geometriesOf(topology: Topology, object: string) {
  const collection = topology.objects[object];
  return collection && "geometries" in collection ? collection.geometries : [];
}

function featuresOf(topology: Topology, object: string) {
  const geometries = topology.objects[object];
  if (!geometries) throw new Error(`No object "${object}" in the topology.`);
  const collection = feature(topology, geometries);
  return "features" in collection ? collection.features : [collection];
}

const nameOf = (place: { properties: unknown }) =>
  String((place.properties as { name?: string } | null)?.name);

/** Square degrees on the sphere, the unit WORLD_COUNTRIES.minArea is in. */
const squareDegrees = (shape: GeoJSON.Polygon | GeoJSON.Feature) =>
  geoArea(shape) * (180 / Math.PI) ** 2;

/** A country's original area, leaving out the islands the reduction drops on purpose. */
function areaWithoutDroppedIslands(country: GeoJSON.Feature): number {
  const { geometry } = country;
  const polygons =
    geometry.type === "Polygon"
      ? [geometry.coordinates]
      : geometry.type === "MultiPolygon"
        ? geometry.coordinates
        : [];
  const areas = polygons.map((coordinates) => squareDegrees({ type: "Polygon", coordinates }));
  const largest = Math.max(...areas);
  return areas
    .filter((area) => area >= WORLD_COUNTRIES.minArea || area === largest)
    .reduce((total, area) => total + area, 0);
}

const ids = (topology: Topology, object: string) =>
  geometriesOf(topology, object).map((geometry) => String(geometry.id));

const names = (topology: Topology, object: string) =>
  geometriesOf(topology, object).map((geometry) =>
    String((geometry.properties as { name?: string } | undefined)?.name),
  );

describe("the reduced map geography", () => {
  it("keeps the atlas county codes in the 50 states and DC", () => {
    const expected = countyAtlas.objects.counties.geometries
      .filter(({ id }) => Number(id.slice(0, 2)) < 60)
      .map(({ id }) => id)
      .sort();
    expect(ids(usCounties, "counties").sort()).toEqual(expected);
  });

  it("uses the shared county arcs along state lines", () => {
    const borders = usCountyStateLines.objects.borders;
    if (borders?.type !== "MultiLineString") throw new Error("Expected the state lines.");
    expect(usCountyStateLines.transform).toEqual(usCounties.transform);
    const statesByArc = new Map<number, Set<string>>();
    for (const county of geometriesOf(usCounties, "counties")) {
      if (county.type !== "Polygon" && county.type !== "MultiPolygon") continue;
      for (const arcRef of county.arcs.flat(2)) {
        const index = arcRef < 0 ? ~arcRef : arcRef;
        const states = statesByArc.get(index) ?? new Set<string>();
        states.add(String(county.id).slice(0, 2));
        statesByArc.set(index, states);
      }
    }
    const moves = (arc: number[][] | undefined) =>
      arc?.slice(1).some(([dx, dy]) => dx !== 0 || dy !== 0);
    const expected = [...statesByArc]
      .filter(([index, states]) => states.size > 1 && moves(usCounties.arcs[index]))
      .map(([index]) => JSON.stringify(usCounties.arcs[index]))
      .sort();
    const drawn = borders.arcs
      .flat()
      .map((index) => usCountyStateLines.arcs[index < 0 ? ~index : index])
      .filter(moves)
      .map((arc) => JSON.stringify(arc))
      .sort();
    expect(expected.length).toBeGreaterThan(0);
    expect(drawn).toEqual(expected);
  });

  it("fits the county subset to local coordinates and preserves its rings", () => {
    const georgia = localCounties((id) => id.startsWith("13"));
    expect(ids(georgia, "counties").sort()).toEqual(
      countyAtlas.objects.counties.geometries
        .map(({ id }) => id)
        .filter((id) => id.startsWith("13"))
        .sort(),
    );
    const [west, south, east, north] = georgia.bbox ?? [];
    expect(west).toBeGreaterThan(-86);
    expect(south).toBeGreaterThan(30);
    expect(east).toBeLessThan(-80);
    expect(north).toBeLessThan(36);
    expect(rings(georgia, "counties").filter((ring) => distinctPoints(ring) < 3)).toEqual([]);
  });

  it("keeps the 50 states and DC and leaves out the territories", () => {
    const atlasIds = usAtlas.objects.states.geometries.map((geometry) => geometry.id);
    const expected = atlasIds.filter((id) => Number(id) < 60).sort();
    expect(ids(usStates, "states").sort()).toEqual(expected);
    expect(expected).toHaveLength(51);
  });

  it("keeps every country but Antarctica", () => {
    const countries = names(worldCountries, "countries");
    expect(countries).toContain("Switzerland");
    expect(countries).not.toContain("Antarctica");
  });

  it("gives the Asian subset regional bounds and keeps its country ids", () => {
    expect(ids(asiaCountries, "countries").sort()).toEqual([
      "004",
      "050",
      "064",
      "096",
      "104",
      "116",
      "144",
      "156",
      "158",
      "356",
      "360",
      "392",
      "408",
      "410",
      "418",
      "458",
      "496",
      "524",
      "586",
      "608",
      "626",
      "704",
      "764",
    ]);
    expect(asiaCountries.bbox).toEqual([
      expect.any(Number),
      expect.any(Number),
      expect.any(Number),
      expect.any(Number),
    ]);
    const [west, south, east, north] = asiaCountries.bbox ?? [];
    expect(west).toBeGreaterThan(60);
    expect(south).toBeGreaterThan(-15);
    expect(east).toBeLessThan(150);
    expect(north).toBeLessThan(55);
  });

  it("preserves world atlas shapes and ids in GeoJSON and keeps East Asia for the demo", () => {
    expect(worldCountriesGeoJson).toEqual({
      type: "FeatureCollection",
      features: featuresOf(worldCountries, "countries"),
    });
    expect(eastAsiaGeoJson).toEqual({
      type: "FeatureCollection",
      features: worldCountriesGeoJson.features.filter(({ id }) =>
        ["156", "158", "392", "408", "410", "496"].includes(String(id)),
      ),
    });
  });

  it("adds only Puerto Rico to the state boundaries for the inset", () => {
    const atlas = usAtlas.objects.states.geometries.filter(
      ({ id }) => Number(id) < 60 || id === "72",
    );
    expect(ids(statesWithPuertoRico, "states").sort()).toEqual(atlas.map(({ id }) => id).sort());
    const puertoRico = featuresOf(statesWithPuertoRico, "states").find(({ id }) => id === "72");
    expect(puertoRico?.properties).toEqual({ name: "Puerto Rico" });
    expect(puertoRico && geoContains(puertoRico, [-66.1, 18.3])).toBe(true);
  });

  it("draws Puerto Rico in its Mercator inset alongside the Albers USA map", () => {
    const layout = compileGeoMap(
      {
        type: "map",
        geo: {
          features: statesWithPuertoRico,
          projection: "albersUsa",
          insets: [
            {
              id: "puerto-rico",
              label: "Puerto Rico",
              featureIds: ["72"],
              placement: "bottom-right",
              width: 120,
              projection: "mercator",
            },
          ],
        },
        data: [],
        encoding: {
          key: { field: "id", type: "nominal" },
          color: { field: "rate", type: "quantitative", title: "Rate (%)" },
        },
      },
      { width: 680, height: 460, dev: true },
    );
    const [main, inset] = layout.views ?? [];
    expect(main?.projectionContext.projection).toBe("albersUsa");
    expect(main?.features.map(({ id }) => id).sort()).toEqual(ids(usStates, "states").sort());
    expect(inset?.projectionContext.projection).toBe("mercator");
    expect(inset?.features).toMatchObject([{ id: "72", path: expect.stringMatching(/^M/) }]);
    expect(layout.warnings.map(({ code }) => code)).not.toContain("NULL_PROJECTION");
  });

  it.each([
    ["US states", usStates, "states"],
    ["world countries", worldCountries, "countries"],
    ["world land", worldLand, "land"],
  ] as const)("leaves every ring of the %s an area", (_name, topology, object) => {
    const collapsed = rings(topology, object).filter((ring) => distinctPoints(ring) < 3);
    expect(collapsed).toEqual([]);
  });

  it("keeps every country at 80% or more of its area, apart from dropped islands", () => {
    const original = featuresOf(worldAtlas as unknown as Topology, "countries");
    const reduced = new Map(featuresOf(worldCountries, "countries").map((c) => [nameOf(c), c]));
    const shrunk = original
      .filter((country) => reduced.has(nameOf(country)))
      .map((country) => {
        const kept = reduced.get(nameOf(country)) as GeoJSON.Feature;
        return [nameOf(country), squareDegrees(kept) / areaWithoutDroppedIslands(country)] as const;
      })
      .filter(([, share]) => share < 0.8);
    expect(shrunk).toEqual([]);
  });

  it("places Russia's symbol in Russia, across the 180th meridian from Alaska", () => {
    const russia = featuresOf(worldCountries, "countries").find((c) => nameOf(c) === "Russia");
    const { lon, lat } = centerOf(worldCountries, "countries", "Russia");
    expect(russia && geoContains(russia, [lon, lat])).toBe(true);
    expect(lon).toBeGreaterThan(0);
  });

  it("names the missing feature when a symbol has no shape", () => {
    expect(() => centerOf(usStates, "states", "Puerto Rico")).toThrow(
      'No feature in "states" is named "Puerto Rico".',
    );
  });
});
