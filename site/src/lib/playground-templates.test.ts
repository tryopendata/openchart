import { isRaceSpec, type VizSpec } from "@opendata-ai/openchart-core";
import { validateSpec } from "@opendata-ai/openchart-engine";
import { describe, expect, it } from "vitest";
import { demoSpec, getDemo } from "../demos/registry";
import { playgroundTemplates, TEMPLATE_IDS } from "./playground-templates";

const MAX_SPEC_BYTES = 20 * 1024;

/** The kind a reader would name: line chart, table, map, sankey, race, and so on. */
function kindOf(spec: VizSpec): string {
  if (isRaceSpec(spec)) return "race";
  const { type, mark } = spec as { type?: string; mark?: string | { type?: string } };
  if (type) return type === "tilemap" ? "map" : type;
  return typeof mark === "string" ? mark : (mark?.type ?? "chart");
}

const templates = TEMPLATE_IDS.length > 0 ? playgroundTemplates() : [];

describe("template registry ids", () => {
  it("offers six to eight templates", () => {
    expect(TEMPLATE_IDS.length).toBeGreaterThanOrEqual(6);
    expect(TEMPLATE_IDS.length).toBeLessThanOrEqual(8);
  });

  it("names only registered demos, each once", () => {
    expect(TEMPLATE_IDS).not.toHaveLength(0);
    for (const id of TEMPLATE_IDS) expect(() => getDemo(id)).not.toThrow();
    expect(new Set(TEMPLATE_IDS).size).toBe(TEMPLATE_IDS.length);
  });
});

describe("playgroundTemplates", () => {
  it("returns one template per id, in order, titled as the demo is", () => {
    expect(TEMPLATE_IDS).not.toHaveLength(0);
    expect(templates.map(({ id, title }) => ({ id, title }))).toEqual(
      TEMPLATE_IDS.map((id) => ({ id, title: getDemo(id).title })),
    );
  });

  it("holds the demo's spec as two-space indented JSON", () => {
    expect(templates).not.toHaveLength(0);
    for (const { id, text } of templates) {
      expect(text, id).toBe(JSON.stringify(demoSpec(id), null, 2));
    }
  });

  it("parses every template to a valid spec under 20 KB", () => {
    expect(templates).not.toHaveLength(0);
    for (const { id, text } of templates) {
      const spec = JSON.parse(text);
      expect(Buffer.byteLength(JSON.stringify(spec)), id).toBeLessThan(MAX_SPEC_BYTES);
      expect(validateSpec(spec).errors, id).toEqual([]);
    }
  });

  it("covers a line chart, a table, a map, a sankey and a race", () => {
    const kinds = new Set(templates.map(({ text }) => kindOf(JSON.parse(text))));

    for (const kind of ["line", "table", "map", "sankey", "race"]) {
      expect([...kinds], `kinds offered: ${[...kinds].join(", ")}`).toContain(kind);
    }
  });
});
