/**
 * Median household income in the 118th Congress's districts: a sequential
 * choropleth on the Census cartographic boundary districts, joined on GEOID,
 * with state borders and zoom for the small urban districts. The title's
 * districts and dollar figures come from the ACS rows.
 */
import {
  acsCongressionalDistrictIncome,
  type CongressionalDistrictIncomeRow,
} from "@datasets/acs-congressional-district-income";
import { defineDemo } from "../types";
import { congressionalDistricts118 } from "./custom-boundaries/congressional-districts-118";
import { sourceWithGeography } from "./sources";

const AT_LARGE = "00";
const DELEGATE = "98";

const ordinalRules = new Intl.PluralRules("en-US", { type: "ordinal" });
const ORDINAL_SUFFIX: Record<string, string> = { one: "st", two: "nd", few: "rd", other: "th" };

/** "17th" for 17, "2nd" for 2. */
function ordinal(value: number): string {
  return `${value}${ORDINAL_SUFFIX[ordinalRules.select(value)] ?? "th"}`;
}

/**
 * How a title names a district: "California’s 17th", "Wyoming’s at-large
 * district", or "the District of Columbia" for DC's delegate district.
 */
export function districtLabel({ geoid, state }: CongressionalDistrictIncomeRow): string {
  const district = geoid.slice(2);
  if (district === DELEGATE) return `the ${state}`;
  if (district === AT_LARGE) return `${state}’s at-large district`;
  return `${state}’s ${ordinal(Number(district))}`;
}

/**
 * The lowest- and highest-income districts in the rows.
 *
 * @throws If there are no rows to compare.
 */
export function incomeExtremes(rows: readonly CongressionalDistrictIncomeRow[]) {
  const [first, ...rest] = rows;
  if (!first) throw new Error("The congressional district map needs at least one income row.");
  return rest.reduce(
    ({ lowest, highest }, row) => ({
      lowest: row.income < lowest.income ? row : lowest,
      highest: row.income > highest.income ? row : highest,
    }),
    { lowest: first, highest: first },
  );
}

const dollars = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});

const { lowest, highest } = incomeExtremes(acsCongressionalDistrictIncome.data);

/**
 * Median household income in the 435 voting districts and DC, with state lines.
 *
 * @throws If the demo id or width is invalid.
 */
export const congressionalDistrictMap = defineDemo({
  id: "maps/congressional-districts-income",
  title: "Median household income by congressional district",
  source: sourceWithGeography(acsCongressionalDistrictIncome, "cd118"),
  height: 485,
  phoneHeight: 345,
  static: false,
  entrance: false,
  spec: {
    type: "map",
    geo: {
      features: congressionalDistricts118,
      objectKey: "districts",
      projection: "albersUsa",
      detailLayers: [
        {
          id: "state-lines",
          // A separate object with the same JSON: the site's fold step skips a value it has
          // already seen by reference and would inline this 129 KB copy in every page, while
          // an equal copy folds to the same /demo-data file as geo.features.
          features: { ...congressionalDistricts118 },
          objectKey: "state_lines",
          minZoom: 1,
        },
      ],
      zoom: true,
    },
    data: acsCongressionalDistrictIncome.data,
    encoding: {
      key: { field: "geoid", type: "nominal" },
      color: {
        field: "income",
        type: "quantitative",
        format: "$,.0f",
        title: "Median household income",
        // Equal-count classes: income is skewed right, so a linear ramp or the default
        // equal-width bins leave most districts in the palest band.
        scale: { type: "quantile" },
      },
      tooltip: [
        { field: "name", type: "nominal", title: "District" },
        { field: "income", type: "quantitative", title: "Median household income" },
      ],
    },
    chrome: {
      title: `Median income runs from ${dollars.format(lowest.income)} in ${districtLabel(lowest)} to ${dollars.format(highest.income)} in ${districtLabel(highest)}`,
      subtitle: "Median household income, 118th Congress districts, ACS 2022 5-year estimates",
    },
  },
});
