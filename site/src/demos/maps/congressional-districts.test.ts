/**
 * The congressional district map: the ACS snapshot's rows, their join to the
 * 118th Congress boundary asset, the state-line mesh, the asset's size budget
 * and the title's finding.
 * @vitest-environment node
 */
import { statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  acsCongressionalDistrictIncome,
  type CongressionalDistrictIncomeRow,
} from "@datasets/acs-congressional-district-income";
import { type DesignDiagnostic, isGeoMapSpec } from "@opendata-ai/openchart-core";
import { compileGeoMap } from "@opendata-ai/openchart-engine";
import { describe, expect, it } from "vitest";
import { validateDemo } from "../../lib/demo/validate";
import { congressionalDistrictMap, districtLabel, incomeExtremes } from "./congressional-districts";
import { CONGRESSIONAL_DISTRICTS_BUDGET_BYTES } from "./custom-boundaries/congressional-districts-118";

const VIEWPORT = { width: 680, height: 485, dev: true };
const rows = acsCongressionalDistrictIncome.data;
const AT_LARGE_STATES = ["02", "10", "38", "46", "50", "56"];
const DC_DELEGATE = "1198";

function mapSpec() {
  const spec = congressionalDistrictMap.spec;
  if (!isGeoMapSpec(spec))
    throw new Error(`Expected a map spec for ${congressionalDistrictMap.id}.`);
  return spec;
}

function compileMap() {
  const spec = mapSpec();
  validateDemo(congressionalDistrictMap.id, spec);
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

const row = (geoid: string, state: string): CongressionalDistrictIncomeRow => ({
  geoid,
  name: `District ${geoid}`,
  state,
  income: 50_000,
});

describe("the ACS congressional district snapshot", () => {
  it("holds the 435 voting districts and DC, without Puerto Rico or undefined areas", () => {
    const geoids = rows.map(({ geoid }) => geoid);
    expect(new Set(geoids).size).toBe(436);
    expect(geoids).toContain(DC_DELEGATE);
    expect(geoids.filter((geoid) => geoid.startsWith("72") || geoid.endsWith("ZZ"))).toEqual([]);
    for (const { geoid, income } of rows) {
      expect(geoid).toMatch(/^\d{4}$/);
      expect(Number.isInteger(income) && income > 0).toBe(true);
    }
  });

  it("gives each of the six at-large states exactly one district, numbered 00", () => {
    for (const state of AT_LARGE_STATES) {
      expect(rows.filter(({ geoid }) => geoid.startsWith(state)).map(({ geoid }) => geoid)).toEqual(
        [`${state}00`],
      );
    }
  });
});

describe("maps/congressional-districts-income", () => {
  it("colors all 436 districts with no unmatched rows or no-data shapes", () => {
    const layout = compileMap();
    const drawn = layout.features.filter(({ path }) => path);
    expect(drawn.map(({ id }) => String(id)).sort()).toEqual(rows.map(({ geoid }) => geoid).sort());
    expect(drawn.filter(({ noData, data }) => noData || !data)).toEqual([]);
    expect(layout.warnings).toEqual([]);
  });

  it("draws the state borders as a detail layer from the same asset", () => {
    const layout = compileMap();
    const view = layout.views?.[0];
    expect(view?.projectionContext.projection).toBe("albersUsa");
    expect(view?.detailLayers.map(({ id, minZoom }) => ({ id, minZoom }))).toEqual([
      { id: "state-lines", minZoom: 1 },
    ]);
    const paths = view?.detailLayers[0]?.paths ?? [];
    expect(paths.length).toBeGreaterThan(50);
    for (const path of paths) expect(path).toMatch(/^M/);
  });

  it("spreads districts evenly over the income classes and names the district in the tooltip", () => {
    const layout = compileMap();
    // Equal-count classes: no class holds much more than its share, unlike equal-width bins,
    // which put most of these right-skewed incomes in the lowest one or two.
    const counts = new Map<string, number>();
    for (const { data, fill } of layout.features) {
      if (data) counts.set(String(fill), (counts.get(String(fill)) ?? 0) + 1);
    }
    expect(counts.size).toBeGreaterThanOrEqual(4);
    const largest = Math.max(...counts.values());
    expect(largest / rows.length).toBeLessThan(2 / counts.size);
    const bronx = rows.find(({ geoid }) => geoid === "3615");
    if (!bronx) throw new Error("Expected New York's 15th district in the rows.");
    const fields = layout.tooltipDescriptors.get("3615")?.fields ?? [];
    expect(fields).toContainEqual(
      expect.objectContaining({ label: "District", value: bronx.name }),
    );
    expect(fields).toContainEqual(
      expect.objectContaining({
        label: "Median household income",
        value: `$${bronx.income.toLocaleString("en-US")}`,
      }),
    );
  });

  it("keeps the committed boundary asset under its size budget", () => {
    const asset = fileURLToPath(
      new URL("./custom-boundaries/congressional-districts-118.topo.json", import.meta.url),
    );
    expect(statSync(asset).size).toBeLessThan(CONGRESSIONAL_DISTRICTS_BUDGET_BYTES);
  });

  it("titles the map with the lowest- and highest-income districts in the rows", () => {
    const sorted = [...rows].sort((a, b) => a.income - b.income);
    const lowest = sorted[0];
    const highest = sorted.at(-1);
    if (!lowest || !highest) throw new Error("Expected income rows.");
    expect([lowest.geoid, highest.geoid]).toEqual(["2802", "0617"]);
    const dollars = (value: number) => `$${value.toLocaleString("en-US")}`;
    const title = mapSpec().chrome?.title;
    expect(title).toBe(
      `Median income runs from ${dollars(lowest.income)} in Mississippi’s 2nd to ${dollars(highest.income)} in California’s 17th`,
    );
    expect(String(title).length).toBeLessThanOrEqual(90);
  });
});

describe("district labels and income extremes", () => {
  it.each([
    { geoid: "0617", state: "California", label: "California’s 17th" },
    { geoid: "2802", state: "Mississippi", label: "Mississippi’s 2nd" },
    { geoid: "3611", state: "New York", label: "New York’s 11th" },
    { geoid: "4823", state: "Texas", label: "Texas’s 23rd" },
    { geoid: "5600", state: "Wyoming", label: "Wyoming’s at-large district" },
    { geoid: "1198", state: "District of Columbia", label: "the District of Columbia" },
  ])("names $geoid as $label", ({ geoid, state, label }) => {
    expect(districtLabel(row(geoid, state))).toBe(label);
  });

  it("keeps the first district when two tie and rejects an empty table", () => {
    const tied = [row("0101", "Alabama"), row("0102", "Alabama")];
    expect(incomeExtremes(tied)).toEqual({ lowest: tied[0], highest: tied[0] });
    expect(() => incomeExtremes([])).toThrow("needs at least one income row");
  });
});
