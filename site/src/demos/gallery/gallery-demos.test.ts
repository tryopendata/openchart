/**
 * The gallery's own demos: each validates and cites the tier-1 dataset it
 * draws, and each title says what that dataset's rows say. The facts are
 * recomputed here from the raw rows, not through the helpers the demos use, so
 * a helper's mistake cannot pass its own check.
 */
import { cdcFertilityByState } from "@datasets/cdc-fertility-by-state";
import { countryIndicators } from "@datasets/country-indicators";
import { electricityMixMatrix } from "@datasets/electricity-mix-matrix";
import { irsStateMigration } from "@datasets/irs-state-migration";
import { stateMedianHouseholdIncome } from "@datasets/state-median-household-income";
import { teacherSalaryByState } from "@datasets/teacher-salary-by-state";
import { usEnergyFlow2024 } from "@datasets/us-energy-flow-2024";
import { usInflation } from "@datasets/us-inflation";
import { usStateUnemployment } from "@datasets/us-state-unemployment";
import { isGeoMapSpec } from "@opendata-ai/openchart-core";
import { compileGeoMap } from "@opendata-ai/openchart-engine";
import { validateDemo } from "../../lib/demo/validate";
import { FIPS_BY_STATE } from "../maps/state-fips";
import { allDemos, getDemo } from "../registry";
import { sourceOf } from "../source";

const titleOf = (id: string) =>
  (getDemo(id).spec as { chrome?: { title?: string } }).chrome?.title ?? "";
const galleryDemos = allDemos().filter((demo) => demo.id.startsWith("gallery/"));

/** A source's share in a year, straight from the matrix's rows. */
const share = (source: string, year: string) =>
  electricityMixMatrix.data.find((row) => row.source === source && row.year === year)?.share ?? NaN;
/** The 50 states' rates, DC left out. */
const states = Object.entries(usStateUnemployment.data).filter(([state]) => state !== "DC");
/** The Census Bureau's West region. */
const WEST = ["AK", "AZ", "CA", "CO", "HI", "ID", "MT", "NV", "NM", "OR", "UT", "WA", "WY"];

describe("the gallery's own demos", () => {
  it.each(galleryDemos.map((demo) => [demo.id, demo]))("%s has a valid spec", (id, demo) => {
    expect(() => validateDemo(id, demo.spec)).not.toThrow();
  });

  it("each cite a tier-1 dataset, maps with their atlas", () => {
    const tier1 = [
      cdcFertilityByState,
      countryIndicators,
      electricityMixMatrix,
      irsStateMigration,
      stateMedianHouseholdIncome,
      teacherSalaryByState,
      usEnergyFlow2024,
      usInflation,
      usStateUnemployment,
    ].map((dataset) => sourceOf(dataset).label);
    const uncited = galleryDemos.filter(
      (demo) => !tier1.some((label) => demo.source.label.startsWith(label)),
    );
    expect(uncited.map((demo) => demo.id)).toEqual([]);
  });
});

function compileGalleryMap(id: string) {
  const { spec, height } = getDemo(id);
  if (!isGeoMapSpec(spec)) throw new Error(`${id} must be a map.`);
  const errors: string[] = [];
  const layout = compileGeoMap(spec, {
    width: 720,
    height: height ?? 400,
    dev: true,
    onDiagnostic: ({ code, message, severity }) => {
      if (severity === "error") errors.push(`${code}: ${message}`);
    },
  });
  expect(errors).toEqual([]);
  expect(layout.warnings).toEqual([]);
  return { spec, layout };
}

describe("the gallery's new maps", () => {
  it("shows the lowest median household income on a continuous ramp", () => {
    const id = "gallery/household-income-ramp";
    const { spec, layout } = compileGalleryMap(id);
    const rows = stateMedianHouseholdIncome.data;
    const minimum = Math.min(...rows.map((row) => row.income_2024));
    const lowest = rows.filter((row) => row.income_2024 === minimum);
    expect(lowest.map((row) => row.state_name)).toEqual(["Mississippi"]);
    expect(titleOf(id)).toBe("Mississippi had the lowest median household income");
    expect(spec.encoding.color?.scale?.type).toBe("linear");
    expect(layout.continuousLegend?.mode).toBe("gradient");
    expect(
      Object.fromEntries(layout.features.map((mark) => [mark.name, mark.data?.income_2024])),
    ).toEqual(Object.fromEntries(rows.map((row) => [row.state_name, row.income_2024])));
  });

  it("centers teacher pay colors on the US average and counts states below it", () => {
    const id = "gallery/teacher-pay-midpoint";
    const { spec, layout } = compileGalleryMap(id);
    const rows = teacherSalaryByState.data;
    const national = rows.find((row) => row.state === "United States");
    if (!national) throw new Error("Expected a US average in the teacher salary dataset.");
    const regional = rows.filter((row) => row.state !== "United States");
    const below = regional.filter(
      (row) => row.state !== "District of Columbia" && row.salary_2021_22 < national.salary_2021_22,
    );
    expect(titleOf(id)).toBe(`Teacher pay was below the US average in ${below.length} states`);
    expect(spec.encoding.color?.scale?.domainMid).toBe(national.salary_2021_22);
    expect(layout.continuousLegend?.mode).toBe("gradient");
    expect(layout.continuousLegend?.ticks.map((tick) => tick.value)).toContain(
      national.salary_2021_22,
    );
    expect(
      Object.fromEntries(layout.features.map((mark) => [mark.name, mark.data?.salary_2021_22])),
    ).toEqual(Object.fromEntries(regional.map((row) => [row.state, row.salary_2021_22])));
  });

  it("puts live birth counts on spikes and sums California and Texas in the title", () => {
    const id = "gallery/state-birth-spikes";
    const { spec, layout } = compileGalleryMap(id);
    const ranked = cdcFertilityByState.data.toSorted((a, b) => b.births_2024 - a.births_2024);
    const leaders = ranked.slice(0, 2);
    expect(leaders.map((row) => row.state)).toEqual(["CA", "TX"]);
    const combined = leaders.reduce((total, row) => total + row.births_2024, 0);
    expect(titleOf(id)).toBe(
      `California and Texas recorded ${combined.toLocaleString("en-US")} births combined`,
    );
    expect(spec.points?.shape).toBe("spike");
    const marks = layout.pointMarks.map(({ data, shape }) => [data.id, data.births, shape]);
    expect(marks).toEqual(
      ranked.map((row) => [FIPS_BY_STATE[row.state], row.births_2024, "spike"]),
    );
    expect(layout.pointSizeLegend?.shape).toBe("spike");
  });

  it("anchors net migration gains to states and counts those over 100,000", () => {
    const id = "gallery/state-migration-gains";
    const { spec, layout } = compileGalleryMap(id);
    const rows = irsStateMigration.data;
    expect(rows.filter((row) => row.net_2022_23 > 100_000).map((row) => row.state)).toEqual([
      "FL",
      "TX",
    ]);
    expect(titleOf(id)).toBe("Two states gained over 100,000 in net migration");
    expect(spec.points?.feature).toEqual({ field: "id", type: "nominal" });
    expect(spec.points).not.toHaveProperty("longitude");
    expect(spec.points).not.toHaveProperty("latitude");
    const gains = rows.filter((row) => row.net_2022_23 > 0);
    expect(
      Object.fromEntries(
        layout.pointMarks.map(({ data, shape }) => [data.state, [data.gain, shape]]),
      ),
    ).toEqual(Object.fromEntries(gains.map((row) => [row.state, [row.net_2022_23, "circle"]])));
    expect(layout.pointMarks.filter(({ r }) => r < 3).map(({ key, r }) => ({ key, r }))).toEqual(
      [],
    );
  });
});

describe("the gallery's titles state what the rows show", () => {
  it("nuclear made more than wind and solar together in 2023", () => {
    expect(titleOf("gallery/electricity-waffle")).toBe(
      "Nuclear generated more than wind and solar together in 2023",
    );
    expect(share("Nuclear", "2023")).toBeGreaterThan(
      share("Wind", "2023") + share("Solar", "2023"),
    );
  });

  it("wind and solar's combined share more than doubled", () => {
    expect(titleOf("gallery/electricity-share-columns")).toBe(
      "Wind and solar's share of generation from six sources more than doubled, 2016 to 2023",
    );
    expect(share("Wind", "2023") + share("Solar", "2023")).toBeGreaterThan(
      2 * (share("Wind", "2016") + share("Solar", "2016")),
    );
  });

  it("only gas, wind and solar gained share", () => {
    expect(titleOf("gallery/electricity-facets")).toBe(
      "Of six sources, only gas, wind and solar gained share from 2016 to 2023",
    );
    const sources = [...new Set(electricityMixMatrix.data.map((row) => row.source))];
    expect(sources.filter((source) => share(source, "2023") > share(source, "2016"))).toEqual([
      "Gas",
      "Wind",
      "Solar",
    ]);
  });

  it("gas gained the most share, 8.7 points", () => {
    expect(titleOf("gallery/electricity-change-table")).toBe(
      "Gas gained the most share of generation from six sources, 8.7 points from 2016 to 2023",
    );
    const sources = [...new Set(electricityMixMatrix.data.map((row) => row.source))];
    const gains = sources.map((source) => share(source, "2023") - share(source, "2016"));
    expect(Math.max(...gains)).toBeCloseTo(8.7);
    expect(share("Gas", "2023") - share("Gas", "2016")).toBeCloseTo(8.7);
  });

  it("inflation was above 2% in every quarter from mid-2021, and not just before", () => {
    expect(titleOf("gallery/inflation-reference")).toBe(
      "US inflation was above 2% in every quarter from mid-2021 through 2024",
    );
    const fromMid2021 = usInflation.data.filter((row) => row.date >= "2021-04-01");
    expect(fromMid2021.at(-1)?.date).toBe("2024-10-01");
    expect(fromMid2021.every((row) => row.rate > 2)).toBe(true);
    expect(usInflation.data.find((row) => row.date === "2021-01-01")?.rate).toBeLessThanOrEqual(2);
  });

  it("inflation fell in seven of the nine quarters after its 2022 peak", () => {
    expect(titleOf("gallery/inflation-columns")).toBe(
      "US inflation fell in seven of the nine quarters after its 2022 peak",
    );
    const rates: number[] = usInflation.data.map((row) => row.rate);
    const peak = rates.indexOf(Math.max(...rates));
    expect(usInflation.data[peak]?.date.startsWith("2022")).toBe(true);
    const after = rates.slice(peak + 1);
    expect(after).toHaveLength(9);
    expect(after.filter((rate, index) => rate < (rates[peak + index] ?? 0))).toHaveLength(7);
  });

  it("counts the states, DC left out, by the thresholds the titles name", () => {
    expect(titleOf("gallery/unemployment-histogram")).toBe(
      "Unemployment was under 4% in 22 of the 50 states",
    );
    expect(states).toHaveLength(50);
    expect(states.filter(([, rate]) => rate < 4)).toHaveLength(22);

    expect(titleOf("gallery/unemployment-beeswarm")).toBe(
      "Unemployment was 5% or more in seven states and DC",
    );
    expect(states.filter(([, rate]) => rate >= 5)).toHaveLength(7);
    expect(usStateUnemployment.data.DC).toBeGreaterThanOrEqual(5);

    expect(titleOf("gallery/unemployment-tiles")).toBe("Unemployment was below 3% in five states");
    expect(states.filter(([, rate]) => rate < 3)).toHaveLength(5);
  });

  it("four of the seven states above 5% are in the West", () => {
    expect(titleOf("gallery/unemployment-choropleth")).toBe(
      "Four of the seven states with unemployment above 5% are in the West",
    );
    const above = states.filter(([, rate]) => rate > 5).map(([state]) => state);
    expect(above).toHaveLength(7);
    expect(above.filter((state) => WEST.includes(state))).toHaveLength(4);
  });

  it("names Japan, the longest-lived of the 12", () => {
    expect(titleOf("gallery/country-table")).toBe(
      "Japan has the longest life expectancy of these 12 countries, at 83.6 years",
    );
    const longest = countryIndicators.data.reduce((a, b) =>
      b.lifeExpectancy > a.lifeExpectancy ? b : a,
    );
    expect([longest.country, longest.lifeExpectancy, countryIndicators.data.length]).toEqual([
      "Japan",
      83.6,
      12,
    ]);
  });

  it("petroleum and natural gas supplied 74% of the energy", () => {
    expect(titleOf("gallery/energy-sources-donut")).toBe(
      "Petroleum and natural gas supplied 74% of the energy the US used in 2024",
    );
    const targets = new Set<string>(usEnergyFlow2024.data.map((link) => link.target));
    const fuelLinks = usEnergyFlow2024.data.filter((link) => !targets.has(link.source));
    const total = fuelLinks.reduce((sum, link) => sum + link.value, 0);
    const oilAndGas = fuelLinks
      .filter((link) => link.source === "Petroleum" || link.source === "Natural gas")
      .reduce((sum, link) => sum + link.value, 0);
    expect(Math.round((oilAndGas / total) * 100)).toBe(74);
  });

  it("transportation turned the least of its energy into energy services, 21%", () => {
    expect(titleOf("gallery/energy-services-by-sector")).toBe(
      "Transportation turned 21% of its energy into energy services, the least of four sectors",
    );
    const sectors = ["Residential", "Commercial", "Industrial", "Transportation"];
    const out = (sector: string, target: string) =>
      usEnergyFlow2024.data.find((link) => link.source === sector && link.target === target)
        ?.value ?? NaN;
    const useful = sectors.map(
      (sector) =>
        out(sector, "Energy services") /
        (out(sector, "Energy services") + out(sector, "Rejected energy")),
    );
    expect(Math.min(...useful)).toBe(useful[3]);
    expect(Math.round((useful[3] ?? 0) * 100)).toBe(21);
  });
});
