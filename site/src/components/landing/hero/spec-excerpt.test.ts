/** Checks excerpt text and markers against the active and previous specs. */
import type { ChartSpec } from "@opendata-ai/openchart-core";
import { describe, expect, it } from "vitest";
import { buildHeroSpec, type HeroFormId, type HeroSpotlight } from "../../../landing/hero";
import { heroSpecExcerpt } from "./spec-excerpt";

const coal = buildHeroSpec("line", "Coal");
const gas = buildHeroSpec("line", "Gas");
const lineMark = '"mark": { "type": "line", "strokeWidth": 2 },';
const coalColor = '"encoding": { …, "color": { …, "highlight": [ "Coal" ] } }';
const gasColor = '"encoding": { …, "color": { …, "highlight": [ "Gas" ] } }';

const cases: {
  form: HeroFormId;
  spotlight: HeroSpotlight;
  rows: [number, string][];
}[] = [
  {
    form: "line",
    spotlight: "Coal",
    rows: [
      [1, lineMark],
      [1, "…"],
      [1, coalColor],
    ],
  },
  {
    form: "line",
    spotlight: "Gas",
    rows: [
      [1, lineMark],
      [1, "…"],
      [1, gasColor],
    ],
  },
  {
    form: "area",
    spotlight: "Coal",
    rows: [
      [1, '"mark": "area",'],
      [1, "…"],
      [1, coalColor],
    ],
  },
  {
    form: "facets",
    spotlight: "Coal",
    rows: [
      [1, lineMark],
      [1, "…"],
      [1, '"encoding": { "facet": { "field": "source", "columns": 3 },'],
      [2, '…, "color": { …, "highlight": [ "Coal" ] } }'],
    ],
  },
  {
    form: "table",
    spotlight: "Coal",
    rows: [
      [1, '"type": "table",'],
      [1, "…"],
      [1, '"columns": [ { "key": "source", …, "categoryColors": { "Coal": "#0d9488" } }, … ]'],
    ],
  },
  {
    form: "line",
    spotlight: "all",
    rows: [
      [1, lineMark],
      [1, "…"],
      [1, '"encoding": { …, "color": { "field": "source" } }'],
    ],
  },
  {
    form: "table",
    spotlight: "all",
    rows: [
      [1, '"type": "table",'],
      [1, "…"],
      [1, '"columns": [ { "key": "source", … }, … ]'],
    ],
  },
];

describe("hero spec excerpt", () => {
  it.each(cases)("shows the full excerpt for $form + $spotlight", ({ form, spotlight, rows }) => {
    const result = heroSpecExcerpt(buildHeroSpec(form, spotlight));
    const expected = [[0, "{"], ...rows, [0, "}"]].map(([depth, text]) => ({
      depth,
      text,
      added: false,
    }));
    expect(result.map(({ depth, text, added }) => ({ depth, text, added }))).toEqual(expected);
    expect(result.map((row) => row.tokens.map((token) => token.text).join(""))).toEqual(
      expected.map((row) => row.text),
    );
  });

  it("marks only the rewritten spotlight line, then clears markers on an unchanged spec", () => {
    expect(heroSpecExcerpt(gas, coal).map(({ text, added }) => ({ text, added }))).toEqual([
      { text: "{", added: false },
      { text: lineMark, added: false },
      { text: "…", added: false },
      { text: gasColor, added: true },
      { text: "}", added: false },
    ]);
    expect(heroSpecExcerpt(gas, gas).map(({ text, added }) => ({ text, added }))).toEqual([
      { text: "{", added: false },
      { text: lineMark, added: false },
      { text: "…", added: false },
      { text: gasColor, added: false },
      { text: "}", added: false },
    ]);
  });

  it("marks only the rewritten form line while preserving the spotlight", () => {
    expect(
      heroSpecExcerpt(buildHeroSpec("area", "Gas"), gas).map(({ text, added }) => ({
        text,
        added,
      })),
    ).toEqual([
      { text: "{", added: false },
      { text: '"mark": "area",', added: true },
      { text: "…", added: false },
      { text: gasColor, added: false },
      { text: "}", added: false },
    ]);
  });

  it("formats properties from the supplied chart spec", () => {
    const changed: ChartSpec = {
      mark: { type: "line", strokeWidth: 7 },
      data: [],
      encoding: {
        x: { field: "year", type: "temporal" },
        y: { field: "share", type: "quantitative" },
        color: { field: "source", type: "nominal", highlight: ["Solar"] },
      },
    };
    expect(heroSpecExcerpt(changed, coal).map(({ text, added }) => ({ text, added }))).toEqual([
      { text: "{", added: false },
      { text: '"mark": { "type": "line", "strokeWidth": 7 },', added: true },
      { text: "…", added: false },
      { text: '"encoding": { …, "color": { …, "highlight": [ "Solar" ] } }', added: true },
      { text: "}", added: false },
    ]);
  });
});
