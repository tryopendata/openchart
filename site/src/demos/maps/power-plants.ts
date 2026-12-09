/**
 * Demo for the symbol map page (docs/maps/symbol-map): operating US power
 * plants as points on an empty state basemap, sized by capacity and colored by
 * fuel, with reader zoom.
 */
import { eiaPowerPlants } from "@datasets/eia-power-plants";
import { defineDemo } from "../types";
import { usStatesBasemap } from "./geography";
import { sourceWithGeography } from "./sources";

/** The smallest plant the snapshot keeps, in megawatts of operating capacity. */
export const MIN_PLANT_MW = 250;

/** Fuel groups in legend order. Color alone carries fuel; no shape channel. */
export const FUEL_ORDER = ["Natural gas", "Coal", "Nuclear", "Hydro", "Wind", "Solar", "Other"];

const plants = eiaPowerPlants.data;
const largestPlantMw = Math.max(...plants.map(({ mw }) => mw));

/** The fuel group with the most plants, and how many plants it has. */
function fuelWithMostPlants(): { fuel: string; count: number } {
  const counts = new Map<string, number>();
  for (const { fuel } of plants) counts.set(fuel, (counts.get(fuel) ?? 0) + 1);
  let leader: { fuel: string; count: number } | undefined;
  for (const [fuel, count] of counts) {
    if (!leader || count > leader.count) leader = { fuel, count };
  }
  if (!leader) throw new Error("The power plant snapshot has no rows.");
  return leader;
}

const leader = fuelWithMostPlants();
const plantCount = plants.length.toLocaleString("en-US");

/**
 * Draws every operating US power plant of 250 MW or more at its coordinates.
 *
 * @throws {TypeError} If the demo id or width is invalid.
 */
export const powerPlantMap = defineDemo({
  id: "maps/power-plants",
  title: "US power plants by fuel and capacity",
  source: sourceWithGeography(eiaPowerPlants, "us"),
  height: 440,
  phoneHeight: 440,
  static: false,
  spec: {
    type: "map",
    geo: { features: usStatesBasemap, projection: "albersUsa", zoom: true },
    data: [],
    encoding: {},
    points: {
      data: plants,
      longitude: { field: "lon", type: "quantitative" },
      latitude: { field: "lat", type: "quantitative" },
      key: { field: "id", type: "nominal" },
      size: {
        field: "mw",
        type: "quantitative",
        title: "Capacity (MW)",
        format: ",.0f",
        scale: { domain: [0, largestPlantMw], range: [0, 18] },
      },
      color: {
        field: "fuel",
        type: "nominal",
        title: "Fuel",
        scale: { domain: FUEL_ORDER },
      },
      tooltip: [
        { field: "name", type: "nominal", title: "Plant" },
        { field: "state", type: "nominal", title: "State" },
        { field: "mw", type: "quantitative", title: "Capacity (MW)", format: ",.0f" },
        { field: "fuel", type: "nominal", title: "Fuel" },
      ],
    },
    legend: { position: "bottom-right" },
    chrome: {
      title: `${leader.fuel} fuels ${leader.count.toLocaleString("en-US")} of the ${plantCount} largest US power plants`,
      subtitle: `Operating plants of ${MIN_PLANT_MW} MW or more, sized by capacity and colored by fuel`,
    },
  },
});
