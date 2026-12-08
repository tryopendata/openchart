/** The symbol map demos place the published rows on regions and illustrate each shape encoding. */
import { stateEconomies } from "@datasets/state-economies";
import { stateMedianHouseholdIncome } from "@datasets/state-median-household-income";
import { statePopulationChange } from "@datasets/state-population-change";
import { isGeoMapSpec } from "@opendata-ai/openchart-core";
import { compileGeoMap } from "@opendata-ai/openchart-engine";
import { describe, expect, it } from "vitest";
import { validateDemo } from "../../lib/demo/validate";
import type { DemoDef } from "../types";
import {
  basicSymbolMap,
  categoricalSymbolMap,
  coloredSymbolMap,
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
  it("uses squares and a square size key for household income in the ten Southeast states", () => {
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
    const rows = stateMedianHouseholdIncome.data.filter(({ state_name }) =>
      southeast.includes(state_name),
    );
    const highest = rows.reduce((a, b) => (a.income_2024 > b.income_2024 ? a : b));
    expect(spec.chrome?.title).toBe(
      `${highest.state_name} led these ${rows.length} states in median household income`,
    );
    expect(points.shape).toBe("square");
    expect(layout.pointSizeLegend?.shape).toBe("square");
    expect(
      Object.fromEntries(
        layout.pointMarks.map(({ key, shape, data }) => [key, [shape, data.income_2024]]),
      ),
    ).toEqual(
      Object.fromEntries(
        rows.map(({ state_name, income_2024 }) => [state_name, ["square", income_2024]]),
      ),
    );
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

  it("uses spike height for income in all states and DC, where Northeast circles would overlap", () => {
    const { spec, points, layout } = compileDemo(spikeSymbolMap);
    const rows = stateMedianHouseholdIncome.data;
    const overThreshold = rows.filter(({ income_2024 }) => income_2024 > 100_000);
    expect(overThreshold.some(({ state_name }) => state_name === "District of Columbia")).toBe(
      true,
    );
    expect(spec.chrome?.title).toBe(
      `Median household income topped $100,000 in ${overThreshold.length - 1} states and DC`,
    );
    expect(points.shape).toBe("spike");
    expect(layout.pointSizeLegend?.shape).toBe("spike");
    const maxIncome = Math.max(...rows.map(({ income_2024 }) => income_2024));
    expect(
      Object.fromEntries(
        layout.pointMarks.map(({ key, shape, data }) => [key, [shape, data.income_2024]]),
      ),
    ).toEqual(
      Object.fromEntries(
        rows.map(({ state_name, income_2024 }) => [state_name, ["spike", income_2024]]),
      ),
    );
    for (const { height, data } of layout.pointMarks) {
      expect(height).toBeCloseTo((60 * Number(data.income_2024)) / maxIncome);
    }
  });

  it("would overlap Massachusetts and Rhode Island with circle sizing", () => {
    const { spec, points } = compileDemo(spikeSymbolMap);
    const circles = compileGeoMap(
      {
        ...spec,
        points: {
          ...points,
          shape: "circle",
          size: { field: "income_2024", type: "quantitative" },
        },
      },
      {
        width: spikeSymbolMap.width ?? 720,
        height: spikeSymbolMap.height ?? 400,
      },
    );
    const massachusetts = circles.pointMarks.find(({ key }) => key === "Massachusetts");
    const rhodeIsland = circles.pointMarks.find(({ key }) => key === "Rhode Island");
    if (!massachusetts || !rhodeIsland) throw new Error("The Northeast points did not draw.");
    const distance = Math.hypot(
      massachusetts.cx - rhodeIsland.cx,
      massachusetts.cy - rhodeIsland.cy,
    );
    expect(distance).toBeLessThan(massachusetts.r + rhodeIsland.r);
  });
});
