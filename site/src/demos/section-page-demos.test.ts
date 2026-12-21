// @vitest-environment node
/**
 * Every correlation and distribution page's demos: at least three with distinct ids, a
 * named source and a small inline payload. Whether each spec validates is checked for
 * every registered demo in catalog.test.ts.
 */
import { isChartSpec } from "@opendata-ai/openchart-core";
import { compileChart } from "@opendata-ai/openchart-engine";
import { describe, expect, it } from "vitest";
import * as bubble from "./correlation/bubble";
import * as heatmap from "./correlation/heatmap";
import * as scatter from "./correlation/scatter";
import * as trendlines from "./correlation/trendlines";
import * as beeswarm from "./distribution/beeswarm";
import * as density from "./distribution/density";
import * as errorBars from "./distribution/error-bars";
import * as histogram from "./distribution/histogram";
import * as tickStrip from "./distribution/tick-strip";
import { DEFAULT_DEMO_HEIGHT } from "./types";

const pages = {
  bubble,
  heatmap,
  scatter,
  trendlines,
  beeswarm,
  density,
  "error-bars": errorBars,
  histogram,
  "tick-strip": tickStrip,
};

/** The most rows one demo may inline, to keep each built page small. */
const MAX_ROWS = 150;

describe.each(Object.entries(pages))("%s page demos", (_page, module) => {
  const demos = Object.values(module);

  it("defines at least three demos with distinct ids", () => {
    expect(demos.length).toBeGreaterThanOrEqual(3);
    expect(new Set(demos.map((demo) => demo.id)).size).toBe(demos.length);
  });

  it.each(demos.map((demo) => [demo.id, demo] as const))("%s names its source", (_id, demo) => {
    expect(demo.source.label).not.toMatch(/^Source:/);
    if (demo.source.label !== "Illustrative data") {
      expect(demo.source.url).toMatch(/^https:\/\//);
    }
  });

  it.each(demos.map((demo) => [demo.id, demo] as const))("%s inlines few rows", (_id, demo) => {
    const rows = "data" in demo.spec && Array.isArray(demo.spec.data) ? demo.spec.data.length : 0;
    expect(rows).toBeLessThanOrEqual(MAX_ROWS);
  });
});

it("draws a single fit across all points only in the demos that request one", () => {
  for (const [demo, fit] of [
    [scatter.basicScatter, false],
    [trendlines.noTrendline, false],
    [trendlines.defaultTrendline, true],
    [trendlines.groupedTrendline, true],
  ] as const) {
    const { spec, id } = demo;
    if (!isChartSpec(spec)) throw new Error(`${id} must be a chart`);
    const { marks } = compileChart(spec, {
      width: 680,
      height: demo.height ?? DEFAULT_DEMO_HEIGHT,
    });
    const points = spec.data.map(() => "point");
    expect(
      marks.map((mark) => mark.type),
      id,
    ).toEqual(fit ? ["line", ...points] : points);
  }
});
