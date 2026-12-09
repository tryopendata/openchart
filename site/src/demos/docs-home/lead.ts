/**
 * The docs home's lead figure: one small, complete spec (a line, a headline, one
 * annotation) that the page prints in full beside the chart it draws
 * (components/docs/home/spec-blocks.ts). It leans on the defaults so every line
 * of the spec fits the panel; change it and the panel changes with it.
 */
import { usInflation } from "@datasets/us-inflation";
import type { ChartSpec } from "@opendata-ai/openchart-core";
import { sourceOf } from "../source";
import { defineDemo } from "../types";

const spec: ChartSpec = {
  mark: "line",
  data: usInflation.data.map((row) => ({ ...row })),
  encoding: {
    x: { field: "date", type: "temporal" },
    y: { field: "rate", type: "quantitative", axis: { labelSuffix: "%" } },
  },
  chrome: {
    title: "US inflation peaked at 8.5% in 2022",
    subtitle: "Consumer prices, change from a year earlier",
  },
  annotations: [
    {
      type: "text",
      x: "2022-07-01",
      y: 8.5,
      text: "**8.5%** in mid-2022",
      anchor: "right",
      connector: true,
    },
  ],
};

export const docsHomeLead = defineDemo({
  id: "docs-home/lead",
  title: "US inflation from 2019 to 2024, with its peak annotated",
  caption: "This chart is drawn from the spec printed beside it, and nothing else",
  source: sourceOf(usInflation),
  height: 420,
  spec,
});
