/** Compiles the power plant map against the snapshot and checks its title, threshold and fuel groups. */
import { eiaPowerPlants } from "@datasets/eia-power-plants";
import { isGeoMapSpec } from "@opendata-ai/openchart-core";
import { compileGeoMap } from "@opendata-ai/openchart-engine";
import { describe, expect, it } from "vitest";
import { validateDemo } from "../../lib/demo/validate";
import { FUEL_ORDER, MIN_PLANT_MW, powerPlantMap } from "./power-plants";

const plants = eiaPowerPlants.data;

function compile(width: number) {
  const { id, spec } = powerPlantMap;
  if (!isGeoMapSpec(spec)) throw new Error(`Demo "${id}" must be a map.`);
  validateDemo(id, spec);
  const errors: string[] = [];
  const layout = compileGeoMap(spec, {
    width,
    height: 440,
    onDiagnostic: ({ severity, message }) => {
      if (severity === "error") errors.push(message);
    },
  });
  expect(errors).toEqual([]);
  return layout;
}

describe("power plant snapshot", () => {
  it("keeps between 1,000 and 2,000 plants, all at or above the stated threshold", () => {
    expect(plants.length).toBeGreaterThanOrEqual(1000);
    expect(plants.length).toBeLessThanOrEqual(2000);
    expect(plants.filter(({ mw }) => mw < MIN_PLANT_MW)).toEqual([]);
    expect(powerPlantMap.spec.chrome?.subtitle).toContain(`${MIN_PLANT_MW} MW or more`);
  });

  it("has unique plant ids and only known fuel groups", () => {
    expect(new Set(plants.map(({ id }) => id)).size).toBe(plants.length);
    expect(plants.filter(({ fuel }) => !FUEL_ORDER.includes(fuel))).toEqual([]);
  });
});

describe("power plant map", () => {
  it.each([720, 375])("places every plant at %ipx wide without warnings", (width) => {
    const layout = compile(width);
    expect(layout.warnings).toEqual([]);
    expect(layout.pointMarks).toHaveLength(plants.length);
  });

  it("states the fuel with the most plants in its title, from the rows", () => {
    const counts = new Map<string, number>();
    for (const { fuel } of plants) counts.set(fuel, (counts.get(fuel) ?? 0) + 1);
    const [fuel, count] = [...counts].reduce((a, b) => (b[1] > a[1] ? b : a));
    const title = `${fuel} fuels ${count.toLocaleString("en-US")} of the ${plants.length.toLocaleString("en-US")} largest US power plants`;
    expect(powerPlantMap.spec.chrome?.title).toBe(title);
    expect(title.length).toBeLessThanOrEqual(90);
  });

  it("colors by fuel and carries no shape channel", () => {
    const { spec } = powerPlantMap;
    if (!isGeoMapSpec(spec) || !spec.points) throw new Error("Expected a points layer.");
    expect(spec.points.color).toMatchObject({ field: "fuel" });
    expect(spec.points.shape).toBeUndefined();
  });
});
