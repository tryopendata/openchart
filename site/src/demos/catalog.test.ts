// Every demo on the site, checked in one place: a spec that fails validation
// would otherwise only surface as a failed page build.
import { isGeoMapSpec } from "@opendata-ai/openchart-core";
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
