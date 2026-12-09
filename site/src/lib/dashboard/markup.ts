/**
 * The mock dashboard figure as the build writes it: a title bar with the Pause
 * button, the grid of KPI cards and chart tiles drawn from the dashboard's
 * first state, and the caption. Each chart carries static SVGs in both themes,
 * so a reader without JavaScript sees the dashboard as it starts. The page
 * script (scripts/dashboard-live.ts) queries the attributes in attrs.ts.
 */
import type { ChartSpec } from "@opendata-ai/openchart-core";
import type { DashboardDef, DashboardTile } from "../../dashboards/types";
import { escapeHtml } from "../demo/escape-html";
import { staticSvgPair } from "../demo/static-svg";
import { DASHBOARD_ATTR } from "./attrs";

/** The SVG layout widths for each kind of chart, close to their width in the docs column. */
const STATIC_WIDTH = { full: 720, half: 350, spark: 200 } as const;
const SPARK_HEIGHT = 40;

function chartBox(dashboardId: string, tileId: string, spec: ChartSpec, size: Size): string {
  const svgs =
    staticSvgPair(spec, {
      idPrefix: `dash-${dashboardId}-${tileId}`,
      width: size.width,
      height: size.height,
    }) ?? "";
  return `<div class="dashboard-chart" ${DASHBOARD_ATTR.chart} style="height:${size.height}px">${svgs}</div>`;
}

type Size = { width: number; height: number };

function tileHtml(dashboardId: string, tile: DashboardTile): string {
  const id = escapeHtml(tile.id);
  const label = `<p class="dashboard-label">${escapeHtml(tile.label)}</p>`;
  if (tile.kind === "stat") {
    const { text, tone, basis } = tile.delta;
    const spark = chartBox(dashboardId, tile.id, tile.spark, {
      width: STATIC_WIDTH.spark,
      height: SPARK_HEIGHT,
    });
    return [
      `<section class="dashboard-tile dashboard-stat" ${DASHBOARD_ATTR.tile}="${id}">`,
      label,
      `<p class="dashboard-value" ${DASHBOARD_ATTR.value}>${escapeHtml(tile.value)}</p>`,
      `<p class="dashboard-change"><span class="dashboard-delta" data-tone="${tone}" ${DASHBOARD_ATTR.delta}>${escapeHtml(text)}</span> ${escapeHtml(basis)}</p>`,
      spark,
      "</section>",
    ].join("");
  }
  const chart = chartBox(dashboardId, tile.id, tile.spec, {
    width: STATIC_WIDTH[tile.span],
    height: tile.height,
  });
  return `<section class="dashboard-tile" data-span="${tile.span}" ${DASHBOARD_ATTR.tile}="${id}">${label}${chart}</section>`;
}

/**
 * The complete dashboard figure for a dashboard's first state.
 *
 * @throws {Error} From the library's static renderer when a tile's spec cannot render.
 */
export function dashboardHtml(def: DashboardDef<unknown>): string {
  const tiles = def.tiles(def.initial());
  const id = escapeHtml(def.id);
  return [
    `<div class="dashboard not-prose" ${DASHBOARD_ATTR.root}="${id}">`,
    `<figure class="dashboard-figure" aria-label="${escapeHtml(def.title)}">`,
    `<div class="dashboard-bar"><p class="dashboard-title">${escapeHtml(def.title)}</p>`,
    `<button type="button" class="demo-control" ${DASHBOARD_ATTR.toggle} aria-pressed="false" hidden>Pause updates</button></div>`,
    `<div class="dashboard-grid" data-pagefind-ignore>${tiles.map((tile) => tileHtml(def.id, tile)).join("")}</div>`,
    `<figcaption class="figure-caption">${escapeHtml(def.caption)} Source: Illustrative data.</figcaption>`,
    "</figure></div>",
  ].join("");
}
