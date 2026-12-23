// @vitest-environment node
/**
 * The bar page shows its seven demos, each with a cited source. Whether each spec
 * validates is checked for every registered demo in catalog.test.ts.
 */
import { describe, expect, it } from "vitest";
import * as barDemos from "./bar";

const demos = Object.values(barDemos);

describe("bar page demos", () => {
  it("defines the seven demos the page shows", () => {
    expect(demos.map((demo) => demo.id).sort()).toEqual([
      "comparison/bar-basic",
      "comparison/bar-grouped",
      "comparison/bar-highlight",
      "comparison/bar-labels",
      "comparison/bar-overlay",
      "comparison/bar-sorted",
      "comparison/bar-stacked",
    ]);
  });

  it.each(demos.map((demo) => [demo.id, demo] as const))("%s cites a real source", (_id, demo) => {
    expect(demo.source.label).not.toMatch(/^Source:|Illustrative/);
    expect(demo.source.url).toMatch(/^https:\/\//);
  });
});
