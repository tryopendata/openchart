/**
 * Edge cases of `checkSpec` beyond the contract tests: byte order marks around
 * syntax errors, commas that are not trailing, and warnings that ride along with
 * problems. Runs the real engine.
 */
import { describe, expect, it } from "vitest";
import { checkSpec } from "./check-spec";

const BAR = {
  mark: "bar",
  data: [{ category: "A", value: 3 }],
  encoding: {
    x: { field: "category", type: "nominal" },
    y: { field: "value", type: "quantitative" },
  },
};

describe("checkSpec edge cases", () => {
  it("treats a byte order mark followed by whitespace as the empty state", () => {
    expect(checkSpec("﻿  \n")).toEqual({ problems: [], warnings: [] });
  });

  it("keeps a syntax error's range in the original text when a byte order mark leads it", () => {
    const text = '﻿{"mark" "bar"}';
    const [problem] = checkSpec(text).problems;
    expect(problem?.code).toBe("JSON_SYNTAX");
    expect(problem?.range).toEqual({ offset: text.indexOf('"bar"'), length: 5 });
  });

  it("does not call a doubled comma inside an array a trailing comma", () => {
    const { problems } = checkSpec("[1,,2]");
    expect(problems).toEqual([
      {
        severity: "error",
        code: "JSON_SYNTAX",
        message: expect.not.stringMatching(/trailing comma/i),
        range: { offset: 3, length: 1 },
      },
    ]);
  });

  it("says JSON does not allow a block comment", () => {
    const text = '{"mark": "bar" /* note */}';
    expect(checkSpec(text).problems).toEqual([
      {
        severity: "error",
        code: "JSON_SYNTAX",
        message: expect.stringMatching(/JSON does not allow comments/i),
        range: { offset: text.indexOf("/*"), length: "/* note */".length },
      },
    ]);
  });

  it("returns sugar warnings alongside the problems of an invalid spec", () => {
    const text = JSON.stringify({ $schema: "https://example.com/s.json", ...BAR, mark: "nope" });
    const result = checkSpec(text);
    expect(result.problems.map((p) => p.code)).toEqual(["INVALID_VALUE"]);
    expect(result.warnings).toEqual([
      { severity: "warning", code: "WARNING", message: expect.stringContaining("$schema") },
    ]);
    expect(result.spec).toBeUndefined();
  });
});
