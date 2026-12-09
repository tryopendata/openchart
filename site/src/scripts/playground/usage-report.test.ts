import type { VizSpec } from "@opendata-ai/openchart-core";
import { describe, expect, it } from "vitest";
import type { EventName, EventProps } from "../../lib/events";
import type { Problem } from "./types";
import { createUsageReport } from "./usage-report";

function setup() {
  const sent: Array<[EventName, EventProps | undefined]> = [];
  const usage = createUsageReport((event, props) => sent.push([event, props]));
  return { sent, usage };
}

const spec = (value: object) => value as VizSpec;
const problem = (code: string, message = "Something is off"): Problem => ({
  severity: "error",
  code,
  message,
});

describe("createUsageReport", () => {
  it("reports where the load's text came from", () => {
    const { sent, usage } = setup();

    usage.opened("src");

    expect(sent).toEqual([["playground_opened", { source: "src" }]]);
  });

  it("reports only the first successful render's kind", () => {
    const { sent, usage } = setup();

    usage.rendered(spec({ type: "table", data: [], columns: [] }));
    usage.rendered(spec({ mark: "line", data: [] }));

    expect(sent).toEqual([["playground_rendered", { kind: "table" }]]);
  });

  it.each([
    ["a mark spec", { mark: "bar", data: [] }, "chart"],
    ["a layer", { layer: [{ mark: "line" }] }, "layer"],
    ["a geo map", { type: "map", data: [] }, "geo"],
    ["a race", { type: "race", data: [] }, "race"],
    // Object.prototype keys must not read as kinds.
    ["a mark spec typed constructor", { type: "constructor", mark: "line", data: [] }, "chart"],
    ["a mark spec typed toString", { type: "toString", mark: "line", data: [] }, "chart"],
  ])("reports %s as %s", (_name, value, kind) => {
    const { sent, usage } = setup();

    usage.rendered(spec(value));

    expect(sent).toEqual([["playground_rendered", { kind }]]);
  });

  it("reports each problem code once per load, with the code only", () => {
    const { sent, usage } = setup();

    usage.problems([problem("JSON_SYNTAX", "Unexpected token near secret text")]);
    usage.problems([problem("JSON_SYNTAX"), problem("UNKNOWN_FIELD")]);
    usage.problems([]);
    usage.problems([problem("UNKNOWN_FIELD"), problem("UNKNOWN_FIELD")]);

    expect(sent).toEqual([
      ["playground_problem", { code: "JSON_SYNTAX" }],
      ["playground_problem", { code: "UNKNOWN_FIELD" }],
    ]);
  });

  it("reports every Copy link", () => {
    const { sent, usage } = setup();

    usage.linkCopied();
    usage.linkCopied();

    expect(sent).toEqual([
      ["playground_link_copied", undefined],
      ["playground_link_copied", undefined],
    ]);
  });
});
