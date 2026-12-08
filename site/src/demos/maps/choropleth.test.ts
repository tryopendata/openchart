/**
 * The choropleth page's examples compile through the public map API. Their
 * titles are checked against the published rows for the features they draw.
 */
import { stateMedianHouseholdIncome } from "@datasets/state-median-household-income";
import { statePopulationChange } from "@datasets/state-population-change";
import { worldGdp } from "@datasets/world-gdp";
import { type DesignDiagnostic, isGeoMapSpec } from "@opendata-ai/openchart-core";
import { compileGeoMap, validateSpec } from "@opendata-ai/openchart-engine";
import { describe, expect, it } from "vitest";
import { validateDemo } from "../../lib/demo/validate";
import type { DemoDef } from "../types";
import {
  configuredProjectionChoropleth,
  geoJsonChoropleth,
  inferredProjectionChoropleth,
  linearChoropleth,
  logChoropleth,
  midpointChoropleth,
} from "./choropleth";
import { eastAsiaGeoJson } from "./geography";

const VIEWPORT = { width: 680, height: 440, dev: true };
const NEW_DEMOS = [
  inferredProjectionChoropleth,
  configuredProjectionChoropleth,
  geoJsonChoropleth,
  linearChoropleth,
  logChoropleth,
  midpointChoropleth,
];
const EXPECTED_WARNINGS = ["PROJECTION_INFERRED", "UNMATCHED_FEATURES", "WINDING_REPAIRED"];

function mapSpec(demo: DemoDef) {
  if (!isGeoMapSpec(demo.spec)) throw new Error(`Expected a map spec for ${demo.id}.`);
  return demo.spec;
}

const projectedNames = (demo: DemoDef) =>
  compileGeoMap(demo.spec, VIEWPORT)
    .features.filter(({ data }) => data !== null)
    .map(({ name }) => name);

describe("the new choropleth page demos", () => {
  it.each(NEW_DEMOS)("$id validates and projects every joined row", (demo) => {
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
    expect(layout.warnings.filter(({ code }) => !EXPECTED_WARNINGS.includes(code))).toEqual([]);
    const joined = layout.features.filter(({ path, data }) => path && data !== null);
    expect(joined.map(({ data }) => data)).toEqual(expect.arrayContaining(spec.data));
    expect(joined.map(({ data }) => data)).toHaveLength(spec.data.length);
  });

  it("infers conicEqualArea for Asia and accepts an explicit rotation and parallels", () => {
    const inferred = mapSpec(inferredProjectionChoropleth);
    expect(inferred.geo.projection).toBeUndefined();
    const automatic = compileGeoMap(inferred, VIEWPORT);
    expect(automatic.warnings).toContainEqual(
      expect.objectContaining({
        code: "PROJECTION_INFERRED",
        message: expect.stringContaining("conicEqualArea"),
      }),
    );

    const configured = mapSpec(configuredProjectionChoropleth);
    expect(configured.geo.projection).toEqual({
      type: "conicEqualArea",
      rotate: [-105, 0],
      parallels: [10, 40],
    });
    const manual = compileGeoMap(configured, VIEWPORT);
    expect(manual.warnings.map(({ code }) => code)).not.toContain("PROJECTION_INFERRED");
    expect(manual.features.map(({ id }) => id)).toEqual(automatic.features.map(({ id }) => id));
    expect(manual.borders.outlinePath).not.toBe(automatic.borders.outlinePath);
  });

  it("joins the East Asia rows to a GeoJSON FeatureCollection by feature id", () => {
    const spec = mapSpec(geoJsonChoropleth);
    expect(spec.geo.features).toMatchObject({ type: "FeatureCollection" });
    expect(projectedNames(geoJsonChoropleth).sort()).toEqual(["China", "Japan", "South Korea"]);
  });

  it("repairs reversed GeoJSON rings by default", () => {
    const spec = mapSpec(geoJsonChoropleth);
    const features = eastAsiaGeoJson.features.map((place) => {
      const { geometry } = place;
      if (place.id !== "158" || geometry.type !== "Polygon") return place;
      return {
        ...place,
        geometry: {
          ...geometry,
          coordinates: geometry.coordinates.map((ring) => [...ring].reverse()),
        },
      };
    });
    const normal = compileGeoMap(spec, VIEWPORT);
    const repaired = compileGeoMap(
      {
        ...spec,
        geo: { ...spec.geo, features: { ...eastAsiaGeoJson, features } },
      },
      VIEWPORT,
    );
    expect(repaired.warnings.map(({ code }) => code)).toContain("WINDING_REPAIRED");
    expect(repaired.features.map(({ bounds }) => bounds)).toEqual(
      normal.features.map(({ bounds }) => bounds),
    );
  });

  it.each([
    [linearChoropleth, "linear"],
    [logChoropleth, "log"],
    [midpointChoropleth, "linear"],
  ])("shows a gradient key for the $1 scale", (demo, type) => {
    expect(mapSpec(demo).encoding.color?.scale?.type).toBe(type);
    expect(compileGeoMap(demo.spec, VIEWPORT).continuousLegend?.mode).toBe("gradient");
  });

  it("labels zero on the diverging ramp between losses and gains", () => {
    const spec = mapSpec(midpointChoropleth);
    expect(spec.encoding.color?.scale).toMatchObject({ scheme: "redBlue", domainMid: 0 });
    const legend = compileGeoMap(spec, VIEWPORT).continuousLegend;
    if (!legend) throw new Error("Expected a color key for the diverging ramp.");
    expect(legend.ticks.find(({ value }) => value === 0)).toMatchObject({
      label: "0",
      x: legend.bar.x + legend.bar.width / 2,
    });
  });
});

describe("the choropleth titles match the published rows", () => {
  it("ranks Japan and South Korea first and second and Pakistan last in the Asian view", () => {
    const ids = ["156", "356", "360", "392", "410", "586", "608", "704", "764"];
    const rows = worldGdp.data.filter(({ id }) => ids.includes(id)).sort((a, b) => b.gdp - a.gdp);
    expect(rows.slice(0, 2).map(({ id }) => id)).toEqual(["392", "410"]);
    expect(rows.at(-1)?.id).toBe("586");
    expect(mapSpec(inferredProjectionChoropleth).chrome?.title).toBe(
      "Japan and South Korea led in GDP per person",
    );
    expect(mapSpec(configuredProjectionChoropleth).chrome?.title).toBe(
      "Pakistan had the lowest GDP per person shown",
    );
  });

  it("finds the value for China in the East Asian rows", () => {
    const rows = worldGdp.data.filter(({ id }) => ["156", "392", "410"].includes(id));
    const lowest = Math.min(...rows.map(({ gdp }) => gdp));
    expect(rows.find(({ gdp }) => gdp === lowest)).toEqual({ id: "156", gdp: 12720 });
    expect(mapSpec(geoJsonChoropleth).chrome?.title).toBe("China's GDP per person was $12,720");
  });

  it("names Virginia as the Southeast state with the highest 2024 median income", () => {
    const names = projectedNames(linearChoropleth);
    const rows = stateMedianHouseholdIncome.data.filter(({ state_name }) =>
      names.includes(state_name),
    );
    const highest = Math.max(...rows.map(({ income_2024 }) => income_2024));
    expect(
      rows.filter(({ income_2024 }) => income_2024 === highest).map(({ state_name }) => state_name),
    ).toEqual(["Virginia"]);
    expect(mapSpec(linearChoropleth).chrome?.title).toBe("Virginia had the highest income shown");
  });

  it("counts ten countries with GDP per capita below $10,000", () => {
    const values = worldGdp.data.map(({ gdp }) => gdp);
    expect(values.filter((gdp) => gdp < 10_000)).toHaveLength(10);
    expect(Math.min(...values)).toBeGreaterThan(0);
    expect(mapSpec(logChoropleth).chrome?.title).toBe(
      "GDP per person was below $10,000 in 10 countries",
    );
  });

  it("finds a population decline in one of the five Southeast states shown", () => {
    const names = projectedNames(midpointChoropleth);
    const rows = statePopulationChange.data.filter(({ state }) => names.includes(state));
    expect(rows.map(({ state }) => state)).toEqual([
      "Florida",
      "South Carolina",
      "North Carolina",
      "Georgia",
      "West Virginia",
    ]);
    expect(rows.filter(({ change }) => change < 0).map(({ state }) => state)).toEqual([
      "West Virginia",
    ]);
    expect(mapSpec(midpointChoropleth).chrome?.title).toBe(
      "Population fell in 1 of 5 states with data",
    );
  });
});

describe("invalid inputs to the new choropleth examples", () => {
  it.each([
    [{ projection: "lambert" }, "/geo/projection", "INVALID_VALUE"],
    [{ projection: {} }, "/geo/projection/type", "MISSING_FIELD"],
    [
      { projection: { type: "conicEqualArea", rotate: [0] } },
      "/geo/projection/rotate",
      "INVALID_VALUE",
    ],
    [
      { projection: { type: "conicEqualArea", parallels: [0, 90] } },
      "/geo/projection/parallels",
      "INVALID_VALUE",
    ],
    [{ features: { type: "FeatureCollection", features: {} } }, "/geo/features", "INVALID_TYPE"],
    [{ rewind: "false" }, "/geo/rewind", "INVALID_TYPE"],
  ])("reports %j at %s", (geo, path, code) => {
    const spec = mapSpec(geoJsonChoropleth);
    expect(validateSpec({ ...spec, geo: { ...spec.geo, ...geo } })).toMatchObject({
      valid: false,
      errors: [expect.objectContaining({ path, code })],
    });
  });

  it.each([
    [{ type: "ordinal" }, "type", "INVALID_VALUE"],
    [{ type: "log", domainMin: 0 }, "type", "INVALID_VALUE"],
    [{ type: "linear", scheme: "redBlue", domainMid: "0" }, "domainMid", "INVALID_TYPE"],
    [
      { type: "linear", scheme: "redBlue", domainMid: 0, domain: [0, 3] },
      "domainMid",
      "INVALID_VALUE",
    ],
    [{ type: "threshold", scheme: "redBlue", domainMid: 0 }, "domainMid", "INVALID_VALUE"],
  ])("reports %j at the color scale's %s", (scale, field, code) => {
    const spec = mapSpec(logChoropleth);
    const encoding = { ...spec.encoding, color: { ...spec.encoding.color, scale } };
    expect(validateSpec({ ...spec, encoding })).toMatchObject({
      valid: false,
      errors: [expect.objectContaining({ path: `/encoding/color/scale/${field}`, code })],
    });
  });

  it.each([0, -1])("rejects %s as a GDP value on a log scale", (gdp) => {
    const spec = mapSpec(logChoropleth);
    const rows = spec.data.map((row) => (row.id === "356" ? { ...row, gdp } : row));
    expect(validateSpec({ ...spec, data: rows })).toMatchObject({
      valid: false,
      errors: [
        expect.objectContaining({ path: "/encoding/color/scale/type", code: "INVALID_VALUE" }),
      ],
    });
  });
});
