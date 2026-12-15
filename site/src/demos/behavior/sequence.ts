/** Show the temporary reversal in coal's share of US electricity generation. */
import { electricityMixMatrix } from "@datasets/electricity-mix-matrix";
import type { SequenceSpec, SequenceViewSpec } from "@opendata-ai/openchart-core";
import { sourceOf } from "../source";
import { defineDemo } from "../types";

const fit: SequenceViewSpec = {
  transform: [{ filter: { field: "source", equal: "Coal" } }],
  encoding: { y: { scale: { domain: "filtered", zero: false, nice: false } } },
  annotations: [{ ref: "period" }],
};
const companion: SequenceSpec = {
  version: 1,
  start: "manual",
  intro: { style: "draw", durationMs: 1200 },
  annotations: [
    { id: "period", type: "range", x1: "2019-01-01", x2: "2022-01-01", label: "2019–22" },
    {
      id: "rebound",
      type: "text",
      text: "2021 rebound",
      point: {
        and: [
          { field: "source", equal: "Coal" },
          { field: "date", equal: "2021-01-01" },
        ],
      },
    },
  ],
  steps: [
    {
      id: "band",
      name: "Mark 2019–22",
      atMs: 3000,
      durationMs: 400,
      spec: { annotations: [{ ref: "period" }] },
    },
    { id: "focus", name: "Only coal", atMs: 5000, durationMs: 800, spec: fit },
    {
      id: "zoom",
      name: "Zoom in",
      atMs: 7000,
      durationMs: 1000,
      spec: {
        ...fit,
        encoding: { ...fit.encoding, x: { scale: { domain: ["2019-01-01", "2022-01-01"] } } },
        annotations: [{ ref: "period" }, { ref: "rebound" }],
      },
    },
    { id: "return", name: "Return to chart", atMs: 10000, durationMs: 900, spec: {} },
  ],
};
const captions = {
  band: "The band covers 2019 through 2022.",
  focus: "Coal alone. The vertical scale fits its share across all eight years.",
  zoom: "Coal rose from 19.6% in 2020 to 22.2% in 2021, then fell to 19.9% in 2022.",
  return: "All three sources are visible again, from 2016 to 2023.",
};

export const electricitySequence = defineDemo({
  id: "behavior/chart-sequence",
  title: "Coal briefly regained ground in 2021",
  source: sourceOf(electricityMixMatrix),
  spec: {
    mark: "line",
    data: electricityMixMatrix.data
      .filter((row) => ["Gas", "Coal", "Wind"].includes(row.source))
      .map(({ source, year, share }) => ({ source, date: `${year}-01-01`, share })),
    encoding: {
      x: { field: "date", type: "temporal", axis: { format: "%Y" } },
      y: {
        field: "share",
        type: "quantitative",
        axis: { title: "Share of US generation (%)", grid: true },
      },
      color: { field: "source", type: "nominal" },
    },
  },
  height: 390,
  entrance: false,
  controls: {
    sequence: {
      spec: companion,
      opening: "Gas, coal and wind from 2016 to 2023",
      captions,
    },
  },
});
