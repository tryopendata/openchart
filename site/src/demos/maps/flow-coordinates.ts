/** Straight, directional flows between exact coordinates instead of state anchors. */
import { defineDemo } from "../types";
import { usStatesBasemap } from "./geography";
import { sourceWithGeography } from "./sources";

const title = "Two delivery routes leave the same warehouse";

export const coordinateFlows = defineDemo({
  id: "maps/flow-coordinates",
  title,
  source: sourceWithGeography({ source: "Illustrative delivery routes and coordinates" }, "us"),
  caption: "Both ends use longitude and latitude in degrees.",
  height: 345,
  phoneHeight: 290,
  static: false,
  spec: {
    type: "map",
    geo: { features: usStatesBasemap, projection: "albersUsa" },
    data: [],
    encoding: {},
    lines: {
      data: [
        { route: "Westbound", lon: -97, lat: 39, lon2: -112, lat2: 34 },
        { route: "Eastbound", lon: -97, lat: 39, lon2: -80, lat2: 36 },
      ],
      longitude: { field: "lon", type: "quantitative" },
      latitude: { field: "lat", type: "quantitative" },
      longitude2: { field: "lon2", type: "quantitative" },
      latitude2: { field: "lat2", type: "quantitative" },
      curve: "straight",
      arrow: true,
      tooltip: { field: "route", type: "nominal", title: "Route" },
    },
    chrome: { title },
  },
});
