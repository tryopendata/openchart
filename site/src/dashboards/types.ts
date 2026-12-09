/**
 * The dashboard contract: one mock product dashboard the docs embed with a
 * `json dashboard` fence. A dashboard is pure data and functions: a seeded
 * starting state, a step that adds the next fixture reading, and the tiles
 * that state shows. The build draws the first state (lib/dashboard/markup.ts)
 * and the page script (scripts/dashboards.ts) steps it live in the browser.
 */
import type { ChartSpec } from "@opendata-ai/openchart-core";

/** Whether a change is good or bad news for the reader, which picks the delta chip's color. */
export type DeltaTone = "good" | "bad" | "flat";

/** A KPI card: a label, the headline value, a delta chip and a sparkline. */
export type StatTile = {
  kind: "stat";
  /** Unique within the dashboard; the page script matches tiles across updates by it. */
  id: string;
  label: string;
  value: string;
  /** The change shown in the chip, and what it is measured against ("vs 4 weeks earlier"). */
  delta: { text: string; tone: DeltaTone; basis: string };
  /** A `display: 'sparkline'` spec. */
  spark: ChartSpec;
};

/** A chart tile: an HTML label over a chart that carries no chrome of its own. */
export type ChartTile = {
  kind: "chart";
  id: string;
  label: string;
  spec: ChartSpec;
  /** `full` spans the grid; `half` takes one of two columns (one column on phones). */
  span: "full" | "half";
  /** The chart's height in px. */
  height: number;
};

export type DashboardTile = StatTile | ChartTile;

/** A random number in [0, 1), from a seeded generator so every run starts the same. */
export type Random = () => number;

export type DashboardDef<State> = {
  /** Lowercase letters, digits and hyphens; the fence names the dashboard by it. */
  id: string;
  /** The dashboard's accessible name and the first line of its caption. */
  title: string;
  /** What the dashboard shows and how its fixture data moves. */
  caption: string;
  /** How often the fixture adds a reading while the dashboard is on screen, in ms. */
  intervalMs: number;
  /** Seeds the generator `advance` draws from in the browser. */
  seed: number;
  /** The state the build draws and the browser starts from. Must be deterministic. */
  initial(): State;
  /** The state after the next fixture reading arrives. Must not mutate `state`. */
  advance(state: State, random: Random): State;
  /** The tiles for a state, in grid order. Every state has the same tile ids in the same order. */
  tiles(state: State): DashboardTile[];
};

/**
 * Checks the shape of a dashboard at its definition site and keeps its State
 * type. The registry stores dashboards as `DashboardDef<unknown>`.
 */
export const defineDashboard = <State>(def: DashboardDef<State>): DashboardDef<State> => def;
