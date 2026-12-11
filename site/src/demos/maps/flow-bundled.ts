/** A shared trunk and direct destination labels for routes from California. */
import { defineDemo } from "../types";
import { usStatesBasemap } from "./geography";
import { sourceWithGeography } from "./sources";

const title = "Three routes share a trunk east from California";

export const bundledFlows = defineDemo({
  id: "maps/flow-bundled",
  title,
  source: sourceWithGeography({ source: "Illustrative delivery data" }, "us"),
  caption: "Louisiana’s label has the highest placement priority.",
  height: 400,
  phoneHeight: 305,
  static: false,
  spec: {
    type: "map",
    geo: { features: usStatesBasemap, projection: "albersUsa", idField: "name" },
    data: [],
    encoding: {},
    lines: {
      data: [
        { from: "California", to: "Texas", loads: 60, priority: 0 },
        { from: "California", to: "Alabama", loads: 45, priority: 0 },
        { from: "California", to: "Louisiana", loads: 30, priority: 100 },
        { from: "California", to: "Washington", loads: 15, priority: 0 },
      ],
      feature: { field: "from", type: "nominal" },
      feature2: { field: "to", type: "nominal" },
      size: {
        field: "loads",
        type: "quantitative",
        title: "Loads",
        scale: { range: [1, 5] },
      },
      bundle: true,
      arrow: true,
      text: { field: "to", type: "nominal" },
      textPriority: { field: "priority", type: "quantitative" },
    },
    chrome: { title },
  },
});
