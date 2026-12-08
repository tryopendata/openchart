/** Demo spec validation, as the build runs it before rendering a figure. */
import { validateSpec } from "@opendata-ai/openchart-engine";
import { describe, expect, it } from "vitest";
import { fixtureBar } from "../../demos/fixtures/bar";
import { fixtureTable } from "../../demos/fixtures/table";
import { collectSpecProblems, InvalidDemoError, validateDemo } from "./validate";

describe("validateDemo", () => {
  it.each([fixtureBar, fixtureTable])("accepts the valid spec of $id", ({ id, spec }) => {
    expect(() => validateDemo(id, spec)).not.toThrow();
  });

  it("throws InvalidDemoError naming the demo and listing every problem", () => {
    const spec = { mark: "bar", data: [{ a: 1 }], encoding: { x: { field: "missing" } } };
    let thrown: unknown;
    try {
      validateDemo("comparison/broken", spec);
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(InvalidDemoError);
    const { message, problems } = thrown as InvalidDemoError;
    expect(problems.length).toBeGreaterThan(0);
    expect(message.split("\n")[0]).toBe('Demo "comparison/broken" has an invalid spec:');
    for (const problem of problems) expect(message).toContain(problem.message);
  });
});

it("prints the race data repair once when preparation fails", () => {
  const row = { year: 2022, name: "Alpine", value: 20 };
  expect(() =>
    validateDemo("duplicate-race", {
      type: "race",
      mark: "bar",
      data: [row, row],
      encoding: { time: { field: "year" }, key: { field: "name" }, value: { field: "value" } },
    }),
  ).toThrow(
    /^Demo "duplicate-race" has an invalid spec:\n- \(spec root\): 2 rows have name = 'Alpine' and year = 2022\. Aggregate them first so each key has one value per period\.$/,
  );
});

describe("collectSpecProblems", () => {
  const brokenBar = { mark: "bar", data: [{ a: 1 }], encoding: { x: { field: "missing" } } };
  const row = { year: 2022, name: "Alpine", value: 20 };
  const duplicateRace = {
    type: "race",
    mark: "bar",
    data: [row, row],
    encoding: { time: { field: "year" }, key: { field: "name" }, value: { field: "value" } },
  };

  it.each([fixtureBar, fixtureTable])(
    "returns no problems for the valid spec of $id",
    ({ spec }) => {
      expect(collectSpecProblems(spec)).toEqual([]);
    },
  );

  it("returns the validator's errors for an invalid spec", () => {
    const expected = validateSpec(brokenBar).errors;
    expect(expected.length).toBeGreaterThan(0);
    expect(collectSpecProblems(brokenBar)).toEqual(expected);
  });

  it("returns a spec that is not an object as the validator's INVALID_TYPE at the root", () => {
    expect(collectSpecProblems([1])).toEqual(validateSpec([1]).errors);
  });

  it("returns the race data error as one INVALID_VALUE at the spec root", () => {
    expect(collectSpecProblems(duplicateRace)).toEqual([
      {
        path: "",
        code: "INVALID_VALUE",
        message: expect.stringContaining("2 rows have name = 'Alpine' and year = 2022"),
        suggestion: "",
      },
    ]);
  });

  it("makes validateDemo throw InvalidDemoError listing the same problems", () => {
    for (const [id, spec] of [
      ["comparison/broken", brokenBar],
      ["comparison/duplicate-race", duplicateRace],
    ] as const) {
      let thrown: unknown;
      try {
        validateDemo(id, spec);
      } catch (error) {
        thrown = error;
      }
      expect(thrown).toBeInstanceOf(InvalidDemoError);
      expect((thrown as InvalidDemoError).problems).toEqual(collectSpecProblems(spec));
    }
  });

  it("keeps the race error as the cause of the InvalidDemoError", () => {
    let thrown: unknown;
    try {
      validateDemo("comparison/duplicate-race", duplicateRace);
    } catch (error) {
      thrown = error;
    }
    expect((thrown as InvalidDemoError).cause).toBeInstanceOf(Error);
  });
});
