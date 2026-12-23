/**
 * Demos for the two axes page (docs/composition/two-axes): one measure over two
 * periods on their own x axes, and two unrelated measures split into panels.
 */
import { blsEducationPays } from "@datasets/bls-education-pays";
import { eggPricesMonthly } from "@datasets/egg-prices-monthly";
import { sourceOf } from "../source";
import { defineDemo } from "../types";

const BLUE = "#0e7490";
const ORANGE = "#e07b39";

const eggPrices = (from: string, to: string) =>
  eggPricesMonthly.data.filter(({ date }) => date >= from && date <= to);

/** One 24-month run of egg prices on its own date axis, in its axis's color. */
const eggSpike = (title: string, color: string, from: string, to: string) => ({
  mark: { type: "line" as const, stroke: color, strokeWidth: 2.5 },
  data: eggPrices(from, to),
  encoding: {
    x: { field: "date", type: "temporal" as const, axis: { title, labelColor: color } },
    y: {
      field: "eggs_per_dozen",
      type: "quantitative" as const,
      axis: { title: "Price per dozen", format: "$.0f" },
    },
  },
});

export const twoPeriods = defineDemo({
  id: "composition/two-axes-periods",
  title: "Two egg price spikes on their own date axes",
  source: sourceOf(eggPricesMonthly),
  height: 460,
  spec: {
    chrome: {
      title: "Egg prices peaked $1.40 higher in 2025 than in 2023",
      subtitle: "Average price of a dozen large eggs over two 24-month spans, lined up at the peak",
    },
    resolve: { scale: { x: "independent" } },
    layer: [
      eggSpike("January 2022 to December 2023", BLUE, "2022-01-01", "2023-12-01"),
      eggSpike("March 2024 to February 2026", ORANGE, "2024-03-01", "2026-02-01"),
    ],
  },
});

const EARNINGS = "Weekly earnings ($)";
const UNEMPLOYMENT = "Unemployment rate (%)";

export const separateMeasurePanels = defineDemo({
  id: "composition/two-axes-panels",
  title: "Earnings and unemployment in separate panels",
  source: sourceOf(blsEducationPays),
  height: 560,
  spec: {
    mark: { type: "bar", orient: "horizontal" },
    data: blsEducationPays.data.flatMap((row) => [
      { level: row.education_level, measure: EARNINGS, value: row.median_weekly_earnings },
      { level: row.education_level, measure: UNEMPLOYMENT, value: row.unemployment_rate },
    ]),
    resolve: { scale: { x: "independent" } },
    encoding: {
      x: { field: "value", type: "quantitative" },
      y: { field: "level", type: "ordinal", sort: null },
      color: { field: "measure", type: "nominal", scale: { range: [BLUE, ORANGE] } },
      column: { field: "measure", type: "nominal", sort: null },
    },
    labels: { format: ",.1~f" },
    legend: { show: false },
    chrome: {
      title: "More schooling comes with higher pay and less unemployment",
      subtitle: "Median weekly earnings and unemployment rate by education, US, 2024",
    },
  },
});
