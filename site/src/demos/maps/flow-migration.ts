/** The 15 largest interstate moves, with the California-to-Texas flow highlighted. */
import { irsStateFlows } from "@datasets/irs-state-flows";
import { defineDemo } from "../types";
import { usStatesBasemap } from "./geography";
import { sourceWithGeography } from "./sources";

const title = "Texas was the top destination for California movers";
const focus = "California to Texas";
const rows = irsStateFlows.data.map((row) => {
  const route = `${row.from} to ${row.to}`;
  const featured = route === focus;
  return {
    ...row,
    route,
    story: featured ? focus : "Other moves",
    label: featured ? row.people.toLocaleString("en-US") : "",
  };
});

export const migrationFlows = defineDemo({
  id: "maps/flow-migration",
  title,
  source: sourceWithGeography(irsStateFlows, "us"),
  caption:
    "IRS exemptions on tax returns with address changes approximate the number of people who moved.",
  height: 465,
  phoneHeight: 340,
  static: false,
  spec: {
    type: "map",
    geo: { features: usStatesBasemap, projection: "albersUsa", idField: "name", zoom: true },
    data: [],
    encoding: {},
    lines: {
      data: rows,
      feature: { field: "from", type: "nominal", title: "From" },
      feature2: { field: "to", type: "nominal", title: "To" },
      key: { field: "route", type: "nominal" },
      size: { field: "people", type: "quantitative", title: "People", format: "," },
      color: {
        field: "story",
        type: "nominal",
        scale: { domain: [focus, "Other moves"], range: ["#b74925", "#718394"] },
        legend: null,
      },
      arrow: true,
      text: { field: "label", type: "nominal" },
      tooltip: [
        { field: "from", type: "nominal", title: "From" },
        { field: "to", type: "nominal", title: "To" },
        { field: "people", type: "quantitative", title: "Estimated movers", format: "," },
      ],
    },
    legend: { position: "bottom" },
    chrome: {
      title,
      subtitle: `15 largest interstate moves, IRS filing year ${irsStateFlows.year}`,
    },
  },
});
