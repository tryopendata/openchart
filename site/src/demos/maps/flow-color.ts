/** The same migration flows with fixed, categorical and continuous color. */
import { irsStateFlows } from "@datasets/irs-state-flows";
import type { GeoMapLinesLayer, GeoMapSpec } from "@opendata-ai/openchart-core";
import { defineDemo } from "../types";
import { usStatesBasemap } from "./geography";
import { sourceWithGeography } from "./sources";

const title = "California and New York account for the three largest moves";
const lines: GeoMapLinesLayer = {
  data: irsStateFlows.data.slice(0, 3),
  feature: { field: "from", type: "nominal", title: "From" },
  feature2: { field: "to", type: "nominal", title: "To" },
  arrow: true,
  opacity: 1,
  tooltip: [
    { field: "from", type: "nominal", title: "From" },
    { field: "to", type: "nominal", title: "To" },
    { field: "people", type: "quantitative", title: "Estimated movers", format: "," },
  ],
};
const spec: GeoMapSpec = {
  type: "map",
  geo: { features: usStatesBasemap, projection: "albersUsa", idField: "name" },
  data: [],
  encoding: {},
  lines: { ...lines, color: { value: "#367ca2" } },
  legend: { position: "bottom" },
  chrome: { title, subtitle: "IRS filing year 2022–23" },
};

export const coloredFlows = defineDemo({
  id: "maps/flow-color",
  title,
  source: sourceWithGeography(irsStateFlows, "us"),
  caption: "Width stays constant across all three color settings.",
  height: 405,
  phoneHeight: 350,
  static: false,
  spec,
  controls: {
    states: {
      initialLabel: "Fixed color",
      others: [
        {
          label: "Color by origin",
          spec: {
            ...spec,
            lines: { ...lines, color: { field: "from", type: "nominal", title: "Origin" } },
          },
        },
        {
          label: "Color by volume",
          spec: {
            ...spec,
            lines: {
              ...lines,
              color: {
                field: "people",
                type: "quantitative",
                title: "Estimated movers",
                format: ",",
                scale: { type: "linear", scheme: "blue" },
              },
            },
          },
        },
      ],
    },
  },
});
