/** Compile the examples as the site does and check the routes, keys and warnings readers get. */
import {
  type CompileOptions,
  contrastRatio,
  isGeoMapSpec,
  type VizSpec,
} from "@opendata-ai/openchart-core";
import { compileGeoMap } from "@opendata-ai/openchart-engine";
import { describe, expect, it } from "vitest";
import { chartTheme } from "../../lib/demo/chart-theme";
import { validateDemoControls } from "../../lib/demo/controls";
import { InvalidDemoError, validateDemo } from "../../lib/demo/validate";
import type { DemoDef } from "../types";
import { bundledFlows } from "./flow-bundled";
import { coloredFlows } from "./flow-color";
import { coordinateFlows } from "./flow-coordinates";
import { greatCircleFlows } from "./flow-great-circle";
import { migrationFlows } from "./flow-migration";
import { movingFlows } from "./flow-motion";
import { unplacedFlows } from "./flow-unplaced";

function compile(
  demo: DemoDef,
  width = 720,
  spec: VizSpec = demo.spec,
  options?: Pick<CompileOptions, "theme" | "darkMode">,
) {
  if (!isGeoMapSpec(spec)) throw new Error(`Demo "${demo.id}" must be a map.`);
  validateDemo(demo.id, spec);
  return compileGeoMap(spec, {
    width,
    height: (width < 640 ? demo.phoneHeight : undefined) ?? demo.height ?? 400,
    ...options,
  });
}

const routes = [
  "California to Texas",
  "New York to New Jersey",
  "New York to Florida",
  "Florida to Georgia",
  "California to Arizona",
  "California to Nevada",
  "Florida to Texas",
  "Texas to California",
  "Georgia to Florida",
  "New Jersey to New York",
  "California to Washington",
  "New York to Pennsylvania",
  "Texas to Florida",
  "Florida to North Carolina",
  "New Jersey to Florida",
];

describe.each([720, 375])("flow maps at %ipx", (width) => {
  it("flow-migration draws all 15 routes and highlights California to Texas", () => {
    const layout = compile(migrationFlows, width);
    expect(layout.warnings).toEqual([]);
    expect(layout.lineMarks.map(({ key, stroke }) => [key, stroke])).toEqual(
      routes.map((route, index) => [route, index === 0 ? "#b74925" : "#718394"]),
    );
    expect(layout.lineCategoricalLegend).toBeNull();
    expect(layout.lineSizeLegend?.title).toBe("People");
    expect(
      layout.labels?.initialOverlay.labels.map(({ id, block }) => [
        id,
        block.lines.map(({ text }) => text),
      ]),
    ).toEqual([["line:California to Texas", ["82,481"]]]);
    expect(
      layout.tooltipDescriptors
        .get("line:California to Texas")
        ?.fields.map(({ label, value }) => [label, value]),
    ).toEqual([
      ["From", "California"],
      ["To", "Texas"],
      ["Estimated movers", "82,481"],
    ]);
  });

  it("flow-coordinates places two straight routes with arrowheads", () => {
    const layout = compile(coordinateFlows, width);
    expect(layout.warnings).toEqual([]);
    expect(
      layout.lineMarks.map(({ data, curve, head }) => [data.route, curve, Boolean(head)]),
    ).toEqual([
      ["Westbound", "straight", true],
      ["Eastbound", "straight", true],
    ]);
  });

  it("flow-great-circle draws all three city pairs as great circles", () => {
    const layout = compile(greatCircleFlows, width);
    expect(layout.warnings).toEqual([]);
    expect(layout.lineMarks.map(({ data, curve }) => [data.route, curve])).toEqual([
      ["Paris to Tokyo", "great-circle"],
      ["New York to London", "great-circle"],
      ["Cape Town to Sydney", "great-circle"],
    ]);
  });

  it("flow-bundled places all four routes from California", () => {
    const layout = compile(bundledFlows, width);
    expect(layout.warnings).toEqual([]);
    expect(layout.lineMarks.map(({ data, bundled }) => [data.to, Boolean(bundled)])).toEqual([
      ["Texas", true],
      ["Alabama", true],
      ["Louisiana", true],
      ["Washington", false],
    ]);
  });

  it("flow-color draws all three routes in each state and changes the color key", () => {
    validateDemoControls(coloredFlows);
    const specs = [
      coloredFlows.spec,
      ...(coloredFlows.controls?.states?.others ?? []).map(({ spec }) => spec),
    ];
    expect(
      specs.map((spec) => {
        const layout = compile(coloredFlows, width, spec);
        return {
          routes: layout.lineMarks.map(({ data }) => `${data.from} to ${data.to}`),
          warnings: layout.warnings,
          nominal: layout.lineCategoricalLegend?.entries.map(({ label }) => label),
          quantitative: layout.lineContinuousLegend?.textRows?.map(({ text }) => text),
        };
      }),
    ).toEqual([
      { routes: routes.slice(0, 3), warnings: [], nominal: undefined, quantitative: undefined },
      {
        routes: routes.slice(0, 3),
        warnings: [],
        nominal: ["California", "New York"],
        quantitative: undefined,
      },
      {
        routes: routes.slice(0, 3),
        warnings: [],
        nominal: undefined,
        quantitative: ["Estimated movers"],
      },
    ]);
  });

  it("flow-motion keeps both route keys when one destination and its volume change", () => {
    validateDemoControls(movingFlows);
    const specs = [
      movingFlows.spec,
      ...(movingFlows.controls?.states?.others ?? []).map(({ spec }) => spec),
    ];
    expect(
      specs.map((spec) => {
        const layout = compile(movingFlows, width, spec);
        return {
          warnings: layout.warnings,
          routes: layout.lineMarks.map(({ key, data }) => [key, data.to, data.loads]),
        };
      }),
    ).toEqual([
      {
        warnings: [],
        routes: [
          ["Eastern depot", "Ohio", 14],
          ["Western depot", "Nevada", 10],
        ],
      },
      {
        warnings: [],
        routes: [
          ["Western depot", "Utah", 24],
          ["Eastern depot", "Ohio", 14],
        ],
      },
    ]);
  });

  it("flow-unplaced draws the matched route and names the omitted route in its warning", () => {
    const layout = compile(unplacedFlows, width);
    expect(layout.lineMarks.map(({ key, data }) => [key, data.to])).toEqual([["East", "Florida"]]);
    expect(layout.warnings).toEqual([
      {
        code: "UNPLACED_LINES",
        message: "1 flow line row(s) could not be drawn. Keys: West.",
        context: { count: 1, keys: ["West"] },
      },
    ]);
  });
});

describe.each([12, 14])("flow labels and width key at %ipx tick size", (axisTick) => {
  it.each([330, 360, 680])(
    "keeps the highlighted count, width key and priority labels at %ipx",
    (width) => {
      const options = { theme: { fonts: { sizes: { axisTick } } } };
      const migration = compile(migrationFlows, width, migrationFlows.spec, options);
      expect(
        migration.labels?.initialOverlay.labels.flatMap(({ block }) =>
          block.lines.map(({ text }) => text),
        ),
      ).toEqual(["82,481"]);
      expect(migration.lineSizeLegend?.title).toBe("People");

      const bundled = compile(bundledFlows, width, bundledFlows.spec, options);
      expect(
        bundled.labels?.initialOverlay.labels
          .flatMap(({ block }) => block.lines.map(({ text }) => text))
          .sort(),
      ).toEqual(["Alabama", "Louisiana", "Texas", "Washington"]);
    },
  );
});

it("gives the fixed-color routes at least 3:1 contrast against the basemap in both themes", () => {
  for (const darkMode of [false, true]) {
    const layout = compile(coloredFlows, 375, coloredFlows.spec, {
      darkMode,
      theme: chartTheme(darkMode),
    });
    const fills = new Set(layout.features.map(({ fill }) => fill));
    expect(fills.size).toBeGreaterThan(0);
    for (const { stroke, strokeOpacity } of layout.lineMarks) {
      expect.soft(strokeOpacity).toBe(1);
      for (const fill of fills) expect.soft(contrastRatio(stroke, fill)).toBeGreaterThanOrEqual(3);
    }
  }
});

it("rejects a misspelled destination column through build validation", () => {
  const { id, spec } = migrationFlows;
  if (!isGeoMapSpec(spec) || !spec.lines) throw new Error(`Demo "${id}" must have flows.`);
  const badSpec = {
    ...spec,
    lines: { ...spec.lines, feature2: { field: "too", type: "nominal" } },
  };
  const validate = () => validateDemo(id, badSpec);
  expect(validate).toThrow(InvalidDemoError);
  expect(validate).toThrow(
    '/lines/feature2/field: Spec error: lines.feature2.field "too" does not exist',
  );
});
