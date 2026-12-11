/** Three illustrative long-haul routes on a world map, using Natural Earth city coordinates. */
import { defineDemo } from "../types";
import { worldCountries } from "./geography";
import { sourceWithGeography } from "./sources";

const title = "The shortest route from Paris to Tokyo bends north";

export const greatCircleFlows = defineDemo({
  id: "maps/flow-great-circle",
  title,
  source: sourceWithGeography(
    {
      source: "Illustrative routes using Natural Earth Populated Places",
      url: "https://www.naturalearthdata.com/downloads/110m-cultural-vectors/110m-populated-places/",
    },
    "world",
  ),
  caption: "The routes connect city centers.",
  height: 405,
  phoneHeight: 270,
  static: false,
  spec: {
    type: "map",
    geo: { features: worldCountries, projection: "equalEarth" },
    data: [],
    encoding: {},
    lines: {
      // Natural Earth 1:110m Populated Places, rounded to three decimal places.
      data: [
        { route: "Paris to Tokyo", lon: 2.353, lat: 48.858, lon2: 139.749, lat2: 35.687 },
        { route: "New York to London", lon: -73.996, lat: 40.722, lon2: -0.119, lat2: 51.502 },
        { route: "Cape Town to Sydney", lon: 18.433, lat: -33.918, lon2: 151.213, lat2: -33.871 },
      ],
      longitude: { field: "lon", type: "quantitative" },
      latitude: { field: "lat", type: "quantitative" },
      longitude2: { field: "lon2", type: "quantitative" },
      latitude2: { field: "lat2", type: "quantitative" },
      curve: "great-circle",
      arrow: true,
      tooltip: { field: "route", type: "nominal", title: "Route" },
    },
    chrome: { title },
  },
});
