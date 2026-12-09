/**
 * Source lines for map demos that draw geography: the dataset's own citation
 * followed by where the shapes come from. us-atlas redistributes the Census
 * Bureau's cartographic boundaries and world-atlas redistributes Natural Earth;
 * the other entries name the custom boundary assets in `custom-boundaries/`.
 */
import { type CitedDataset, sourceOf } from "../source";
import type { DemoSource } from "../types";

/** Where each geography's shapes come from, as it appears in a source line. */
const GEOGRAPHY_SOURCE = {
  us: "US Census Bureau via us-atlas",
  world: "Natural Earth via world-atlas",
  austin: "City of Austin open data",
  cd118: "US Census Bureau cartographic boundary file (118th Congress, 1:20M)",
} as const;

/** A geography a map demo can cite. */
export type MapGeography = keyof typeof GEOGRAPHY_SOURCE;

/** A dataset's citation followed by the source of the map's shapes. */
export function sourceWithGeography(dataset: CitedDataset, geography: MapGeography): DemoSource {
  const { label, url } = sourceOf(dataset);
  const combined = `${label}; geography: ${GEOGRAPHY_SOURCE[geography]}`;
  return url ? { label: combined, url } : { label: combined };
}
