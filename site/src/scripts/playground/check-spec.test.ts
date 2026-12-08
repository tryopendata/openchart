/**
 * Behavior of `checkSpec` on the text a reader types: JSON syntax, sugar,
 * the library's own validation, removed fields and race data. Runs the real
 * engine, so each verdict is the one the compiler would give.
 */
import { describe, expect, it } from "vitest";
import { checkSpec } from "./check-spec";
import { sugarSpecs } from "./fixtures/sugar-specs";
import type { SourceRange } from "./types";

const ROWS = [
  { category: "A", value: 3 },
  { category: "B", value: 7 },
];

const ENCODING = {
  x: { field: "category", type: "nominal" },
  y: { field: "value", type: "quantitative" },
};

const BAR = { mark: "bar", data: ROWS, encoding: ENCODING };

const MISSING_FIELD_ENCODING = { ...ENCODING, y: { field: "valeu", type: "quantitative" } };

function rangeText(text: string, range: SourceRange | undefined): string | undefined {
  return range && text.slice(range.offset, range.offset + range.length);
}

function raceSpec(rows: object[]): object {
  return {
    type: "race",
    mark: "bar",
    data: rows,
    encoding: { time: { field: "year" }, key: { field: "name" }, value: { field: "value" } },
  };
}

describe("checkSpec empty state", () => {
  it.each(["", "   ", "\n\t \n"])("reports nothing for %j", (text) => {
    const result = checkSpec(text);
    expect(result).toEqual({ problems: [], warnings: [] });
    expect(result.spec).toBeUndefined();
  });
});

describe("checkSpec JSON syntax", () => {
  it("returns one JSON_SYNTAX problem at the offending character for a missing colon", () => {
    const text = '{"mark" "bar"}';
    const { problems, spec, warnings } = checkSpec(text);
    expect(problems).toEqual([
      {
        severity: "error",
        code: "JSON_SYNTAX",
        message: expect.any(String),
        range: { offset: text.indexOf('"bar"'), length: 5 },
      },
    ]);
    expect(rangeText(text, problems[0]?.range)).toBe('"bar"');
    expect(spec).toBeUndefined();
    expect(warnings).toEqual([]);
  });

  it("returns a zero-length problem at the end of truncated text", () => {
    const text = '{"mark": "bar"';
    const { problems } = checkSpec(text);
    expect(problems).toEqual([
      {
        severity: "error",
        code: "JSON_SYNTAX",
        message: expect.any(String),
        range: { offset: text.length, length: 0 },
      },
    ]);
  });

  it("says JSON does not allow a comment, and points at the comment", () => {
    const text = '{\n  "mark": "bar" // the mark\n}';
    const { problems, spec } = checkSpec(text);
    expect(problems).toEqual([
      {
        severity: "error",
        code: "JSON_SYNTAX",
        message: expect.stringMatching(/JSON does not allow comments/i),
        range: { offset: text.indexOf("// the mark"), length: "// the mark".length },
      },
    ]);
    expect(spec).toBeUndefined();
  });

  it("says JSON does not allow a trailing comma in an array", () => {
    const text = "[1, 2,]";
    const { problems } = checkSpec(text);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatchObject({
      severity: "error",
      code: "JSON_SYNTAX",
      message: expect.stringMatching(/JSON does not allow trailing commas/i),
    });
    // The comma or the bracket that closes the list: either marks the spot.
    expect([",", "]"]).toContain(rangeText(text, problems[0]?.range));
  });

  it("says JSON does not allow a trailing comma in an object, whatever else the parser reports", () => {
    const text = '{"mark": "bar",}';
    const { problems } = checkSpec(text);
    expect(problems.length).toBeGreaterThan(0);
    for (const problem of problems) expect(problem.code).toBe("JSON_SYNTAX");
    expect(problems.map((p) => p.message)).toContainEqual(
      expect.stringMatching(/JSON does not allow trailing commas/i),
    );
  });
});

describe("checkSpec valid specs", () => {
  it("returns the parsed spec with no problems or warnings", () => {
    const result = checkSpec(JSON.stringify(BAR));
    expect(result.problems).toEqual([]);
    expect(result.warnings).toEqual([]);
    expect(result.spec).toMatchObject({ mark: "bar", encoding: ENCODING });
  });

  it("accepts a leading byte order mark", () => {
    const result = checkSpec(`﻿${JSON.stringify(BAR)}`);
    expect(result.problems).toEqual([]);
    expect(result.spec).toMatchObject({ mark: "bar" });
  });

  it("accepts data written as { values: [...] }", () => {
    const text = JSON.stringify({ ...BAR, data: { values: ROWS } }, null, 2);
    const result = checkSpec(text);
    expect(result.problems).toEqual([]);
    expect(result.spec).toBeDefined();
  });

  it("accepts a top-level title and subtitle", () => {
    const text = JSON.stringify({ ...BAR, title: "Sales", subtitle: "Units" });
    const result = checkSpec(text);
    expect(result.problems).toEqual([]);
    expect(result.warnings).toEqual([]);
    expect(result.spec).toBeDefined();
  });

  it.each(sugarSpecs.map(({ id, spec }) => [id, spec] as const))(
    "accepts the %s sugar fixture",
    (_id, spec) => {
      const result = checkSpec(JSON.stringify(spec, null, 2));
      expect(result.problems).toEqual([]);
      expect(result.warnings).toEqual([]);
      expect(result.spec).toBeDefined();
    },
  );

  it("keeps a __proto__ key as an own property of the checked spec", () => {
    const text =
      '{"mark":"bar","data":[{"category":"A","value":3}],' +
      '"encoding":{"x":{"field":"category","type":"nominal"},"y":{"field":"value","type":"quantitative"}},' +
      '"__proto__":{"x":1}}';
    const result = checkSpec(text);
    expect(result.problems).toEqual([]);
    expect(Object.hasOwn(result.spec as object, "__proto__")).toBe(true);
  });
});

describe("checkSpec warnings", () => {
  it("returns an ignored $schema as a warning and still returns the spec", () => {
    const result = checkSpec(JSON.stringify({ $schema: "https://example.com/s.json", ...BAR }));
    expect(result.problems).toEqual([]);
    expect(result.warnings).toEqual([
      { severity: "warning", code: "WARNING", message: expect.stringContaining("$schema") },
    ]);
    expect(result.spec).toBeDefined();
  });
});

describe("checkSpec validation problems", () => {
  it("reports a missing field with the engine's suggestion and the authored field value", () => {
    const text = JSON.stringify({ ...BAR, encoding: MISSING_FIELD_ENCODING }, null, 2);
    const { problems, spec } = checkSpec(text);
    expect(problems).toEqual([
      {
        severity: "error",
        code: "DATA_FIELD_MISSING",
        message: expect.stringContaining('"valeu"'),
        suggestion: expect.stringContaining('Did you mean "value"?'),
        path: "/encoding/y/field",
        range: { offset: text.indexOf('"valeu"'), length: '"valeu"'.length },
      },
    ]);
    expect(rangeText(text, problems[0]?.range)).toBe('"valeu"');
    expect(spec).toBeUndefined();
  });

  it("keeps ranges in the original text when a byte order mark leads it", () => {
    const text = `﻿${JSON.stringify({ ...BAR, encoding: MISSING_FIELD_ENCODING })}`;
    const { problems } = checkSpec(text);
    expect(problems.map((p) => p.code)).toEqual(["DATA_FIELD_MISSING"]);
    expect(rangeText(text, problems[0]?.range)).toBe('"valeu"');
  });

  it("judges the sugar-expanded spec, not the authored one, for data written as { values }", () => {
    const text = JSON.stringify(
      { ...BAR, data: { values: ROWS }, encoding: MISSING_FIELD_ENCODING },
      null,
      2,
    );
    const { problems } = checkSpec(text);
    expect(problems.map((p) => [p.code, p.path])).toEqual([
      ["DATA_FIELD_MISSING", "/encoding/y/field"],
    ]);
    expect(rangeText(text, problems[0]?.range)).toBe('"valeu"');
  });

  it("maps an error at /data/0 to the authored /data/values/0 row", () => {
    const text = JSON.stringify({ ...BAR, data: { values: [5, 6] } }, null, 2);
    const { problems } = checkSpec(text);
    expect(problems).toEqual([
      {
        severity: "error",
        code: "INVALID_TYPE",
        message: expect.stringContaining("plain object"),
        suggestion: expect.any(String),
        path: "/data/0",
        range: { offset: text.indexOf("5"), length: 1 },
      },
    ]);
  });

  it("reports a removed v9 annotation type at its path, not as SUGAR_FAILED", () => {
    const text = JSON.stringify({ ...BAR, annotations: [{ type: "rule", y: 5 }] }, null, 2);
    const { problems, spec } = checkSpec(text);
    expect(problems).toEqual([
      {
        severity: "error",
        code: "INVALID_VALUE",
        message: expect.stringContaining("removed in v9"),
        suggestion: expect.any(String),
        path: "/annotations/0/type",
        range: { offset: text.indexOf('"rule"'), length: '"rule"'.length },
      },
    ]);
    expect(problems.some((p) => p.code === "SUGAR_FAILED")).toBe(false);
    expect(spec).toBeUndefined();
  });

  it.each([
    ["an array", "[1, 2]"],
    ["a number", "42"],
    ["null", "null"],
  ])("reports %s as not a spec object, over the whole text", (_name, text) => {
    const { problems, spec } = checkSpec(text);
    expect(problems).toEqual([
      {
        severity: "error",
        code: "INVALID_TYPE",
        message: expect.stringContaining("non-null object"),
        suggestion: expect.any(String),
        path: "",
        range: { offset: 0, length: text.length },
      },
    ]);
    expect(spec).toBeUndefined();
  });

  it("reports an unknown type at the whole spec when the pointer points to nowhere", () => {
    const text = JSON.stringify({ type: "wat", data: ROWS });
    const { problems } = checkSpec(text);
    expect(problems).toEqual([
      {
        severity: "error",
        code: "MISSING_FIELD",
        message: expect.any(String),
        suggestion: expect.stringContaining('type: "table"'),
        path: "/mark",
        range: { offset: 0, length: text.length },
      },
    ]);
  });

  it("keeps INVALID_VALUE for a bad mark instead of calling it race data", () => {
    const text = JSON.stringify({ ...BAR, mark: "nope" });
    const { problems } = checkSpec(text);
    expect(problems.map((p) => [p.code, p.path])).toEqual([["INVALID_VALUE", "/mark"]]);
    expect(rangeText(text, problems[0]?.range)).toBe('"nope"');
  });
});

describe("checkSpec race specs", () => {
  const year2021 = [
    { year: 2021, name: "Alpine", value: 10 },
    { year: 2021, name: "Boreal", value: 12 },
  ];
  const year2022 = [
    { year: 2022, name: "Alpine", value: 14 },
    { year: 2022, name: "Boreal", value: 11 },
  ];

  it("returns the spec of a race whose data prepares", () => {
    const result = checkSpec(JSON.stringify(raceSpec([...year2021, ...year2022])));
    expect(result.problems).toEqual([]);
    expect(result.spec).toMatchObject({ type: "race" });
  });

  it("returns a RACE_DATA problem for rows prepareRace rejects", () => {
    const duplicate = { year: 2021, name: "Alpine", value: 10 };
    const text = JSON.stringify(raceSpec([duplicate, duplicate, ...year2022]));
    const { problems, spec } = checkSpec(text);
    expect(problems).toEqual([
      {
        severity: "error",
        code: "RACE_DATA",
        message: expect.stringContaining("Alpine"),
        path: "",
        range: { offset: 0, length: text.length },
      },
    ]);
    expect(spec).toBeUndefined();
  });
});
