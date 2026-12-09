/**
 * The 2024 presidential two-party margin by county: a diverging choropleth
 * centered on a tied county, blue where Harris led and red where Trump led.
 * Margins and the title's count come from the MEDSL county vote rows.
 */
import { countyPresidentialMargin2024 } from "@datasets/county-presidential-margin-2024";
import { defineDemo } from "../types";
import { usCounties, usCountyStateLines } from "./geography";
import { sourceWithGeography } from "./sources";

/** One county's two-party margin, Harris minus Trump over their combined votes. */
type CountyMargin = { fips: string; state: string; margin: number };

/** Three decimals keep the color exact to a tenth of a point and the page small. */
const roundMargin = (margin: number) => Math.round(margin * 1_000) / 1_000;

/** A county's margin row; a county with no votes for either candidate has none. */
function countyMargin(row: { fips: string; state: string; dem: number; rep: number }) {
  const twoParty = row.dem + row.rep;
  if (twoParty === 0) return [];
  return [
    { fips: row.fips, state: row.state, margin: roundMargin((row.dem - row.rep) / twoParty) },
  ];
}

/** Every county's margin, keyed by five-digit FIPS. */
export const countyMargins: CountyMargin[] =
  countyPresidentialMargin2024.data.flatMap(countyMargin);

const trumpCounties = countyPresidentialMargin2024.data.filter(({ dem, rep }) => rep > dem).length;
const countedCounties = countyMargins.length;
const formatCount = (count: number) => count.toLocaleString("en-US");

/**
 * The 2024 presidential margin in every county with returns, with state lines.
 *
 * @throws If the demo id or width is invalid.
 */
export const countyElectionMap = defineDemo({
  id: "maps/county-election-2024",
  title: "2024 presidential margin by county",
  source: sourceWithGeography(countyPresidentialMargin2024, "us"),
  caption:
    "Alaska reports votes by state house district, not by borough, so it carries the no-data pattern. Louisiana’s precinct files leave out early votes, so its parish margins come from the other ballots only.",
  height: 485,
  phoneHeight: 345,
  static: false,
  entrance: false,
  spec: {
    type: "map",
    geo: {
      features: usCounties,
      objectKey: "counties",
      projection: "albersUsa",
      detailLayers: [{ id: "state-lines", features: usCountyStateLines, minZoom: 1 }],
      zoom: true,
    },
    data: countyMargins,
    encoding: {
      key: { field: "fips", type: "nominal" },
      color: {
        field: "margin",
        type: "quantitative",
        format: "+.0%",
        title: "Margin, Harris minus Trump",
        // redBlue runs red at the low end to blue at the high end: Trump leads are negative.
        scale: { type: "linear", scheme: "redBlue", domain: [-0.6, 0.6], domainMid: 0 },
      },
      tooltip: [
        { field: "state", type: "nominal", title: "State" },
        // A tenth of a point in the tooltip; the color key keeps whole percents.
        { field: "margin", type: "quantitative", format: "+.1%", title: "Harris minus Trump" },
      ],
    },
    chrome: {
      title: `Trump carried ${formatCount(trumpCounties)} of ${formatCount(countedCounties)} counties`,
      subtitle: "Two-party vote margin in the 2024 presidential election",
    },
  },
});
