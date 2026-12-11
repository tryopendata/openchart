/** A misspelled region leaves its route out and reports an UNPLACED_LINES warning. */
import { defineDemo } from "../types";
import { usStatesBasemap } from "./geography";
import { sourceWithGeography } from "./sources";

const title = "A misspelled destination leaves one route off the map";

export const unplacedFlows = defineDemo({
  id: "maps/flow-unplaced",
  title,
  source: sourceWithGeography({ source: "Illustrative delivery data" }, "us"),
  caption:
    'The row for "Calfornia" has no matching state. UNPLACED_LINES reports the missing route.',
  height: 350,
  phoneHeight: 295,
  static: false,
  spec: {
    type: "map",
    geo: { features: usStatesBasemap, projection: "albersUsa", idField: "name" },
    data: [],
    encoding: {},
    lines: {
      data: [
        { route: "West", from: "Texas", to: "Calfornia" },
        { route: "East", from: "Texas", to: "Florida" },
      ],
      feature: { field: "from", type: "nominal" },
      feature2: { field: "to", type: "nominal" },
      key: { field: "route", type: "nominal" },
      arrow: true,
    },
    chrome: { title },
  },
});
