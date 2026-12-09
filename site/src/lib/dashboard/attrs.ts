/**
 * The names in the mock dashboard's markup contract: the data attributes
 * markup.ts writes and the page scripts query. A module of its own, so the
 * browser scripts import the names without the build-time renderer.
 */
import { DASHBOARD_ROOT } from "./root-attr";

/** The data attributes on a dashboard and its parts. */
export const DASHBOARD_ATTR = {
  /** On the dashboard's outer element, holding its id. */
  root: DASHBOARD_ROOT,
  /** On each tile, holding the tile id. */
  tile: "data-dashboard-tile",
  /** On a KPI card's headline value. */
  value: "data-dashboard-value",
  /** On a KPI card's delta chip, which also carries `data-tone`. */
  delta: "data-dashboard-delta",
  /** On each chart's box, which holds the static SVGs and later the live chart. */
  chart: "data-dashboard-chart",
  /** On a chart box once its live chart is mounted, so the static SVGs hide. */
  live: "data-dashboard-live",
  /** On the Pause button, which ships `hidden` until the script wires it. */
  toggle: "data-dashboard-toggle",
} as const;
