/** Keep the source order and scale fixed so each year's change is visible in the bar lengths. */
import { electricityMixMatrix } from "@datasets/electricity-mix-matrix";
import type { ChartSpec } from "@opendata-ai/openchart-core";
import { sourceOf } from "../source";
import { defineDemo } from "../types";

function generation(year: string): ChartSpec {
  return {
    mark: "bar",
    data: electricityMixMatrix.data
      .filter((row) => row.year === year)
      .map(({ source, share }) => ({ source, share })),
    encoding: {
      y: { field: "source", type: "nominal" },
      x: {
        field: "share",
        type: "quantitative",
        scale: { domain: [0, 50] },
        axis: { title: "Share of US generation (%)" },
      },
    },
    labels: { density: "all", format: ".1f" },
    chrome: { title: `US electricity generation in ${year}` },
    animation: "fluid",
  };
}

export const generationByYear = defineDemo({
  id: "behavior/generation-by-year",
  title: "US electricity generation by source in four years",
  source: sourceOf(electricityMixMatrix),
  height: 340,
  entrance: false,
  controls: {
    states: {
      initialLabel: "2016",
      others: ["2020", "2021", "2023"].map((year) => ({ label: year, spec: generation(year) })),
    },
  },
  spec: generation("2016"),
});
