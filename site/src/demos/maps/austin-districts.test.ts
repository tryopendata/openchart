/** Compiles the Austin district map against its committed boundaries and 311 rows, and checks the asset size and title numbers. */
import { statSync } from "node:fs";
import { join } from "node:path";
import { austin311ByDistrict } from "@datasets/austin-311-by-district";
import { isGeoMapSpec } from "@opendata-ai/openchart-core";
import { compileGeoMap } from "@opendata-ai/openchart-engine";
import { describe, expect, it } from "vitest";
import { validateDemo } from "../../lib/demo/validate";
import { austinDistrictMap } from "./austin-districts";

const DISTRICT_IDS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10"];
const ASSET_BUDGET_BYTES = 60 * 1024;

function compile() {
  const { id, spec } = austinDistrictMap;
  if (!isGeoMapSpec(spec)) throw new Error(`Demo "${id}" must be a map.`);
  validateDemo(id, spec);
  const errors: string[] = [];
  const layout = compileGeoMap(spec, {
    width: 375,
    height: 360,
    onDiagnostic: ({ severity, message }) => {
      if (severity === "error") errors.push(message);
    },
  });
  expect(errors).toEqual([]);
  return { spec, layout };
}

describe("the Austin council district map", () => {
  it("joins all 10 districts to a 311 row with nothing unmatched", () => {
    const { layout } = compile();
    expect(layout.features.map(({ id }) => id).sort()).toEqual([...DISTRICT_IDS].sort());
    expect(layout.features.filter(({ noData }) => noData)).toEqual([]);
    expect(layout.features.every(({ path }) => path)).toBe(true);
    expect(layout.warnings).toEqual([]);
  });

  it("uses an explicit conformal conic projection and labels each district with its number", () => {
    const { layout } = compile();
    expect(layout.views?.[0]?.projectionContext.projection).toBe("conicConformal");
    expect(layout.labels?.candidates.map(({ text }) => text).sort()).toEqual(
      [...DISTRICT_IDS].sort(),
    );
  });

  it("keeps the committed boundary asset within 60 KB", () => {
    const bytes = statSync(
      join(__dirname, "custom-boundaries", "austin-council-districts.topo.json"),
    ).size;
    expect(bytes).toBeLessThanOrEqual(ASSET_BUDGET_BYTES);
  });

  it("counts the 290,730 requests that fell in a district and leaves the rest out", () => {
    const total = austin311ByDistrict.data.reduce((sum, { requests }) => sum + requests, 0);
    expect(total).toBe(290_730);
    expect(austin311ByDistrict.data.map(({ district }) => district)).toEqual(DISTRICT_IDS);
    expect(austin311ByDistrict.unassigned).toBe(8202);
  });

  it("computes the title's lead and the subtitle's omitted count from the rows", () => {
    const { spec } = compile();
    const counts = Object.fromEntries(
      austin311ByDistrict.data.map(({ district, requests }) => [district, requests]),
    );
    const lead = (counts["9"] ?? 0) - (counts["1"] ?? 0);
    expect(spec.chrome?.title).toBe(
      `District 9 had the most 311 requests, ${lead.toLocaleString("en-US")} more than District 1`,
    );
    expect(lead).toBe(9049);
    expect(String(spec.chrome?.title).length).toBeLessThanOrEqual(90);
    expect(spec.chrome?.subtitle).toContain("8,202 requests with no district are left out");
  });
});
