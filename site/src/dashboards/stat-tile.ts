/**
 * The KPI card both mock dashboards use: the latest reading as the headline,
 * a delta chip against an earlier reading, and a sparkline of the window.
 */
import type { ChartSpec } from "@opendata-ai/openchart-core";
import { percentDelta, sparkRows } from "./fixture";
import type { StatTile } from "./types";

/**
 * The sparkline teal, OpenChart's first series color before v10. One stroke serves
 * both page themes: it clears 4.2:1 on the light and dark panels, where the v10
 * first series blue drops to 2.9:1 on the dark panel.
 */
const SPARK_STROKE = "#0a879e";

/**
 * A sparkline of the readings. The stroke is explicit: the sparkline default
 * colors by direction, which would paint a falling error rate red beside a
 * "good" delta chip.
 */
export function sparkSpec(values: readonly number[]): ChartSpec {
  return {
    mark: { type: "line", point: "last", stroke: SPARK_STROKE },
    data: sparkRows(values),
    encoding: {
      x: { field: "t", type: "ordinal" },
      y: { field: "value", type: "quantitative" },
    },
    display: "sparkline",
  };
}

export type StatTileOptions = {
  id: string;
  label: string;
  values: readonly number[];
  format: (value: number) => string;
  /** Whether a rise is good news, which picks the chip's tone. */
  higherIsBetter: boolean;
  /** How many readings back the delta compares against, and how the card says so. */
  compare: { readingsBack: number; basis: string };
};

/** A KPI card for the latest of `values`. */
export function statTile({
  id,
  label,
  values,
  format,
  higherIsBetter,
  compare,
}: StatTileOptions): StatTile {
  const latest = values.at(-1) ?? 0;
  const earlier = values.at(-1 - compare.readingsBack) ?? latest;
  return {
    kind: "stat",
    id,
    label,
    value: format(latest),
    delta: { ...percentDelta(earlier, latest, higherIsBetter), basis: compare.basis },
    spark: sparkSpec(values),
  };
}
