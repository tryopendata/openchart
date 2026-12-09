/**
 * How the docs home cuts and sizes the chart that stands for each
 * Visualizations section: one tile shape for every cell, the key kept where the
 * cell asks, and a table cut to the columns that fit the cell. The page and the
 * route that writes the static tile files both read it, so a tile never points
 * at a file that was not written.
 */
import { isTableSpec } from "@opendata-ai/openchart-core";
import type { VisualizationSectionId } from "../../../config";
import { getDemo } from "../../../demos/registry";
import type { TileRequest } from "../../shared/tiles/tile-files";
import { type TileOptions, tileRequests } from "../../shared/tiles/tile-markup";
import type { TileSize } from "../../shared/tiles/tile-spec";
import { visualizationCells } from "./home-copy";

/** 3:2, a third of the page's 12 columns at its widest; the gallery's standard tile, so shared charts share files. */
export const HOME_TILE_SIZE: TileSize = { width: 438, height: 292 };

/** A table specimen's rows and columns: what reads in a cell without clipping a column. */
const HOME_TABLE = { rows: 4, columns: 2 } as const;

/**
 * The demo and tile options of a section's specimen.
 *
 * @throws {UnknownDemoError} When the section's cell names a demo that is not registered.
 */
export function cellTile(section: VisualizationSectionId): { demo: string; options: TileOptions } {
  const { demo, keepKey } = visualizationCells[section];
  // Only the options that apply to the chart, so a file name carries only those.
  const table = isTableSpec(getDemo(demo).spec) ? HOME_TABLE : undefined;
  return { demo, options: { size: HOME_TILE_SIZE, spec: { keepKey, table } } };
}

/** Every static tile file the docs home shows. */
export function docsHomeTileRequests(): TileRequest[] {
  const sections = Object.keys(visualizationCells) as VisualizationSectionId[];
  return sections.flatMap((section) => {
    const { demo, options } = cellTile(section);
    return tileRequests(demo, options);
  });
}
