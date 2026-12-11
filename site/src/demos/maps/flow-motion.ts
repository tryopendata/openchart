/** A keyed route changes destination and width without remounting the map. */
import type { GeoMapLinesLayer, GeoMapSpec } from "@opendata-ai/openchart-core";
import { defineDemo } from "../types";
import { usStatesBasemap } from "./geography";
import { sourceWithGeography } from "./sources";

const title = "A delivery route switches from Nevada to Utah";
const lines: GeoMapLinesLayer = {
  data: [
    { route: "Western depot", from: "California", to: "Nevada", loads: 10 },
    { route: "Eastern depot", from: "Illinois", to: "Ohio", loads: 14 },
  ],
  feature: { field: "from", type: "nominal", title: "From" },
  feature2: { field: "to", type: "nominal", title: "To" },
  key: { field: "route", type: "nominal" },
  size: { field: "loads", type: "quantitative", title: "Loads", scale: { domain: [0, 24] } },
  arrow: true,
};
const spec: GeoMapSpec = {
  type: "map",
  geo: { features: usStatesBasemap, projection: "albersUsa", idField: "name" },
  data: [],
  encoding: {},
  lines,
  chrome: { title },
};

export const movingFlows = defineDemo({
  id: "maps/flow-motion",
  title,
  source: sourceWithGeography({ source: "Illustrative delivery data" }, "us"),
  caption: "Both weeks use the same width scale.",
  height: 365,
  phoneHeight: 315,
  static: false,
  spec,
  controls: {
    states: {
      initialLabel: "Week 1",
      others: [
        {
          label: "Week 2",
          spec: {
            ...spec,
            lines: {
              ...lines,
              data: lines.data.map((row) =>
                row.route === "Western depot" ? { ...row, to: "Utah", loads: 24 } : row,
              ),
            },
          },
        },
      ],
    },
  },
});
