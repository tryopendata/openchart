// @vitest-environment node
/** The fixture helpers the mock dashboards share. */
import { describe, expect, it } from "vitest";
import {
  addDays,
  addSeconds,
  createRandom,
  percentDelta,
  slide,
  walk,
  walkSeries,
} from "./fixture";

describe("createRandom", () => {
  it("repeats its sequence for a seed and stays in [0, 1)", () => {
    const a = createRandom(7);
    const b = createRandom(7);
    const draws = Array.from({ length: 200 }, () => a());
    expect(Array.from({ length: 200 }, () => b())).toEqual(draws);
    expect(draws.every((value) => value >= 0 && value < 1)).toBe(true);
  });

  it("gives another sequence for another seed", () => {
    expect(createRandom(1)()).not.toBe(createRandom(2)());
  });
});

describe("walk", () => {
  it("stays within its bounds however far it wanders", () => {
    const values = walkSeries(5, 500, createRandom(3), { volatility: 4, min: 0, max: 10 });
    expect(values).toHaveLength(500);
    expect(Math.min(...values)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...values)).toBeLessThanOrEqual(10);
  });

  it("moves by at most its volatility plus drift in one step", () => {
    const random = createRandom(9);
    for (let i = 0; i < 200; i++) {
      expect(Math.abs(walk(100, random, { volatility: 2, drift: 1 }) - 101)).toBeLessThanOrEqual(2);
    }
  });
});

describe("slide", () => {
  it("drops the oldest reading and adds the new one, keeping the window's length", () => {
    const values = [1, 2, 3];
    expect(slide(values, 4)).toEqual([2, 3, 4]);
    expect(values).toEqual([1, 2, 3]);
  });
});

describe("percentDelta", () => {
  it.each([
    ["a rise where higher is better", 100, 110, true, { text: "+10.0%", tone: "good" }],
    ["a rise where lower is better", 100, 110, false, { text: "+10.0%", tone: "bad" }],
    ["a fall where lower is better", 200, 150, false, { text: "−25.0%", tone: "good" }],
    ["a change that rounds to nothing", 100, 100.01, true, { text: "0.0%", tone: "flat" }],
    ["a start of zero", 0, 5, true, { text: "0.0%", tone: "flat" }],
  ] as const)("reads %s", (_, from, to, higherIsBetter, expected) => {
    expect(percentDelta(from, to, higherIsBetter)).toEqual(expected);
  });
});

describe("dates", () => {
  it("adds days across a month end", () => {
    expect(addDays("2026-03-30", 7)).toBe("2026-04-06");
  });

  it("adds seconds to a timestamp", () => {
    expect(addSeconds("2026-06-01T09:00:00Z", 70)).toBe("2026-06-01T09:01:10Z");
  });
});
