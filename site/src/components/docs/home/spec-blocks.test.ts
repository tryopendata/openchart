// The docs home prints a spec in blocks; printed together they must be the whole spec.
import type { VizSpec } from "@opendata-ai/openchart-core";
import { describe, expect, it } from "vitest";
import { SPEC_LINE_WIDTH, SpecBlockError, specBlocks } from "./spec-blocks";

const spec = {
  mark: "line",
  data: [
    { date: "2019-01-01", rate: 1.6 },
    { date: "2019-04-01", rate: 2 },
    { date: "2019-07-01", rate: 1.8 },
  ],
  encoding: {
    x: { field: "date", type: "temporal" },
    y: {
      field: "rate",
      type: "quantitative",
      axis: { labelSuffix: "%", title: "Change from a year earlier" },
    },
  },
} as unknown as VizSpec;

const groups = [
  { keys: ["mark", "data"], label: "Anatomy", href: "/docs/the-spec/anatomy/" },
  { keys: ["encoding"], label: "Encoding", href: "/docs/the-spec/encoding/" },
];

/** The blocks' code as one document, without the comment counting folded rows or the comma before it. */
const joined = (blocks: readonly { code: string }[]) =>
  blocks
    .map((block) => block.code)
    .join("\n")
    .replace(/,\n\s*\/\/.*\n/, "\n");

describe("specBlocks", () => {
  it("prints the whole spec across its blocks, with the data rows after the first counted", () => {
    const blocks = specBlocks(spec, groups);
    expect(blocks.map(({ label, href }) => ({ label, href }))).toEqual(
      groups.map(({ label, href }) => ({ label, href })),
    );
    expect(blocks[0]?.code).toContain("// … 2 more rows");
    const { data, ...rest } = spec as unknown as Record<string, unknown>;
    expect(JSON.parse(joined(blocks))).toEqual({ ...rest, data: [(data as unknown[])[0]] });
  });

  it("keeps a value on one line while it fits and breaks it when it does not", () => {
    const code = specBlocks(spec, groups)[1]?.code ?? "";
    expect(code).toContain('    "x": { "field": "date", "type": "temporal" },');
    expect(code).toContain('    "y": {\n      "field": "rate",');
    const tooLong = code.split("\n").filter((line) => line.length > SPEC_LINE_WIDTH);
    expect(tooLong).toEqual([]);
  });

  it("writes a single data row out without a count", () => {
    const one = {
      ...(spec as object),
      data: [{ date: "2019-01-01", rate: 1.6 }],
    } as unknown as VizSpec;
    expect(specBlocks(one, groups)[0]?.code).not.toContain("//");
  });

  it("refuses groups that leave a key out, name a missing key or repeat one", () => {
    const [first] = groups;
    expect(() => specBlocks(spec, first ? [first] : [])).toThrow(/in no block: encoding/);
    expect(() =>
      specBlocks(spec, [...groups, { keys: ["chrome"], label: "Chrome", href: "/c/" }]),
    ).toThrow(/not in the spec: chrome/);
    expect(() =>
      specBlocks(spec, [...groups, { keys: ["mark"], label: "Again", href: "/m/" }]),
    ).toThrow(SpecBlockError);
  });
});
