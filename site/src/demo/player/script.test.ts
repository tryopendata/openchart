/** Checks timing for the wait, click and drag steps used by the landing page. */
import { describe, expect, it } from "vitest";
import { click, compileScript, DEFAULT_TIMING, describeTarget, drag, wait } from "./script";

const grouped = { role: "button", name: "Grouped column" };
const pace = { moveMs: 100, pressMs: 20 };

describe("compileScript", () => {
  it("lays waits, clicks and drags back to back with their travel and press time", () => {
    const steps = [wait(250), click(grouped), drag({ testId: "callout" }, { x: 12, y: 30 }, 400)];
    expect(compileScript(steps, pace)).toEqual({
      steps: [
        { step: steps[0], startMs: 0, durationMs: 250 },
        { step: steps[1], startMs: 250, durationMs: 120 },
        { step: steps[2], startMs: 370, durationMs: 520 },
      ],
      durationMs: 890,
      timing: pace,
    });
  });
  it("times a drag as its travel, its press and release, and the drag itself", () => {
    const steps = [drag(grouped, { x: 120, y: 0 }, 400), click(grouped)];
    expect(compileScript(steps, pace).steps).toEqual([
      { step: steps[0], startMs: 0, durationMs: 100 + 20 + 400 },
      { step: steps[1], startMs: 520, durationMs: 120 },
    ]);
    expect(() => compileScript([wait(1), drag(grouped, { x: 1, y: 0 }, -5)])).toThrow(
      /Step 2's drag is -5 ms/,
    );
  });
  it("keeps the landing page's pace for every field the caller leaves out", () => {
    const timeline = compileScript([click(grouped)], { pressMs: 0 });
    expect(timeline.timing).toEqual({ ...DEFAULT_TIMING, pressMs: 0 });
    expect(timeline.durationMs).toBe(DEFAULT_TIMING.moveMs);
  });
  it("gives an empty script an empty timeline", () => {
    expect(compileScript([])).toEqual({ steps: [], durationMs: 0, timing: DEFAULT_TIMING });
  });
  it("refuses a negative or endless wait, naming the step", () => {
    expect(() => compileScript([click(grouped), wait(-1)])).toThrow(
      new RangeError(
        "Step 2's wait is -1 ms; a demo duration must be a finite number of 0 or more.",
      ),
    );
    expect(() => compileScript([wait(Number.POSITIVE_INFINITY)])).toThrow(
      /Step 1's wait is Infinity ms/,
    );
  });
  it("refuses a timing value that is not a duration, naming the field", () => {
    expect(() => compileScript([], { pressMs: Number.NaN })).toThrow(
      new RangeError(
        "The timing's pressMs is NaN ms; a demo duration must be a finite number of 0 or more.",
      ),
    );
  });
});

describe("describeTarget", () => {
  it("names a target by role and its exact name or pattern", () => {
    expect(describeTarget(grouped)).toBe('button "Grouped column"');
    expect(describeTarget({ role: "link", name: /open the editor/i })).toBe(
      "link /open the editor/i",
    );
  });
});
