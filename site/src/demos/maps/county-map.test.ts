/** The county guide's specs, joins, labels and findings through the public map compiler. */
import { countyPopulation } from "@datasets/county-population";
import { type DesignDiagnostic, isGeoMapSpec } from "@opendata-ai/openchart-core";
import { compileGeoMap, validateSpec } from "@opendata-ai/openchart-engine";
import countyAtlas from "us-atlas/counties-10m.json";
import { describe, expect, it } from "vitest";
import { validateDemo } from "../../lib/demo/validate";
import type { DemoDef } from "../types";
import {
  bayAreaCountyMap,
  bayAreaPopulationMap,
  boroughMap,
  georgiaCountyMap,
  nationalCountyMap,
} from "./county-map";

const VIEWPORT = { width: 680, height: 485, dev: true };
const BOROUGH_IDS = ["36005", "36047", "36061", "36081", "36085"];
const BAY_IDS = ["06001", "06013", "06041", "06055", "06075", "06081", "06085", "06095", "06097"];
const NATIONAL_IDS = countyAtlas.objects.counties.geometries
  .map(({ id }) => id)
  .filter((id) => Number(id.slice(0, 2)) < 60);
const GEORGIA_IDS = NATIONAL_IDS.filter((id) => id.startsWith("13"));
const UNMATCHED_ROWS = [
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
const NO_DATA_FEATURES = [
  "02261",
  "09001",
  "09003",
  "09005",
  "09007",
  "09009",
  "09011",
  "09013",
  "09015",
];

function mapSpec(demo: DemoDef) {
  if (!isGeoMapSpec(demo.spec)) throw new Error(`Expected a map spec for ${demo.id}.`);
  return demo.spec;
}

function compileDemo(demo: DemoDef) {
  const spec = mapSpec(demo);
  validateDemo(demo.id, spec);
  const errors: DesignDiagnostic[] = [];
  const layout = compileGeoMap(spec, {
    ...VIEWPORT,
    onDiagnostic: (diagnostic) => {
      if (diagnostic.severity === "error") errors.push(diagnostic);
    },
  });
  expect(errors).toEqual([]);
  return layout;
}

const rowsFor = (ids: string[]) => {
  const keys = new Set(ids);
  return countyPopulation.data.filter(({ fips }) => keys.has(fips));
};

describe("the county guide demos", () => {
  it.each([
    { demo: nationalCountyMap, ids: NATIONAL_IDS },
    { demo: georgiaCountyMap, ids: GEORGIA_IDS },
    { demo: boroughMap, ids: BOROUGH_IDS },
    { demo: bayAreaCountyMap, ids: BAY_IDS },
  ])("$demo.id draws the exact places and rates from the Census rows", ({ demo, ids }) => {
    const layout = compileDemo(demo);
    expect(
      layout.features
        .filter(({ path }) => path)
        .map(({ id }) => id)
        .sort(),
    ).toEqual([...ids].sort());
    const joined = layout.features
      .flatMap(({ data }) => (data ? [{ fips: data.fips, change: data.change }] : []))
      .sort((a, b) => String(a.fips).localeCompare(String(b.fips)));
    const expected = rowsFor(ids).map(({ fips, pop2020, pop2024 }) => ({
      fips,
      change: (pop2024 - pop2020) / pop2020,
    }));
    expect(joined).toEqual(expected);
    expect(layout.warnings.map(({ code }) => code)).toEqual(
      demo.id === nationalCountyMap.id ? ["UNMATCHED_DATA_KEYS", "UNMATCHED_FEATURES"] : [],
    );
  });

  it("draws state lines and centers the national color key on zero", () => {
    const layout = compileDemo(nationalCountyMap);
    expect(layout.views?.[0]).toMatchObject({
      projectionContext: { projection: "albersUsa" },
      detailLayers: [{ id: "state-lines", minZoom: 1, paths: [expect.stringMatching(/^M/)] }],
    });
    const legend = layout.continuousLegend;
    if (!legend) throw new Error("Expected a diverging color key.");
    expect(legend.ticks.find(({ value }) => value === 0)).toMatchObject({
      x: legend.bar.x + legend.bar.width / 2,
    });
  });

  it("reports the unmatched keys quoted in the guide and hatches their old shapes", () => {
    const layout = compileDemo(nationalCountyMap);
    expect(layout.warnings).toContainEqual({
      code: "UNMATCHED_DATA_KEYS",
      message:
        "11 data row(s) matched no geo feature. Keys: 02063, 02066, 09110, 09120, 09130 (and 6 more). Expected format matches feature IDs like: 04015, 22105, 16063.",
      context: { keys: UNMATCHED_ROWS },
    });
    const hatched = layout.features.filter(
      ({ noData, pattern, data }) => noData && pattern && !data,
    );
    expect(hatched.map(({ id }) => id).sort()).toEqual(NO_DATA_FEATURES);
    expect(layout.continuousLegend?.noData).toMatchObject({ label: "No data" });
  });

  it("compiles the guide's Georgia filter against the installed atlas", () => {
    const georgia = {
      ...countyAtlas,
      objects: {
        counties: {
          ...countyAtlas.objects.counties,
          geometries: countyAtlas.objects.counties.geometries.filter(({ id }) =>
            id.startsWith("13"),
          ),
        },
      },
    };
    const spec = mapSpec(georgiaCountyMap);
    const geo = { ...spec.geo, features: georgia };
    const layout = compileGeoMap({ ...spec, geo }, VIEWPORT);
    expect(layout.views?.[0]?.projectionContext.projection).toBe("conicEqualArea");
    expect(layout.features.map(({ id, data }) => [id, data?.fips]).sort()).toEqual(
      [...GEORGIA_IDS].sort().map((id) => [id, id]),
    );
    const inferred = compileGeoMap({ ...spec, geo: { ...geo, projection: undefined } }, VIEWPORT);
    expect(inferred.views?.[0]?.projectionContext.projection).toBe("equalEarth");
  });

  it("joins a spreadsheet-stripped FIPS code after padding it to five digits", () => {
    const spec = mapSpec(nationalCountyMap);
    const row = spec.data.find(({ fips }) => fips === "06037");
    if (!row) throw new Error("Expected Los Angeles County in the published rows.");
    const code = Number(row.fips);
    const stripped = compileGeoMap({ ...spec, data: [{ ...row, fips: code }] }, VIEWPORT);
    expect(stripped.features.find(({ id }) => id === "06037")).toMatchObject({
      noData: true,
      data: null,
    });
    const padded = compileGeoMap(
      { ...spec, data: [{ ...row, fips: String(code).padStart(5, "0") }] },
      VIEWPORT,
    );
    expect(padded.features.find(({ id }) => id === "06037")).toMatchObject({ data: row });
  });

  it("shows the city names from data and the metro names from topology", () => {
    const city = compileDemo(boroughMap);
    const metro = compileDemo(bayAreaCountyMap);
    expect(city.labels?.candidates.map(({ text }) => text).sort()).toEqual([
      "Bronx",
      "Brooklyn",
      "Manhattan",
      "Queens",
      "Staten Island",
    ]);
    expect(metro.labels?.candidates.map(({ text }) => text).sort()).toEqual(
      countyAtlas.objects.counties.geometries
        .filter(({ id }) => BAY_IDS.includes(id))
        .map(({ properties }) => properties.name)
        .sort(),
    );
  });

  it("draws one circle at each Bay Area county and sizes it by population", () => {
    const layout = compileDemo(bayAreaPopulationMap);
    const rows = rowsFor(BAY_IDS).sort((a, b) => a.pop2024 - b.pop2024);
    const marks = [...layout.pointMarks].sort((a, b) => a.r - b.r);
    expect(layout.warnings).toEqual([]);
    expect(marks.map(({ data, shape }) => ({ ...data, shape }))).toEqual(
      rows.map(({ fips, county, pop2024 }) => ({ fips, county, pop2024, shape: "circle" })),
    );
    for (const { cx, cy, data } of marks) {
      const county = layout.features.find(({ id }) => id === data.fips);
      if (!county) throw new Error(`No shape for ${data.fips}.`);
      const { x, y, width, height } = county.bounds;
      expect(cx).toBeGreaterThan(x);
      expect(cx).toBeLessThan(x + width);
      expect(cy).toBeGreaterThan(y);
      expect(cy).toBeLessThan(y + height);
    }
  });

  it("rejects coordinates alongside a county anchor and reports unmatched point keys", () => {
    const spec = mapSpec(bayAreaPopulationMap);
    const points = spec.points;
    if (!points) throw new Error("Expected a Bay Area point layer.");
    expect(
      validateSpec({
        ...spec,
        points: { ...points, longitude: { field: "lon", type: "quantitative" } },
      }),
    ).toMatchObject({
      valid: false,
      errors: [expect.objectContaining({ path: "/points/feature", code: "INVALID_VALUE" })],
    });
    const data = points.data.map((row) => (row.fips === "06085" ? { ...row, fips: "6085" } : row));
    const layout = compileGeoMap({ ...spec, points: { ...points, data } }, VIEWPORT);
    expect(layout.warnings).toEqual([
      expect.objectContaining({ code: "UNMATCHED_POINT_KEYS", context: { keys: ["6085"] } }),
    ]);
    expect(layout.pointMarks.map(({ data }) => data.fips).sort()).toEqual(
      BAY_IDS.filter((id) => id !== "06085"),
    );
  });
});

describe("the county guide's graphic titles", () => {
  it.each([
    { demo: nationalCountyMap, ids: NATIONAL_IDS },
    { demo: georgiaCountyMap, ids: GEORGIA_IDS },
    { demo: boroughMap, ids: BOROUGH_IDS },
    { demo: bayAreaCountyMap, ids: BAY_IDS },
    { demo: bayAreaPopulationMap, ids: BAY_IDS },
  ])("$demo.id states a finding supported by the published rows", ({ demo, ids }) => {
    const rows = rowsFor(ids);
    const title = mapSpec(demo).chrome?.title;
    const growing = rows.filter(({ pop2020, pop2024 }) => pop2024 > pop2020);
    const shrinking = rows.filter(({ pop2020, pop2024 }) => pop2024 < pop2020);
    if (demo.id === nationalCountyMap.id) {
      expect(title).toBe(
        `Population grew in ${growing.length.toLocaleString("en-US")} mapped counties`,
      );
    } else if (demo.id === georgiaCountyMap.id) {
      expect(title).toBe(
        `Population grew in ${growing.length} of Georgia’s ${rows.length} counties`,
      );
    } else if (demo.id === boroughMap.id) {
      expect(growing.map(({ fips }) => fips)).toEqual(["36085"]);
      expect(title).toBe("Staten Island was the only borough to grow");
    } else if (demo.id === bayAreaCountyMap.id) {
      expect(title).toBe(
        `Population fell in ${shrinking.length} of ${rows.length} Bay Area counties`,
      );
    } else {
      const [largest] = [...rows].sort((a, b) => b.pop2024 - a.pop2024);
      expect(title).toBe(`${largest?.county} had the most residents in the Bay Area`);
    }
  });
});
