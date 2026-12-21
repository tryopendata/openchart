/** The same minimum height must apply to the arranged and narrow gallery charts. */
import { expect, it } from "vitest";
import { tileSizesFor, type WallEntry } from "./tile-size";

const entry: WallEntry = {
  slug: "example",
  demo: "fixtures/bar",
  kind: "comparison",
  title: "Example",
  description: "Example",
  docs: "/docs/comparison/bar/",
};

it("respects a minimum height independently of the row height", () => {
  expect(tileSizesFor({ ...entry, minHeight: 510 })).toEqual({ size: { width: 438, height: 510 } });
  expect(tileSizesFor({ ...entry, shape: "wide", minHeight: 510 })).toEqual({
    size: { width: 908, height: 510 },
    narrow: { width: 438, height: 510 },
  });
  expect(tileSizesFor({ ...entry, tall: true, minHeight: 510 })).toEqual({
    size: { width: 438, height: 620 },
    narrow: { width: 438, height: 510 },
  });
  expect(tileSizesFor({ ...entry, shape: "wide", tall: true, minHeight: 420 })).toEqual({
    size: { width: 908, height: 620 },
    narrow: { width: 438, height: 420 },
  });
  expect(tileSizesFor({ ...entry, minHeight: 100 })).toEqual({ size: { width: 438, height: 292 } });
});
