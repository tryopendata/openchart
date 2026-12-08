/** Exercises the boundary guide's demos and loading recipes through the public map compiler. */
import { execFileSync } from "node:child_process";
import { countyPopulation } from "@datasets/county-population";
import { stateMedianHouseholdIncome } from "@datasets/state-median-household-income";
import { type DesignDiagnostic, isGeoMapSpec } from "@opendata-ai/openchart-core";
import { compileGeoMap, toMapTopology, validateSpec } from "@opendata-ai/openchart-engine";
import { feature } from "topojson-client";
import countiesAtlas from "us-atlas/counties-10m.json";
import statesAtlas from "us-atlas/states-10m.json";
import { describe, expect, it } from "vitest";
import guide from "../../content/docs/maps/boundaries.mdx?raw";
import { validateDemo } from "../../lib/demo/validate";
import type { DemoDef } from "../types";
import {
  countyBoundaries,
  mapSpec,
  namedBoundaries,
  nationBoundary,
  projectedBoundaries,
  stateBoundaries,
} from "./boundaries";
import { southeastStates } from "./geography";

const viewport = { width: 640, height: 400, dev: true };

function specOf(demo: DemoDef) {
  if (!isGeoMapSpec(demo.spec)) throw new Error(`Expected a map spec for ${demo.id}.`);
  return demo.spec;
}

function joinedValues(layout: ReturnType<typeof compileGeoMap>) {
  return layout.features
    .map(({ path, data }) => [String(data?.place), path ? data?.value : null])
    .sort(([a], [b]) => String(a).localeCompare(String(b)));
}

function expectedValues(values: Record<string, number>) {
  return Object.entries(values).sort(([a], [b]) => a.localeCompare(b));
}

function checkDemo(demo: DemoDef, values: Record<string, number>, title: string) {
  const diagnostics: DesignDiagnostic[] = [];
  const spec = specOf(demo);
  validateDemo(demo.id, spec);
  const layout = compileGeoMap(spec, {
    ...viewport,
    onDiagnostic: (item) => diagnostics.push(item),
  });
  expect(diagnostics.filter(({ severity }) => severity === "error")).toEqual([]);
  expect(layout.warnings.filter(({ code }) => code !== "WINDING_REPAIRED")).toEqual([]);
  expect(joinedValues(layout)).toEqual(expectedValues(values));
  expect(spec.data).toEqual(
    expect.arrayContaining(
      Object.entries(values).map(([place, value]) => expect.objectContaining({ place, value })),
    ),
  );
  expect(spec.chrome?.title).toBe(title);
}

describe("the boundary guide figures", () => {
  it("draws the nation outline with the population total and change", () => {
    const rows = countyPopulation.data;
    const population = rows.reduce((sum, { pop2024 }) => sum + pop2024, 0);
    const previous = rows.reduce((sum, { pop2020 }) => sum + pop2020, 0);
    expect(specOf(nationBoundary).geo.objectKey).toBe("nation");
    checkDemo(
      nationBoundary,
      { US: population },
      `The US added ${(population - previous).toLocaleString("en-US")} residents`,
    );
  });

  it("draws northern New England and identifies its least populous state", () => {
    const rows = countyPopulation.data;
    const sums = Object.fromEntries(
      ["23", "33", "50"].map((id) => [
        id,
        rows
          .filter(({ fips }) => fips.startsWith(id))
          .reduce((sum, { pop2024 }) => sum + pop2024, 0),
      ]),
    );
    expect(sums["50"]).toBeLessThan(sums["23"] ?? 0);
    expect(sums["50"]).toBeLessThan(sums["33"] ?? 0);
    expect(specOf(stateBoundaries).geo.objectKey).toBe("states");
    checkDemo(stateBoundaries, sums, "Vermont had the fewest residents shown");
  });

  it("draws Vermont's counties by FIPS code and identifies the most populous", () => {
    const rows = countyPopulation.data.filter(({ fips }) => fips.startsWith("50"));
    const largest = rows.reduce((a, b) => (a.pop2024 > b.pop2024 ? a : b));
    expect(specOf(countyBoundaries).geo.objectKey).toBe("counties");
    checkDemo(
      countyBoundaries,
      Object.fromEntries(rows.map(({ fips, pop2024 }) => [fips, pop2024])),
      `${largest.county} had the most residents`,
    );
  });

  it("joins Southeast incomes by state name and identifies the highest", () => {
    const names = [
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
    const rows = stateMedianHouseholdIncome.data.filter(({ state_name }) =>
      names.includes(state_name),
    );
    const highest = rows.reduce((a, b) => (a.income_2024 > b.income_2024 ? a : b));
    expect(specOf(namedBoundaries).geo.idField).toBe("name");
    checkDemo(
      namedBoundaries,
      Object.fromEntries(rows.map(({ state_name, income_2024 }) => [state_name, income_2024])),
      `${highest.state_name} had the highest income shown`,
    );
  });

  it("fits the pre-projected atlas as flat coordinates and joins every income row", () => {
    const rows = stateMedianHouseholdIncome.data;
    const lowest = rows.reduce((a, b) => (a.income_2024 < b.income_2024 ? a : b));
    expect(specOf(projectedBoundaries).geo.projection).toBe("identity");
    checkDemo(
      projectedBoundaries,
      Object.fromEntries(rows.map(({ state_name, income_2024 }) => [state_name, income_2024])),
      `Median income was lowest in ${lowest.state_name}`,
    );
  });
});

describe("the printed examples", () => {
  it.each(["states", "counties"])(
    "prints the documented sample from the %s atlas in Node",
    (name) => {
      const script = guide.match(/```js title="inspect-boundaries\.cjs"\n([\s\S]*?)\n```/)?.[1];
      const output = guide.match(/```text\n([\s\S]*?)\n```/)?.[1];
      if (!script || !output)
        throw new Error("The guide should contain the Node script and its output.");
      const documented = output.split("\n\n")[name === "states" ? 0 : 1];
      expect(
        execFileSync(
          process.execPath,
          ["-e", script, "inspect-boundaries.cjs", `us-atlas/${name}-10m.json`],
          { encoding: "utf8" },
        ).trim(),
      ).toBe(documented);
    },
  );

  const california = stateMedianHouseholdIncome.data.find(
    ({ state_name }) => state_name === "California",
  );
  if (!california) throw new Error("The income dataset needs California for the loading example.");
  const value = california.income_2024;

  it.each([
    ["bundler", statesAtlas],
    ["browser fetch", JSON.parse(JSON.stringify(statesAtlas))],
  ])("compiles the %s spec with an atlas JSON object", (_, boundaries) => {
    const spec = mapSpec(boundaries, [{ place: "06", value }], {
      objectKey: "states",
      projection: "albersUsa",
    });
    expect(compileGeoMap(spec, viewport).features.find(({ id }) => id === "06")).toMatchObject({
      name: "California",
      data: { place: "06", value },
      path: expect.stringMatching(/^M/),
    });
  });

  it("compiles a converted file or a GeoJSON source converted at load time", () => {
    const states = southeastStates.objects.states;
    if (states?.type !== "GeometryCollection") throw new Error("The example needs state shapes.");
    const geojson = feature(southeastStates, states);
    const rows = stateMedianHouseholdIncome.data
      .filter(({ state_name }) =>
        geojson.features.some(({ properties }) => properties?.name === state_name),
      )
      .map(({ state_name, income_2024 }) => ({ place: state_name, value: income_2024 }));
    const idField = "name";
    const topology = toMapTopology(
      { ...geojson, features: geojson.features.map(({ id: _id, ...region }) => region) },
      { idField },
    );
    const expected = Object.fromEntries(rows.map(({ place, value }) => [place, value]));

    for (const boundaries of [JSON.parse(JSON.stringify(southeastStates)), topology]) {
      const layout = compileGeoMap(mapSpec(boundaries, rows, { idField }), viewport);
      expect(layout.warnings).toEqual([]);
      expect(joinedValues(layout)).toEqual(expectedValues(expected));
    }
  });
});

describe("misconfigured boundary files", () => {
  const spec = specOf(namedBoundaries);

  it.each([
    [{ features: null }, "/geo/features", "MISSING_FIELD"],
    [{ features: "states-10m.json" }, "/geo/features", "INVALID_TYPE"],
    [{ features: { type: "Topology", objects: {}, arcs: [] } }, "/geo/features", "INVALID_TYPE"],
    [{ objectKey: "" }, "/geo/objectKey", "INVALID_VALUE"],
    [{ objectKey: 1 }, "/geo/objectKey", "INVALID_VALUE"],
    [{ projection: "albers" }, "/geo/projection", "INVALID_VALUE"],
    [{ rewind: "false" }, "/geo/rewind", "INVALID_TYPE"],
  ])("reports %j at %s", (change, path, code) => {
    expect(validateSpec({ ...spec, geo: { ...spec.geo, ...change } })).toMatchObject({
      valid: false,
      errors: [expect.objectContaining({ path, code })],
    });
  });

  it("reports the name of a missing topology object", () => {
    expect(() =>
      compileGeoMap({ ...spec, geo: { ...spec.geo, objectKey: "wards" } }, viewport),
    ).toThrow(
      expect.objectContaining({ code: "GEO_VIEW_OBJECT", context: { objectKey: "wards" } }),
    );
  });

  it("reports a dropped leading zero instead of matching California", () => {
    const spec = mapSpec(statesAtlas, [{ place: 6, value: 1 }], { projection: "albersUsa" });
    const layout = compileGeoMap(spec, viewport);
    expect(layout.features.find(({ id }) => id === "06")).toMatchObject({ data: null });
    expect(layout.warnings).toContainEqual(
      expect.objectContaining({
        code: "UNMATCHED_DATA_KEYS",
        context: { keys: ["6"] },
        message: expect.stringContaining("zero-padding"),
      }),
    );
  });

  it("reports a Connecticut planning region missing from the older county boundaries", () => {
    const counties = countiesAtlas.objects.counties;
    const features = {
      ...countiesAtlas,
      objects: {
        counties: {
          ...counties,
          geometries: counties.geometries.filter(({ id }) => id.startsWith("09")),
        },
      },
    };
    const row = countyPopulation.data.find(({ fips }) => fips === "09110");
    if (!row) throw new Error("The dataset needs the Capitol Planning Region.");
    const layout = compileGeoMap(
      mapSpec(features, [{ place: row.fips, value: row.pop2024 }], { projection: "albersUsa" }),
      viewport,
    );
    expect(layout.warnings).toContainEqual(
      expect.objectContaining({ code: "UNMATCHED_DATA_KEYS", context: { keys: [row.fips] } }),
    );
    expect(layout.features.filter(({ data }) => data !== null)).toEqual([]);
  });

  it.each([
    [nationBoundary, "United States of America", "UNMATCHED_DATA_KEYS"],
    [stateBoundaries, "", "MISSING_DATA_KEYS"],
    [stateBoundaries, undefined, "MISSING_DATA_KEYS"],
  ])("leaves the map unjoined for a mismatched input (%s, %s)", (demo, place, warning) => {
    const spec = specOf(demo);
    const layout = compileGeoMap(
      { ...spec, data: spec.data.map((row) => ({ ...row, place })) },
      viewport,
    );
    expect(layout.features.every(({ data, path }) => path && data === null)).toBe(true);
    expect(layout.warnings.map(({ code }) => code)).toEqual(
      expect.arrayContaining([warning, "UNMATCHED_FEATURES"]),
    );
  });
});
