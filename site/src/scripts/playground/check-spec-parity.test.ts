/**
 * Parity between the playground's verdict and the library's: for every registry
 * demo and every sugar fixture, `checkSpec` reports no problems exactly when the
 * kind's compile function does not throw at 600x400. A drift here means the
 * playground would accept a spec the library rejects, or the reverse.
 */
import {
  isBarListSpec,
  isGeoMapSpec,
  isGraphSpec,
  isLayerSpec,
  isRaceSpec,
  isSankeySpec,
  isTableSpec,
  isTileMapSpec,
  type VizSpec,
} from "@opendata-ai/openchart-core";
import {
  compileBarList,
  compileChart,
  compileGeoMap,
  compileGraph,
  compileLayer,
  compileSankey,
  compileTable,
  compileTileMap,
  prepareRace,
} from "@opendata-ai/openchart-engine";
import { describe, expect, it } from "vitest";
import { allDemos } from "../../demos/registry";
import { checkSpec } from "./check-spec";
import { sugarSpecs } from "./fixtures/sugar-specs";

const SIZE = { width: 600, height: 400 };

/** Runs the compile function the spec's kind mounts through. */
function compileForKind(spec: VizSpec): void {
  if (isRaceSpec(spec)) prepareRace(spec, {});
  else if (isTableSpec(spec)) compileTable(spec, SIZE);
  else if (isGraphSpec(spec)) compileGraph(spec, SIZE);
  else if (isSankeySpec(spec)) compileSankey(spec, SIZE);
  else if (isTileMapSpec(spec)) compileTileMap(spec, SIZE);
  else if (isGeoMapSpec(spec)) compileGeoMap(spec, SIZE);
  else if (isBarListSpec(spec)) compileBarList(spec, SIZE);
  else if (isLayerSpec(spec)) compileLayer(spec, SIZE);
  else compileChart(spec, SIZE);
}

function compiles(spec: VizSpec): boolean {
  try {
    compileForKind(spec);
    return true;
  } catch {
    return false;
  }
}

function checksClean(spec: VizSpec): boolean {
  return checkSpec(JSON.stringify(spec, null, 2)).problems.length === 0;
}

describe("checkSpec agrees with the compilers", () => {
  describe("registry demos", () => {
    it.each(allDemos().map(({ id, spec }) => [id, spec] as const))("%s", (_id, spec) => {
      expect(checksClean(spec)).toBe(compiles(spec));
    });
  });

  describe("sugar fixtures", () => {
    it.each(sugarSpecs.map(({ id, spec }) => [id, spec as unknown as VizSpec] as const))(
      "%s",
      (_id, spec) => {
        expect(compiles(spec)).toBe(true);
        expect(checksClean(spec)).toBe(true);
      },
    );
  });
});
