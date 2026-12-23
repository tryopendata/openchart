/** Compiles the symbol demos and the map chooser fragments against published data and atlas shapes. */
import { countyPopulation } from "@datasets/county-population";
import { insuredUnemployment2020 } from "@datasets/insured-unemployment-2020";
import { populationByCountry } from "@datasets/population";
import { stateEconomies } from "@datasets/state-economies";
import { stateMedianHouseholdIncome } from "@datasets/state-median-household-income";
import { statePopulationChange } from "@datasets/state-population-change";
import { usStateUnemployment } from "@datasets/us-state-unemployment";
import { usgsEarthquakes202601 } from "@datasets/usgs-earthquakes-2026-01";
import { type DataRow, isGeoMapSpec } from "@opendata-ai/openchart-core";
import { compileGeoMap, compileTileMap, validateSpec } from "@opendata-ai/openchart-engine";
import { describe, expect, it } from "vitest";
import chooseAMap from "../../content/docs/maps/choose-a-map.mdx?raw";
import symbolMapPage from "../../content/docs/maps/symbol-map.mdx?raw";
import { validateDemo } from "../../lib/demo/validate";
import type { DemoDef } from "../types";
import { projectedBoundaries } from "./boundaries";
import { basicChoropleth, worldChoropleth } from "./choropleth";
import { boroughMap, georgiaCountyMap, nationalCountyMap } from "./county-map";
import { asiaCountries, eastAsiaGeoJson, statesWithPuertoRico, usStates } from "./geography";
import { FIPS_BY_STATE } from "./state-fips";
import {
  basicSymbolMap,
  categoricalSymbolMap,
  coloredSymbolMap,
  earthquakeSymbolMap,
  spikeSymbolMap,
  squareSymbolMap,
  symbolsOverChoropleth,
  worldSymbolMap,
} from "./symbol-map";

const demos = [
  basicSymbolMap,
  coloredSymbolMap,
  worldSymbolMap,
  symbolsOverChoropleth,
  squareSymbolMap,
  categoricalSymbolMap,
  spikeSymbolMap,
];

function compileDemo({ id, spec, width = 720, height = 400 }: DemoDef) {
  if (!isGeoMapSpec(spec) || !spec.points) throw new Error(`Demo "${id}" needs a points layer.`);
  validateDemo(id, spec);
  const errors: string[] = [];
  const layout = compileGeoMap(spec, {
    width,
    height,
    onDiagnostic: ({ severity, message }) => {
      if (severity === "error") errors.push(message);
    },
  });
  expect(errors).toEqual([]);
  expect(layout.warnings).toEqual([]);
  return { spec, points: spec.points, layout };
}

describe("feature placement", () => {
  it.each(demos)("$id places its point rows on regions without coordinates", (demo) => {
    const { spec, points, layout } = compileDemo(demo);
    expect(points.longitude).toBeUndefined();
    expect(points.latitude).toBeUndefined();
    const field = points.feature?.field;
    if (!field) throw new Error(`Demo "${demo.id}" needs a feature join field.`);
    const joinedIds = layout.pointMarks.map((mark) => String(mark.data[field])).sort();
    expect(joinedIds).toEqual(points.data.map((row) => String(row[field])).sort());
    const features = new Map(
      layout.features.map(({ id, name, bounds }) => [
        spec.geo.idField === "name" ? name : String(id),
        bounds,
      ]),
    );
    const outside = layout.pointMarks.filter(({ cx, cy, data }) => {
      const bounds = features.get(String(data[field]));
      return (
        !bounds ||
        cx < bounds.x ||
        cy < bounds.y ||
        cx > bounds.x + bounds.width ||
        cy > bounds.y + bounds.height
      );
    });
    expect(outside.map(({ key }) => key)).toEqual([]);
  });

  it("compares California's and Texas's GDP in the basic demo", () => {
    const { spec, layout } = compileDemo(basicSymbolMap);
    const california = stateEconomies.data.find(({ label }) => label === "CA");
    const texas = stateEconomies.data.find(({ label }) => label === "TX");
    expect(spec.chrome?.title).toBe("California's economy is half again the size of Texas's");
    expect(california?.gdp).toBeCloseTo(1.5 * (texas?.gdp ?? NaN));
    expect(Object.fromEntries(layout.pointMarks.map(({ key, data }) => [key, data.gdp]))).toEqual(
      Object.fromEntries(stateEconomies.data.map(({ label, gdp }) => [label, gdp])),
    );
  });
});

describe("point shapes", () => {
  it("uses squares and a square size key for the ten Southeast population totals", () => {
    const { spec, points, layout } = compileDemo(squareSymbolMap);
    const southeast = [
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
    const totals = southeast.map(
      (state) =>
        [
          state,
          countyPopulation.data
            .filter((row) => row.state === state)
            .reduce((total, row) => total + row.pop2024, 0),
        ] as const,
    );
    const largest = totals.reduce((a, b) => (a[1] > b[1] ? a : b));
    expect(spec.chrome?.title).toBe(`${largest[0]} was the most populous state shown`);
    expect(points.size?.field).toBe("pop2024");
    expect(layout.pointSizeLegend?.shape).toBe("square");
    expect(
      Object.fromEntries(
        layout.pointMarks.map(({ key, shape, data }) => [key, [shape, data.pop2024]]),
      ),
    ).toEqual(Object.fromEntries(totals.map(([state, total]) => [state, ["square", total]])));
  });

  it("uses one shape per direction of population change and keys both categories", () => {
    const { spec, points, layout } = compileDemo(categoricalSymbolMap);
    const rows = statePopulationChange.data;
    const losses = rows.filter(({ change }) => change < 0);
    expect(spec.chrome?.title).toBe(
      `Population fell in ${losses.length} of the ${rows.length} states shown`,
    );
    expect(points.shape).toMatchObject({ field: "direction", type: "nominal" });
    expect(
      layout.pointCategoricalLegend?.entries.map(({ label, shape }) => [label, shape]),
    ).toEqual([
      ["Growth", "circle"],
      ["Decline", "diamond"],
    ]);
    expect(
      Object.fromEntries(
        layout.pointMarks.map(({ key, shape, data }) => [key, [shape, data.change]]),
      ),
    ).toEqual(
      Object.fromEntries(
        rows.map(({ state, change }) => [state, [change < 0 ? "diamond" : "circle", change]]),
      ),
    );
  });

  it("sizes county spikes by population and accounts for the newer Census boundaries", () => {
    const { spec, layout } = compileDemo(spikeSymbolMap);
    const excluded = [
      "02063",
      "02066",
      "09110",
      "09120",
      "09130",
      "09140",
      "09150",
      "09160",
      "09170",
      "09180",
      "09190",
    ];
    const drawn = new Set(layout.pointMarks.map(({ key }) => key));
    const missing = countyPopulation.data.filter(({ fips }) => !drawn.has(fips));
    expect(missing.map(({ fips }) => fips)).toEqual(excluded);
    const rows = countyPopulation.data.filter(({ fips }) => !excluded.includes(fips));
    const largest = rows.reduce((a, b) => (a.pop2024 > b.pop2024 ? a : b));
    expect(spec.chrome?.title).toBe(`${largest.county} had the most residents`);
    expect(layout.pointSizeLegend?.shape).toBe("spike");
    expect(
      Object.fromEntries(
        layout.pointMarks.map(({ key, shape, data }) => [key, [shape, data.county, data.pop2024]]),
      ),
    ).toEqual(
      Object.fromEntries(
        rows.map(({ fips, county, pop2024 }) => [fips, ["spike", county, pop2024]]),
      ),
    );
    for (const { height, data } of layout.pointMarks) {
      expect(height).toBeCloseTo((60 * Number(data.pop2024)) / largest.pop2024);
    }
  });

  it("would overlap Manhattan and Brooklyn with the default circle scale", () => {
    const { spec, points } = compileDemo(spikeSymbolMap);
    const circles = compileGeoMap(
      {
        ...spec,
        points: { ...points, shape: "circle", size: { field: "pop2024", type: "quantitative" } },
      },
      { width: spikeSymbolMap.width ?? 720, height: spikeSymbolMap.height ?? 400 },
    );
    const manhattan = circles.pointMarks.find(({ key }) => key === "36061");
    const brooklyn = circles.pointMarks.find(({ key }) => key === "36047");
    if (!manhattan || !brooklyn) throw new Error("The New York City points did not draw.");
    expect(Math.hypot(manhattan.cx - brooklyn.cx, manhattan.cy - brooklyn.cy)).toBeLessThan(
      manhattan.r + brooklyn.r,
    );
  });
});

describe("coordinates", () => {
  it("places the January earthquakes and sizes circle area by relative wave amplitude", () => {
    const { spec, points, layout } = compileDemo(earthquakeSymbolMap);
    const quakes = usgsEarthquakes202601.data;
    const largest = Math.max(...quakes.map(({ mag }) => mag));
    expect(spec.chrome?.title).toBe(`The largest earthquake shown was magnitude ${largest}`);
    expect(points.feature).toBeUndefined();
    expect(points.longitude?.field).toBe("lon");
    expect(points.latitude?.field).toBe("lat");
    expect(
      Object.fromEntries(
        layout.pointMarks.map(({ key, data, shape }) => [
          key,
          [data.lon, data.lat, data.mag, shape],
        ]),
      ),
    ).toEqual(
      Object.fromEntries(quakes.map(({ id, lon, lat, mag }) => [id, [lon, lat, mag, "circle"]])),
    );
    expect(layout.pointSizeLegend?.title).toBe("Relative wave amplitude");
    for (const { r, data } of layout.pointMarks) {
      expect((r / 16) ** 2).toBeCloseTo(10 ** (Number(data.mag) - largest), 10);
    }
  });

  // A field is missing only when it is absent: a number is a wrong type and an empty
  // name an invalid value.
  it.each([
    [{ longitude: undefined }, [["/points/longitude", "MISSING_FIELD"]]],
    [{ longitude: { type: "quantitative" } }, [["/points/longitude/field", "MISSING_FIELD"]]],
    [
      { latitude: { field: "", type: "quantitative" } },
      [["/points/latitude/field", "INVALID_VALUE"]],
    ],
    [
      { longitude: { field: 12, type: "quantitative" } },
      [["/points/longitude/field", "INVALID_TYPE"]],
    ],
    // A channel written without its type is missing that too.
    [
      { latitude: { field: "" } },
      [
        ["/points/latitude/field", "INVALID_VALUE"],
        ["/points/latitude/type", "MISSING_FIELD"],
      ],
    ],
    [
      { longitude: { field: 12 } },
      [
        ["/points/longitude/field", "INVALID_TYPE"],
        ["/points/longitude/type", "MISSING_FIELD"],
      ],
    ],
    [{ feature: { field: "id" } }, [["/points/feature", "INVALID_VALUE"]]],
  ])("reports %j at its paths", (invalid, expected) => {
    const { spec, points } = compileDemo(earthquakeSymbolMap);
    const result = validateSpec({ ...spec, points: { ...points, ...invalid } });
    expect(result.valid).toBe(false);
    expect(result.errors.map(({ path, code }) => [path, code])).toEqual(expected);
  });
});

describe("other symbol map findings", () => {
  it("compares Florida and New York in the GDP and population layers", () => {
    const { spec, layout } = compileDemo(coloredSymbolMap);
    const florida = stateEconomies.data.find(({ label }) => label === "FL");
    const newYork = stateEconomies.data.find(({ label }) => label === "NY");
    if (!florida || !newYork)
      throw new Error("Florida and New York are missing from the GDP rows.");
    expect(florida.pop).toBeGreaterThan(newYork.pop);
    expect(florida.gdp).toBeLessThan(newYork.gdp);
    expect(spec.chrome?.title).toBe("Florida has more people than New York and a smaller economy");
    expect(
      Object.fromEntries(layout.pointMarks.map(({ key, data }) => [key, [data.gdp, data.pop]])),
    ).toEqual(
      Object.fromEntries(stateEconomies.data.map(({ label, gdp, pop }) => [label, [gdp, pop]])),
    );
  });

  it("shows India and China above 1.4 billion residents", () => {
    const { spec, layout } = compileDemo(worldSymbolMap);
    expect(
      populationByCountry.data
        .filter(({ population }) => population > 1_400_000_000)
        .map(({ country }) => country),
    ).toEqual(["India", "China"]);
    expect(spec.chrome?.title).toBe("India and China each hold more than 1.4 billion people");
    expect(
      Object.fromEntries(layout.pointMarks.map(({ key, data }) => [key, data.population])),
    ).toEqual(
      Object.fromEntries(
        populationByCountry.data.map(({ country, population }) => [country, population]),
      ),
    );
  });

  it("shows unemployment above 4% in eight of the ten largest state economies", () => {
    const { spec, layout } = compileDemo(symbolsOverChoropleth);
    const statewideRates: Readonly<Record<string, number>> = usStateUnemployment.data;
    const rows = stateEconomies.data.map(({ label, gdp }) => [label, gdp, statewideRates[label]]);
    expect(rows.filter(([, , rate]) => Number(rate) > 4).map(([label]) => label)).toEqual([
      "CA",
      "TX",
      "NY",
      "FL",
      "IL",
      "PA",
      "NJ",
      "WA",
    ]);
    expect(spec.chrome?.title).toBe(
      "Eight of the ten largest state economies have unemployment above 4%",
    );
    const rates = new Map(layout.features.map(({ id, data }) => [String(id), data?.rate]));
    expect(
      layout.pointMarks.map(({ key, data }) => [key, data.gdp, rates.get(String(data.id))]).sort(),
    ).toEqual(rows.sort());
  });
});

function jsonFragments(page: string) {
  return new Map(
    Array.from(
      page.matchAll(/\x60{3}json title="([^"]+)"\n([\s\S]*?)\n\x60{3}/g),
      ([, title, json]) => {
        if (!title || !json) throw new Error("Each map fragment needs a title and a JSON body.");
        return [title, JSON.parse(json)];
      },
    ),
  );
}

const fragments = jsonFragments(chooseAMap);

function mapFixture({ spec }: DemoDef) {
  if (!isGeoMapSpec(spec)) throw new Error("Expected map geography and rows.");
  return spec;
}

const states = mapFixture(basicChoropleth);
const world = mapFixture(worldChoropleth);
const coordinates = mapFixture(earthquakeSymbolMap);
const squares = mapFixture(squareSymbolMap);
const national = mapFixture(nationalCountyMap);
const georgia = mapFixture(georgiaCountyMap);
const boroughs = mapFixture(boroughMap);
const projected = mapFixture(projectedBoundaries);

const transplantNames = eastAsiaGeoJson.features.map((feature) => ({
  ...feature,
  properties: { ...feature.properties, precinct: feature.id, shapeID: feature.id },
}));

const weekRows = insuredUnemployment2020.data.map(({ code, week, rate }) => ({
  state: FIPS_BY_STATE[code],
  week,
  rate,
}));

const fragmentCases = [
  { name: "state-rates", features: states.geo.features, data: states.data, match: "06" },
  {
    name: "event-coordinates",
    features: coordinates.geo.features,
    pointRows: coordinates.points?.data,
    match: "us7000rm3k",
  },
  {
    name: "state-totals",
    features: squares.geo.features,
    pointRows: squares.points?.data,
    match: "Florida",
  },
  { name: "us-counties", features: national.geo.features, data: national.data, match: "06037" },
  { name: "one-state", features: georgia.geo.features, data: georgia.data, match: "13121" },
  { name: "metro-counties", features: boroughs.geo.features, data: boroughs.data, match: "36061" },
  {
    name: "city-areas",
    features: { type: "FeatureCollection", features: transplantNames },
    data: [{ precinct: "392", rate: usStateUnemployment.data.CA }],
    match: "392",
  },
  { name: "world-countries", features: world.geo.features, data: world.data, match: "392" },
  { name: "world-region", features: asiaCountries, data: world.data, match: "392" },
  {
    name: "provinces",
    features: { type: "FeatureCollection", features: transplantNames },
    data: [{ province_id: "392", rate: usStateUnemployment.data.CA }],
    match: "392",
  },
  { name: "territory-inset", features: statesWithPuertoRico, data: states.data, match: "06" },
  { name: "weekly-rates", features: usStates, data: weekRows, match: "06" },
  {
    name: "flat-coordinates",
    features: projected.geo.features,
    data: stateMedianHouseholdIncome.data.map(({ state_name, income_2024 }) => ({
      place: state_name,
      income_2024,
    })),
    match: "06",
  },
];

function compileFragment(name: string, features: unknown, rows: DataRow[], pointRows?: DataRow[]) {
  const fragment = fragments.get(name);
  const spec = {
    type: "map",
    encoding: name === "territory-inset" ? states.encoding : {},
    ...fragment,
    geo: { features, ...fragment.geo },
    data: rows,
    ...(pointRows && { points: { data: pointRows, ...fragment.points } }),
  };
  validateDemo(name, spec);
  const diagnostics: string[] = [];
  const layout = compileGeoMap(spec, {
    width: 720,
    height: 460,
    onDiagnostic: ({ severity, message }) => {
      if (severity === "error") diagnostics.push(message);
    },
  });
  expect(diagnostics).toEqual([]);
  return layout;
}

describe("the map chooser's printed fragments", () => {
  it.each(fragmentCases)("$name compiles with the supplied shapes and rows", (fixture) => {
    const { name, features, data = [], pointRows, match } = fixture;
    const layout = compileFragment(name, features, data, pointRows);
    if (pointRows) {
      const point = pointRows.find((row) => Object.values(row).includes(match));
      expect(point).toBeDefined();
      expect(layout.pointMarks.map((mark) => mark.data)).toContainEqual(point);
      return;
    }
    expect(layout.features.find(({ id }) => String(id) === match)?.data).toBeDefined();
    if (name === "territory-inset") {
      expect(
        layout.views
          ?.find(({ viewId }) => viewId === "puerto-rico")
          ?.features.map(({ id }) => String(id)),
      ).toEqual(["72"]);
    }
  });

  it("equal-tiles compiles row values into a tile for each postal code", () => {
    const data = Object.entries(usStateUnemployment.data).map(([state, rate]) => ({ state, rate }));
    const spec = { ...fragments.get("equal-tiles"), data };
    validateDemo("equal-tiles", spec);
    const { tiles } = compileTileMap(spec, { width: 720, height: 520 });
    expect(Object.fromEntries(tiles.map(({ stateCode, value }) => [stateCode, value]))).toEqual(
      usStateUnemployment.data,
    );
  });
});

it("rejects the chart form on the symbol map page and suggests the corrected layer", () => {
  const page = jsonFragments(symbolMapPage);
  const { geo } = mapFixture(basicSymbolMap);
  const data = [{ lon: -100, lat: 40, amplitudeRatio: 3 }];
  const withLayer = (title: string) => {
    const { points } = page.get(title);
    return { type: "map", geo, data: [], encoding: {}, points: { data, ...points } };
  };
  const { errors } = validateSpec(withLayer("invalid-nested-points"));
  expect(errors.map(({ path }) => path)).toEqual(["/points/encoding"]);
  const paste = errors[0]?.suggestion?.split("set on points: ")[1];
  expect(JSON.parse(`{${paste}}`)).toEqual(page.get("corrected-points").points);
  expect(validateSpec(withLayer("corrected-points")).errors).toEqual([]);
});
