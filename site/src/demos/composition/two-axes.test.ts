// @vitest-environment node
/**
 * What the two axes page claims. Whether each spec validates is
 * checked for every registered demo in catalog.test.ts.
 */
import { compileChart } from "@opendata-ai/openchart-engine";
import { describe, expect, it } from "vitest";
import { separateMeasurePanels, twoPeriods } from "./two-axes";

const compile = ({ spec }: { spec: unknown }, width: number) =>
  compileChart(spec as Parameters<typeof compileChart>[0], { width, height: 460 });

describe("two axes page demos", () => {
  it.each([680, 360])("lines up the two egg price peaks at %ipx", (width) => {
    const { axes, marks } = compile(twoPeriods, width);
    const peaks = marks.flatMap((mark) =>
      mark.type === "line" ? [mark.points.reduce((top, p) => (p.y < top.y ? p : top))] : [],
    );
    expect([axes.x?.label, axes.x2?.label]).toEqual([
      "January 2022 to December 2023",
      "March 2024 to February 2026",
    ]);
    const [earlier, later] = peaks as [{ x: number; y: number }, { x: number; y: number }];
    expect(peaks).toHaveLength(2);
    expect(Math.abs(earlier.x - later.x)).toBeLessThan(2);
    // $6.23 against $4.82, so the later peak is higher on the shared price axis.
    expect(later.y).toBeLessThan(earlier.y);
  });

  it("gives each unrelated measure its own panel", () => {
    const { facet } = compile(separateMeasurePanels, 680);
    const widest = facet?.panels.map(({ key, axes }) => [key, axes.x?.ticks.at(-1)?.value]);
    expect(widest).toEqual([
      ["Weekly earnings ($)", 2000],
      ["Unemployment rate (%)", 6],
    ]);
  });

  it.each([twoPeriods, separateMeasurePanels])("$id cites a real source", ({ source }) => {
    expect(source.label).not.toMatch(/^Source:|Illustrative/);
    expect(source.url).toMatch(/^https:\/\//);
  });
});
