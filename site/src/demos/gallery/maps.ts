/**
 * The gallery's maps of the state unemployment rates (`us-state-unemployment`):
 * a choropleth in two bands, above 5% and at or below it, on the US atlas, and
 * a tile map with one equal tile per state and DC. Ported from the Ladle maps,
 * and sankey and tile map galleries, on this tier-1 dataset.
 * The income and teacher pay maps compare states on continuous ramps.
 */
import { stateMedianHouseholdIncome } from "@datasets/state-median-household-income";
import { teacherSalaryByState } from "@datasets/teacher-salary-by-state";
import { usStateUnemployment } from "@datasets/us-state-unemployment";
import { usStates } from "../maps/geography";
import { sourceWithGeography } from "../maps/sources";
import { rowsByFips } from "../maps/state-fips";
import { sourceOf } from "../source";
import { WARM } from "../the-spec/shared";
import { defineDemo } from "../types";
import { countWord, statesWhere, UNEMPLOYMENT_MEASURE } from "./shared";

const ABOVE = 5;
const LOW = 3;
/** The four states the choropleth's title names, all in the Census Bureau's West region. */
export const WEST_ABOVE = ["CA", "NV", "OR", "WA"] as const;

const BAND = { above: `Above ${ABOVE}%`, below: `${ABOVE}% or less` } as const;
/**
 * A pale gray for the states at or under 5%, so the seven above carry the map.
 * Mid-light, so the state borders still read on the dark page.
 */
const PALE = "#cdd3d9";

export const unemploymentChoropleth = defineDemo({
  id: "gallery/unemployment-choropleth",
  title: "States with unemployment above 5%",
  source: sourceWithGeography(usStateUnemployment, "us"),
  caption: "The West is the Census Bureau's region of 13 states from the Rockies to the Pacific.",
  height: 460,
  spec: {
    type: "map",
    geo: { features: usStates, projection: "albersUsa" },
    data: rowsByFips(usStateUnemployment.data, "rate").map((row) => ({
      ...row,
      band: Number(row.rate) > ABOVE ? BAND.above : BAND.below,
    })),
    encoding: {
      key: { field: "id", type: "nominal" },
      color: {
        field: "band",
        type: "nominal",
        scale: { domain: [BAND.above, BAND.below], range: [WARM, PALE] },
        title: "Unemployment rate",
      },
    },
    chrome: {
      title:
        `${countWord(WEST_ABOVE.length)} of the ${countWord(statesWhere((rate) => rate > ABOVE))} states with unemployment above ${ABOVE}% are in the West`.replace(
          /^\w/,
          (first) => first.toUpperCase(),
        ),
      subtitle: UNEMPLOYMENT_MEASURE,
    },
  },
});

export const unemploymentTiles = defineDemo({
  id: "gallery/unemployment-tiles",
  title: "State unemployment rates on a tile grid",
  source: sourceOf(usStateUnemployment),
  height: 520,
  spec: {
    type: "tilemap",
    data: { ...usStateUnemployment.data },
    palette: "blue",
    valueFormat: ".1f",
    chrome: {
      title: `Unemployment was below ${LOW}% in ${countWord(statesWhere((rate) => rate < LOW))} states`,
      subtitle: `Each tile is one state or DC. ${UNEMPLOYMENT_MEASURE}`,
    },
  },
});

const lowestIncome = stateMedianHouseholdIncome.data.reduce((lowest, row) =>
  row.income_2024 < lowest.income_2024 ? row : lowest,
);
const incomeTitle = `${lowestIncome.state_name} had the lowest median household income`;

/**
 * Maps 2024 median household income on a continuous color ramp.
 *
 * @throws {TypeError} If the income dataset is empty or the demo metadata is invalid.
 */
export const householdIncomeRamp = defineDemo({
  id: "gallery/household-income-ramp",
  title: incomeTitle,
  source: sourceWithGeography(stateMedianHouseholdIncome, "us"),
  height: 510,
  phoneHeight: 380,
  spec: {
    type: "map",
    geo: { features: usStates, projection: "albersUsa", idField: "name" },
    data: stateMedianHouseholdIncome.data.map(({ state_name, income_2024 }) => ({
      state_name,
      income_2024,
    })),
    encoding: {
      key: { field: "state_name", type: "nominal" },
      color: {
        field: "income_2024",
        type: "quantitative",
        scale: { type: "linear", scheme: "blue", domain: [50_000, 110_000] },
        title: "Median income in dollars",
        format: "~s",
      },
      tooltip: {
        field: "income_2024",
        type: "quantitative",
        title: "Median income",
        format: "$,.0f",
      },
    },
    legend: { position: "bottom" },
    chrome: {
      title: incomeTitle,
      subtitle: "Median annual household income in current US dollars, 2024",
    },
  },
});

const US_ROW = "United States";
const nationalPay = teacherSalaryByState.data.find((row) => row.state === US_ROW);
if (!nationalPay) throw new Error("The teacher salary dataset has no United States row.");
const nationalAverage = nationalPay.salary_2021_22;
const statePay = teacherSalaryByState.data.filter((row) => row.state !== US_ROW);
const belowNational = statePay.filter(
  (row) => row.state !== "District of Columbia" && row.salary_2021_22 < nationalAverage,
).length;
const teacherPayTitle = `Teacher pay was below the US average in ${belowNational} states`;

/**
 * Maps teacher pay on a diverging scale centered on the US average.
 *
 * @throws {Error} If the teacher salary dataset lacks the US average.
 * @throws {TypeError} If the demo metadata is invalid.
 */
export const teacherPayMidpoint = defineDemo({
  id: "gallery/teacher-pay-midpoint",
  title: teacherPayTitle,
  source: sourceWithGeography(teacherSalaryByState, "us"),
  height: 510,
  phoneHeight: 380,
  spec: {
    type: "map",
    geo: { features: usStates, projection: "albersUsa", idField: "name" },
    data: statePay.map(({ state, salary_2021_22 }) => ({ state, salary_2021_22 })),
    encoding: {
      key: { field: "state", type: "nominal" },
      color: {
        field: "salary_2021_22",
        type: "quantitative",
        scale: { type: "linear", scheme: "brownTeal", domainMid: nationalAverage },
        title: "Average salary in dollars",
        format: ",d",
      },
    },
    legend: { position: "bottom" },
    chrome: {
      title: teacherPayTitle,
      subtitle: "Average public school teacher salary in constant dollars, 2021-22",
    },
  },
});
