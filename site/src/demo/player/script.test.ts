/**
 * A script's timeline: where each step starts and how long it takes at a
 * given pace, how a target is named, and the durations refused.
 */
import { describe, expect, it } from "vitest";
import {
  chapter,
  click,
  compileScript,
  DEFAULT_TIMING,
  describeTarget,
  drag,
  dropFile,
  hover,
  move,
  paste,
  settle,
  type,
  wait,
} from "./script";

const title = { role: "textbox", name: "Title" };
const grouped = { role: "button", name: "Grouped column" };
const pace = { moveMs: 100, pressMs: 20, perCharacterMs: 10 };

describe("compileScript", () => {
  it("lays every kind of step back to back, clicks and typing including their travel", () => {
    const steps = [
      move(grouped),
      click(grouped),
      wait(250),
      type(title, "Abc"),
      settle(),
      click(grouped),
    ];
    expect(compileScript(steps, pace)).toEqual({
      chapters: [],
      steps: [
        { step: steps[0], startMs: 0, durationMs: 100 },
        { step: steps[1], startMs: 100, durationMs: 120 },
        { step: steps[2], startMs: 220, durationMs: 250 },
        { step: steps[3], startMs: 470, durationMs: 130 },
        { step: steps[4], startMs: 600, durationMs: 0 },
        { step: steps[5], startMs: 600, durationMs: 120 },
      ],
      durationMs: 720,
      timing: { ...DEFAULT_TIMING, ...pace },
    });
  });

  it("carries each caption without changing the compiled timeline", () => {
    const plain = [click(grouped), type(title, "Ab"), drag(grouped, { x: 12, y: 0 }, 400)];
    const captioned = [
      click(grouped, { caption: "Chart type" }),
      type(title, "Ab", { caption: "Heading" }),
      drag(grouped, { x: 12, y: 0 }, 400, { caption: "Resize" }),
    ];
    expect(captioned).toEqual([
      { kind: "click", target: grouped, caption: "Chart type" },
      { kind: "type", target: title, text: "Ab", caption: "Heading" },
      { kind: "drag", target: grouped, by: { x: 12, y: 0 }, ms: 400, caption: "Resize" },
    ]);
    const plainTimeline = compileScript(plain, pace);
    expect(compileScript(captioned, pace)).toEqual({
      ...plainTimeline,
      steps: plainTimeline.steps.map((entry, index) => ({ ...entry, step: captioned[index] })),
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

  it("times hover as travel plus its hold and refuses invalid holds", () => {
    const step = hover(grouped, 450);
    expect(compileScript([step], pace)).toEqual({
      chapters: [],
      steps: [{ step, startMs: 0, durationMs: 550 }],
      durationMs: 550,
      timing: { ...DEFAULT_TIMING, ...pace },
    });
    for (const invalid of [-1, Number.NaN, Number.POSITIVE_INFINITY])
      expect(() => compileScript([hover(grouped, invalid)])).toThrow(/Step 1's hover/);
  });

  it("types at the per-character pace, counting characters rather than UTF-16 units", () => {
    const timeline = compileScript([type(title, "Amazon “now”")], pace);
    expect(timeline.durationMs).toBe(100 + 12 * 10);
  });

  it("keeps the landing page's pace for every field the caller leaves out", () => {
    const timeline = compileScript([click(grouped)], { pressMs: 0 });
    expect(timeline.timing).toEqual({ ...DEFAULT_TIMING, pressMs: 0 });
    expect(timeline.durationMs).toBe(DEFAULT_TIMING.moveMs);
  });

  it("gives an empty script an empty timeline", () => {
    expect(compileScript([])).toEqual({
      chapters: [],
      steps: [],
      durationMs: 0,
      timing: DEFAULT_TIMING,
    });
  });

  it("refuses a negative or endless wait, naming the step", () => {
    expect(() => compileScript([move(grouped), wait(-1)])).toThrow(
      new RangeError(
        "Step 2's wait is -1 ms; a demo duration must be a finite number of 0 or more.",
      ),
    );
    expect(() => compileScript([wait(Number.POSITIVE_INFINITY)])).toThrow(
      /Step 1's wait is Infinity ms/,
    );
  });

  it("refuses a timing value that is not a duration, naming the field", () => {
    expect(() => compileScript([], { perCharacterMs: Number.NaN })).toThrow(
      new RangeError(
        "The timing's perCharacterMs is NaN ms; a demo duration must be a finite number of 0 or more.",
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

describe("chapter timelines", () => {
  it("adds the hold only between chapters and keeps flat scripts back to back", () => {
    const checkpoint = { calls: [], ui: { tab: "Data" } };
    const first = paste(title, "abc");
    const second = dropFile(grouped, { name: "data.csv", type: "text/csv" });
    const timing = { ...DEFAULT_TIMING, ...pace, chapterHoldMs: 600 };
    expect(
      compileScript(
        [chapter("Paste", [first], checkpoint), chapter("Drop", [second], checkpoint)],
        pace,
      ),
    ).toEqual({
      chapters: [
        { caption: "Paste", startStep: 0, startMs: 0, checkpoint },
        { caption: "Drop", startStep: 1, startMs: 720, checkpoint },
      ],
      steps: [
        { step: first, startMs: 0, durationMs: 120 },
        { step: second, startMs: 720, durationMs: 120 },
      ],
      durationMs: 840,
      timing,
    });
    expect(compileScript([first, second], pace)).toEqual({
      chapters: [],
      steps: [
        { step: first, startMs: 0, durationMs: 120 },
        { step: second, startMs: 120, durationMs: 120 },
      ],
      durationMs: 240,
      timing,
    });
    expect(
      compileScript(
        [chapter("Paste", [first], checkpoint), chapter("Drop", [second], checkpoint)],
        { ...pace, chapterHoldMs: 25 },
      ).durationMs,
    ).toBe(265);
  });
  it("refuses an empty chapter with its caption", () => {
    expect(() => compileScript([chapter("Paste a table", [], { calls: [] })])).toThrow(RangeError);
    expect(() => compileScript([chapter("Paste a table", [], { calls: [] })])).toThrow(
      new RangeError('The chapter "Paste a table" is empty.'),
    );
  });
});
