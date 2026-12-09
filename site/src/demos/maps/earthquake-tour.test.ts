/** The earthquake camera tour: every event in one region, and each region's camera target compiled by the engine. */
import { usgsEarthquakes202601 } from "@datasets/usgs-earthquakes-2026-01";
import { isGeoMapSpec, type VizSpec } from "@opendata-ai/openchart-core";
import { compileGeoMap } from "@opendata-ai/openchart-engine";
import { describe, expect, it } from "vitest";
import { validateDemoControls } from "../../lib/demo/controls";
import { validateDemo } from "../../lib/demo/validate";
import {
  earthquakeTour,
  QUAKE_REGIONS,
  regionOf,
  summarizeRegions,
  tourPoints,
  UnplacedEarthquakeError,
} from "./earthquake-tour";

const rows = usgsEarthquakes202601.data;
const states = earthquakeTour.controls?.states?.others ?? [];

function compile(spec: VizSpec) {
  if (!isGeoMapSpec(spec)) throw new Error("Expected a map spec.");
  const errors: string[] = [];
  const layout = compileGeoMap(spec, {
    width: 720,
    height: earthquakeTour.height ?? 400,
    onDiagnostic: ({ severity, message }) => {
      if (severity === "error") errors.push(message);
    },
  });
  expect(errors).toEqual([]);
  return layout;
}

function chrome(spec: VizSpec) {
  return (spec as { chrome?: { title?: string; subtitle?: string } }).chrome ?? {};
}

describe("earthquake regions", () => {
  it("puts each of the 33 events in exactly the region the issue lists", () => {
    const counts = new Map<unknown, number>();
    for (const { region } of tourPoints) counts.set(region, (counts.get(region) ?? 0) + 1);
    expect(tourPoints).toHaveLength(33);
    expect([...counts.keys()].sort()).toEqual(QUAKE_REGIONS.map(({ name }) => name).sort());
    expect(Object.fromEntries(counts)).toEqual({
      "Western Pacific": 15,
      "Southwest Pacific": 5,
      "The Americas": 5,
      "Mainland Asia": 2,
      "Ocean ridges and islands": 6,
    });
  });

  it.each([
    ["271 km ESE of Attu Station, Alaska", "The Americas"],
    ["south of the Fiji Islands", "Southwest Pacific"],
    ["Mauritius - Reunion region", "Ocean ridges and islands"],
    ["37 km SSW of Mendi, Papua New Guinea", "Western Pacific"],
  ])("places %s in %s", (place, region) => {
    expect(regionOf(place).name).toBe(region);
  });

  it("refuses an event whose place no region covers, naming the place", () => {
    expect(() => regionOf("near the coast of Chile")).toThrow(UnplacedEarthquakeError);
    expect(() => regionOf("near the coast of Chile")).toThrow(/"near the coast of Chile"/);
    expect(() => summarizeRegions([{ place: "Iceland", mag: 6 }])).toThrow(/"Iceland"/);
  });
});

describe("the camera tour demo", () => {
  it("validates, with a World state and one map state per region", () => {
    expect(() => validateDemo(earthquakeTour.id, earthquakeTour.spec)).not.toThrow();
    expect(() => validateDemoControls(earthquakeTour)).not.toThrow();
    expect(earthquakeTour.static).toBe(false);
    expect(earthquakeTour.controls?.states?.initialLabel).toBe("World");
    expect(states.map(({ label }) => label)).toEqual(QUAKE_REGIONS.map(({ name }) => name));
  });

  it("shows the whole map first, on a Pacific-centered projection", () => {
    const layout = compile(earthquakeTour.spec);
    expect(layout.focus).toBeNull();
    const spec = earthquakeTour.spec;
    expect(isGeoMapSpec(spec) && spec.geo.projection).toEqual({
      type: "equalEarth",
      rotate: [-140, 0],
    });
  });

  it.each(states.map((state) => [state.label, state] as const))(
    "fits %s into under 40% of the map width",
    (label, state) => {
      const layout = compile(state.spec);
      const regionKeys = rows
        .filter(({ place }) => regionOf(place).name === label)
        .map(({ id }) => id);
      const focused = layout.pointMarks.filter(({ data }) => regionKeys.includes(String(data.id)));
      expect(focused).toHaveLength(regionKeys.length);
      const xs = focused.map(({ cx }) => cx);
      const pointSpan = Math.max(...xs) - Math.min(...xs);
      expect(layout.focus?.target.width).toBeCloseTo(pointSpan, 0);
      expect(pointSpan / layout.mapSize.width).toBeLessThan(0.4);
    },
  );

  it("states each finding with numbers computed from the rows", () => {
    expect(chrome(earthquakeTour.spec)).toEqual({
      title: "15 of the 33 earthquakes were in the Western Pacific",
      subtitle: "Earthquakes of magnitude 5.5 and above, January 2026",
    });
    expect(states.map(({ spec }) => chrome(spec))).toEqual([
      {
        title: "The largest earthquake in the Western Pacific was magnitude 6.4",
        subtitle: "15 of the 33 earthquakes of magnitude 5.5 and above, January 2026",
      },
      {
        title: "The largest earthquake in the Southwest Pacific was magnitude 6.0",
        subtitle: "5 of the 33 earthquakes of magnitude 5.5 and above, January 2026",
      },
      {
        title: "The largest earthquake in the Americas was magnitude 6.5",
        subtitle: "5 of the 33 earthquakes of magnitude 5.5 and above, January 2026",
      },
      {
        title: "The largest earthquake in mainland Asia was magnitude 5.6",
        subtitle: "2 of the 33 earthquakes of magnitude 5.5 and above, January 2026",
      },
      {
        title: "The largest earthquake on the ocean ridges and islands was magnitude 6.0",
        subtitle: "6 of the 33 earthquakes of magnitude 5.5 and above, January 2026",
      },
    ]);
  });
});
