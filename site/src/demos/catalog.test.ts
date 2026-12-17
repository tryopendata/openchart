// Every demo on the site, checked in one place: a spec that fails validation
// would otherwise only surface as a failed page build.
import { isGeoMapSpec, MARK_TYPES } from "@opendata-ai/openchart-core";
import { describe, expect, it } from "vitest";
import { validateDemo } from "../lib/demo/validate";
import { allDemos } from "./registry";

describe("registered demos", () => {
  const demos = allDemos();

  it("has demos", () => {
    expect(demos.length).toBeGreaterThan(0);
  });

  it.each(demos.map((demo) => [demo.id, demo] as const))("%s has a valid spec", (id, demo) => {
    expect(() => validateDemo(id, demo.spec)).not.toThrow();
  });

  it.each(demos.map((demo) => [demo.id, demo] as const))("%s names its source", (_id, demo) => {
    expect(demo.source.label.trim()).not.toBe("");
  });

  const withStates = demos.filter((demo) => demo.controls?.states);
  const withControls = demos.filter((demo) => demo.controls);

  it("has demos with states and with controls to check", () => {
    expect(withStates.length).toBeGreaterThan(0);
    expect(withControls.length).toBeGreaterThan(withStates.length);
  });

  it.each(withStates.map((demo) => [demo.id, demo] as const))(
    "%s has a valid spec for every state",
    (id, demo) => {
      for (const state of demo.controls?.states?.others ?? []) {
        expect(() => validateDemo(`${id} (${state.label})`, state.spec)).not.toThrow();
      }
    },
  );

  it.each(withControls.map((demo) => [demo.id, demo] as const))(
    "%s puts controls on a chart or layer spec, or state buttons or a scroll story alone on a map",
    (_id, demo) => {
      const keys = Object.keys(demo.controls ?? {}).join();
      const statesOnly = keys === "states" || keys === "story";
      const map = isGeoMapSpec(demo.spec) && statesOnly && demo.mount === undefined;
      expect("mark" in demo.spec || "layer" in demo.spec || map).toBe(true);
    },
  );

  it("has a map demo whose state buttons switch between map specs", () => {
    const maps = withStates.filter((demo) => isGeoMapSpec(demo.spec));
    expect(maps.map(({ id }) => id)).toContain("maps/earthquake-tour");
    for (const demo of maps) {
      expect(demo.controls?.states?.others.every(({ spec }) => isGeoMapSpec(spec))).toBe(true);
    }
  });
});

it("covers the public marks and specialized mount families in the demo index", () => {
  const marks = new Set<string>();
  const mounts = new Set<string>();
  function record(spec: unknown) {
    if (!spec || typeof spec !== "object") return;
    if ("layer" in spec && Array.isArray(spec.layer)) {
      spec.layer.forEach(record);
    } else if ("mark" in spec && !("type" in spec)) {
      const mark = spec.mark;
      if (typeof mark === "string") marks.add(mark);
      else if (mark && typeof mark === "object" && "type" in mark) marks.add(String(mark.type));
    } else if ("type" in spec) {
      mounts.add(String(spec.type));
    }
  }
  for (const demo of allDemos()) {
    record(demo.spec);
    for (const state of demo.controls?.states?.others ?? []) record(state.spec);
  }
  expect(marks).toEqual(new Set(MARK_TYPES));
  expect(mounts).toEqual(
    new Set(["barlist", "graph", "map", "race", "sankey", "table", "tilemap"]),
  );
});
