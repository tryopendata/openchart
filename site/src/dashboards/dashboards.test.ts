// @vitest-environment node
/**
 * The contract every mock dashboard keeps, checked over a long run of fixture
 * readings: valid specs, the same tiles in the same order, a deterministic
 * start, and an `advance` that leaves the old state alone.
 */
import { validateSpec } from "@opendata-ai/openchart-engine";
import { describe, expect, it } from "vitest";
import { createRandom } from "./fixture";
import {
  DashboardModuleError,
  dashboardIds,
  getDashboard,
  UnknownDashboardError,
} from "./registry";
import type { DashboardTile } from "./types";

/** More readings than any window holds, so every series slides past its first state. */
const STEPS = 40;

const specOf = (tile: DashboardTile) => (tile.kind === "stat" ? tile.spark : tile.spec);
const ids = (tiles: readonly DashboardTile[]) => tiles.map((tile) => tile.id);

describe("the dashboard registry", () => {
  it("finds both docs dashboards by file name", () => {
    expect(dashboardIds).toEqual(["ops-board", "saas-overview"]);
  });

  it("names the known dashboards when asked for one that doesn't exist", () => {
    expect(() => getDashboard("nope")).toThrow(UnknownDashboardError);
    expect(() => getDashboard("nope")).toThrow(/Known dashboards: ops-board, saas-overview/);
  });

  it("exports its error for a module whose id differs from its file name", () => {
    expect(new DashboardModuleError("x")).toBeInstanceOf(Error);
  });
});

describe.each(dashboardIds)("the %s dashboard", (id) => {
  const def = getDashboard(id);

  function run(steps: number) {
    const random = createRandom(def.seed);
    const states = [def.initial()];
    for (let step = 0; step < steps; step++) {
      const prev = states.at(-1);
      states.push(def.advance(prev, random));
    }
    return states;
  }

  it("draws every tile with a valid spec at every reading", () => {
    for (const [step, state] of run(STEPS).entries()) {
      for (const tile of def.tiles(state)) {
        const { valid, errors } = validateSpec(specOf(tile));
        expect({ step, tile: tile.id, errors: valid ? [] : errors }).toEqual({
          step,
          tile: tile.id,
          errors: [],
        });
      }
    }
  });

  it("keeps the same tiles in the same order as readings arrive", () => {
    const first = ids(def.tiles(def.initial()));
    expect(new Set(first).size).toBe(first.length);
    for (const state of run(STEPS)) expect(ids(def.tiles(state))).toEqual(first);
  });

  it("starts from the same state every time, so the build and the browser agree", () => {
    expect(def.tiles(def.initial())).toEqual(def.tiles(def.initial()));
  });

  it("replays the same stream from its seed", () => {
    expect(run(10).map(def.tiles)).toEqual(run(10).map(def.tiles));
  });

  it("moves the headline numbers as readings arrive", () => {
    const values = (state: unknown) =>
      def.tiles(state).flatMap((tile) => (tile.kind === "stat" ? [tile.value] : []));
    const states = run(STEPS);
    expect(values(states.at(-1))).not.toEqual(values(states[0]));
  });

  it("leaves the previous state untouched when it advances", () => {
    const state = def.initial();
    const before = structuredClone(state);
    def.advance(state, createRandom(def.seed));
    expect(state).toEqual(before);
  });

  it("ticks no faster than once a second", () => {
    expect(def.intervalMs).toBeGreaterThanOrEqual(1000);
  });
});
