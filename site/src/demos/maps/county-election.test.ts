/** The county election map: the vote snapshot's totals, its join to the atlas, and its title. */
import { countyPresidentialMargin2024 } from "@datasets/county-presidential-margin-2024";
import { type DesignDiagnostic, isGeoMapSpec } from "@opendata-ai/openchart-core";
import { compileGeoMap } from "@opendata-ai/openchart-engine";
import countyAtlas from "us-atlas/counties-10m.json";
import { describe, expect, it } from "vitest";
import { validateDemo } from "../../lib/demo/validate";
import { countyElectionMap } from "./county-election";

const VIEWPORT = { width: 680, height: 485, dev: true };
const rows = countyPresidentialMargin2024.data;
const LOUISIANA = "22";
const ALASKA = "02";

/** Certified 2024 popular vote (FEC), with Louisiana's certified counts taken out. */
const CERTIFIED_WITHOUT_LOUISIANA = {
  dem: 75_017_613 - 766_870,
  rep: 77_302_580 - 1_208_505,
};

const ATLAS_IDS = countyAtlas.objects.counties.geometries
  .map(({ id }) => id)
  .filter((id) => Number(id.slice(0, 2)) < 60);

function mapSpec() {
  const spec = countyElectionMap.spec;
  if (!isGeoMapSpec(spec)) throw new Error(`Expected a map spec for ${countyElectionMap.id}.`);
  return spec;
}

function compileMap() {
  const spec = mapSpec();
  validateDemo(countyElectionMap.id, spec);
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

describe("the 2024 county election snapshot", () => {
  it("totals within 1% of the certified two-party vote outside Louisiana", () => {
    const counted = rows.filter(({ fips }) => !fips.startsWith(LOUISIANA));
    const dem = counted.reduce((sum, row) => sum + row.dem, 0);
    const rep = counted.reduce((sum, row) => sum + row.rep, 0);
    expect(Math.abs(dem / CERTIFIED_WITHOUT_LOUISIANA.dem - 1)).toBeLessThan(0.01);
    expect(Math.abs(rep / CERTIFIED_WITHOUT_LOUISIANA.rep - 1)).toBeLessThan(0.01);
  });

  it("leaves out Alaska and holds one integer row per five-digit county", () => {
    expect(rows.filter(({ fips }) => fips.startsWith(ALASKA))).toEqual([]);
    expect(new Set(rows.map(({ fips }) => fips)).size).toBe(rows.length);
    for (const { fips, dem, rep } of rows) {
      expect(fips).toMatch(/^\d{5}$/);
      expect(Number.isInteger(dem) && Number.isInteger(rep)).toBe(true);
    }
  });
});

describe("maps/county-election-2024", () => {
  it("colors every county with returns and hatches Alaska and Kalawao", () => {
    const layout = compileMap();
    const colored = layout.features.filter(({ data }) => data).map(({ id }) => id);
    expect(colored.sort()).toEqual(rows.map(({ fips }) => fips).sort());
    const noData = layout.features.filter(({ noData }) => noData).map(({ id }) => String(id));
    const expectedNoData = ATLAS_IDS.filter((id) => id.startsWith(ALASKA) || id === "15005");
    expect(noData.sort()).toEqual(expectedNoData.sort());
    expect(layout.warnings.map(({ code }) => code)).toEqual(["UNMATCHED_FEATURES"]);
  });

  it("joins each county's margin as Harris minus Trump over their two-party votes", () => {
    const layout = compileMap();
    const cook = layout.features.find(({ id }) => id === "17031");
    const row = rows.find(({ fips }) => fips === "17031");
    if (!cook?.data || !row) throw new Error("Expected Cook County in the rows and the map.");
    expect(cook.data.margin).toBeCloseTo((row.dem - row.rep) / (row.dem + row.rep), 3);
    expect(cook.data.margin).toBeGreaterThan(0);
  });

  it("puts Harris leads in blue and Trump leads in red around a zero midpoint", () => {
    const layout = compileMap();
    const fillOf = (fips: string) => layout.features.find(({ id }) => id === fips)?.fill;
    // DC voted heavily for Harris; Roberts County, Texas, heavily for Trump.
    expect(fillOf("11001")).toBe("#2166ac");
    expect(fillOf("48393")).toBe("#b2182b");
    const legend = layout.continuousLegend;
    if (!legend) throw new Error("Expected a diverging color key.");
    expect(legend.ticks.find(({ value }) => value === 0)).toMatchObject({
      x: legend.bar.x + legend.bar.width / 2,
    });
  });

  it.each([
    { fips: "17031", region: "Cook", state: "Illinois", sign: "+" },
    { fips: "48393", region: "Roberts", state: "Texas", sign: "−" },
  ])("shows $region County's state and signed percent margin in the tooltip", (county) => {
    const tooltip = compileMap().tooltipDescriptors.get(county.fips);
    const row = rows.find(({ fips }) => fips === county.fips);
    if (!row) throw new Error(`Expected ${county.region} County in the rows.`);
    const percent = (Math.abs(row.dem - row.rep) / (row.dem + row.rep)) * 100;
    expect(tooltip?.fields.map(({ label, value }) => [label, value])).toEqual([
      ["Region", county.region],
      ["State", county.state],
      ["Harris minus Trump", `${county.sign}${percent.toFixed(1)}%`],
    ]);
  });

  it("titles the map with the count of counties Trump carried", () => {
    const carried = rows.filter(({ dem, rep }) => rep > dem).length;
    expect(carried).toBeGreaterThan(rows.length / 2);
    expect(mapSpec().chrome?.title).toBe(
      `Trump carried ${carried.toLocaleString("en-US")} of ${rows.length.toLocaleString("en-US")} counties`,
    );
  });
});
