/**
 * Demos for the bar chart page (docs/comparison/bar). Specs follow the Ladle
 * bar and column gallery; each takes its data and citation from one dataset
 * module in examples/src/data.
 */
import { householdSpending } from "@datasets/household-spending";
import { populationByCountry } from "@datasets/population";
import { renewableCapacityAdditions } from "@datasets/renewable-capacity";
import { sp500SectorReturns } from "@datasets/sp500-sectors";
import { sourceOf } from "../source";
import { defineDemo } from "../types";

const BILLION = 1_000_000_000;

export const basicBar = defineDemo({
  id: "comparison/bar-basic",
  title: "Population by country",
  source: sourceOf(populationByCountry),
  spec: {
    mark: "bar",
    data: [...populationByCountry.data],
    encoding: {
      x: {
        field: "population",
        type: "quantitative",
        axis: { title: "Population", format: ".2~s" },
      },
      y: { field: "country", type: "nominal" },
    },
    chrome: {
      title: "The ten most populous countries",
      subtitle: "Population by country, 2025 estimates",
    },
  },
});

export const sortedBar = defineDemo({
  id: "comparison/bar-sorted",
  title: "Population by country, ranked",
  source: sourceOf(populationByCountry),
  spec: {
    mark: "bar",
    data: [...populationByCountry.data],
    encoding: {
      x: {
        field: "population",
        type: "quantitative",
        axis: { title: "Population", format: ".2~s" },
      },
      y: { field: "country", type: "nominal", sort: "-x" },
    },
    chrome: {
      title: "India and China each have about four times the US population",
      subtitle: "Population by country, 2025 estimates",
    },
  },
});

export const groupedBar = defineDemo({
  id: "comparison/bar-grouped",
  title: "Renewable capacity added by source",
  source: sourceOf(renewableCapacityAdditions),
  height: 440,
  spec: {
    mark: "bar",
    data: [...renewableCapacityAdditions.data],
    encoding: {
      x: { field: "year", type: "nominal" },
      y: {
        field: "capacity",
        type: "quantitative",
        stack: "group",
        axis: { title: "Capacity added (GW)" },
      },
      color: { field: "type", type: "nominal" },
    },
    labels: { density: "none" },
    chrome: {
      title: "Solar added more capacity than wind and hydro combined in every year",
      subtitle: "Global renewable capacity additions by source, 2019-2023 (gigawatts)",
    },
  },
});

export const overlaidBar = defineDemo({
  id: "comparison/bar-overlay",
  title: "Renewable capacity added in 2019 and 2023",
  source: sourceOf(renewableCapacityAdditions),
  height: 360,
  spec: {
    mark: "bar",
    data: renewableCapacityAdditions.data.filter(({ year }) => year === "2019" || year === "2023"),
    encoding: {
      x: {
        field: "capacity",
        type: "quantitative",
        stack: "overlay",
        axis: { title: "Capacity added (GW)" },
      },
      y: { field: "type", type: "nominal" },
      color: { field: "year", type: "nominal" },
    },
    chrome: {
      title: "Solar additions more than tripled in four years",
      subtitle: "Global renewable capacity additions by source, 2019 and 2023 (gigawatts)",
    },
  },
});

export const stackedBar = defineDemo({
  id: "comparison/bar-stacked",
  title: "Household spending by income bracket",
  source: sourceOf(householdSpending),
  height: 440,
  spec: {
    mark: "bar",
    data: [...householdSpending.data],
    encoding: {
      x: {
        field: "pct",
        type: "quantitative",
        stack: "zero",
        axis: { title: "Share of spending (%)" },
      },
      y: { field: "bracket", type: "nominal" },
      color: { field: "category", type: "nominal" },
    },
    chrome: {
      title: "Lower-income households spend a larger share on housing",
      subtitle: "Share of annual household expenditure by category and income bracket, 2022 (%)",
    },
  },
});

// The data has no sign field, so the color scale needs one derived per row.
const sectorReturns = sp500SectorReturns.data.map((row) => ({
  ...row,
  direction: row.return >= 0 ? "Gain" : "Loss",
}));

export const labelledBar = defineDemo({
  id: "comparison/bar-labels",
  title: "S&P 500 return by sector",
  source: sourceOf(sp500SectorReturns),
  height: 460,
  spec: {
    mark: "bar",
    data: sectorReturns,
    encoding: {
      x: {
        field: "return",
        type: "quantitative",
        axis: { title: "Total return (%)", format: "+.0f" },
      },
      y: { field: "sector", type: "nominal", sort: "-x" },
      color: {
        field: "direction",
        type: "nominal",
        scale: { domain: ["Gain", "Loss"], range: ["#0e7490", "#d1495b"] },
      },
    },
    legend: { show: false },
    labels: { format: "+.1f" },
    annotations: [{ type: "refline", x: 0, style: "solid", strokeWidth: 1.5 }],
    chrome: {
      title: "Only materials ended 2024 in the red",
      subtitle: "S&P 500 total return by sector, full year 2024",
    },
  },
});

export const highlightedBar = defineDemo({
  id: "comparison/bar-highlight",
  title: "India and China against the 1 billion mark",
  source: sourceOf(populationByCountry),
  height: 440,
  spec: {
    mark: "bar",
    data: [...populationByCountry.data],
    encoding: {
      x: {
        field: "population",
        type: "quantitative",
        axis: { title: "Population", format: ".2~s" },
      },
      y: { field: "country", type: "nominal", sort: "-x" },
      color: { field: "country", type: "nominal", highlight: ["India", "China"] },
    },
    legend: { show: false },
    annotations: [
      {
        type: "refline",
        x: BILLION,
        label: "1 billion",
        labelPlacement: "outside",
        style: "dashed",
      },
    ],
    chrome: {
      title: "India and China are the only countries above 1 billion people",
      subtitle: "Population by country, 2025 estimates",
    },
  },
});
