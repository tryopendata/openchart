/**
 * A landing demo's script as data, and its timing. A section writes its beats
 * in `src/landing/<id>.ts` with the step builders here; `compileScript` turns
 * them into a timeline the player runs. Everything here is pure: no DOM, no
 * clock, so the timing is unit-tested in Node.
 *
 * A target names a control the way a test finds it, by role and accessible
 * name inside the island, so renaming a control breaks the script's test
 * instead of leaving the pointer clicking nothing.
 */

/** Checkpoint calls are opaque until an island supplies its own interpreter. */
type OperationCall = unknown;

/** A control inside the island: its ARIA role and its accessible name (exact text, or a pattern). */
export type DemoTarget = {
  role: string;
  name: string | RegExp;
  /** Why the site lays this target over the chart; carried for the demo contract. */
  proxy?: string;
  /** Scope a repeated name to its named grid or panel. */
  within?: DemoTarget;
};

/** A distance on screen, in CSS px: right and down are positive. */
export type DemoOffset = { x: number; y: number };

/**
 * What a step may add to how it is shown. `caption` is the label the playbar
 * gives the step's control, in place of the control's accessible name.
 */
export type StepOptions = { caption?: string };

/** One beat of a script. */
export type DemoStep =
  | { kind: "move"; target: DemoTarget }
  | { kind: "hover"; target: DemoTarget; ms: number }
  | { kind: "scrollWithin"; container: DemoTarget; target: DemoTarget; ms: number }
  | { kind: "click"; target: DemoTarget; caption?: string }
  | { kind: "type"; target: DemoTarget; text: string; caption?: string }
  | {
      kind: "drag";
      target: DemoTarget;
      by: DemoOffset | ((element: HTMLElement) => DemoOffset);
      ms: number;
      caption?: string;
    }
  | { kind: "paste"; target: DemoTarget; text: string }
  | { kind: "dropFile"; target: DemoTarget; file: DemoFile }
  | { kind: "wait"; ms: number }
  | { kind: "settle" };

/** A file payload: text for plain files, or pre-parsed rows for fixtures such as XLSX. */
export type DemoFile = {
  name: string;
  type: string;
  text?: string;
  rows?: Record<string, unknown>[];
};
/** The project calls and UI at the start of a chapter. */
export type DemoCheckpoint = {
  calls: readonly OperationCall[];
  ui?: Readonly<Record<string, string>>;
};
export type DemoChapter = {
  caption: string;
  steps: readonly DemoStep[];
  checkpoint: DemoCheckpoint;
};
export type DemoScript = readonly DemoStep[] | readonly DemoChapter[];

/** Groups steps with the checkpoint to restore before playing them. */
export function chapter(
  caption: string,
  steps: readonly DemoStep[],
  checkpoint: DemoCheckpoint,
): DemoChapter {
  return { caption, steps, checkpoint };
}
/** Presses a target and hands its island the complete text, without DOM paste events. */
export function paste(target: DemoTarget, text: string): DemoStep {
  return { kind: "paste", target, text };
}
/** Carries a file to a target and hands it to the island, without DOM drop events. */
export function dropFile(target: DemoTarget, file: DemoFile): DemoStep {
  return { kind: "dropFile", target, file };
}

/** How long each kind of step takes, in milliseconds. */
export type DemoTiming = {
  /** The hold between chapters; flat scripts have no chapter holds. */
  chapterHoldMs: number;
  /** The pointer's travel to a target, whatever the distance. */
  moveMs: number;
  /** The press of a click, from the button going down to the click landing. */
  pressMs: number;
  /** Each character typed; 55 ms reads as a quick, steady typist. */
  perCharacterMs: number;
  /** The longest a settle waits for the island's redraw before the script fails. Not part of a step's duration. */
  settleTimeoutMs: number;
};

/** The pace the landing page plays at. */
export const DEFAULT_TIMING: DemoTiming = {
  chapterHoldMs: 600,
  moveMs: 700,
  pressMs: 180,
  perCharacterMs: 55,
  settleTimeoutMs: 5000,
};

/** A step with its place in the timeline. */
export type TimedStep = { step: DemoStep; startMs: number; durationMs: number };

/** A compiled script: its steps in order, the time they take together, and the pace it was compiled at. */
export type DemoTimeline = {
  chapters: { caption: string; startStep: number; startMs: number; checkpoint: DemoCheckpoint }[];
  steps: TimedStep[];
  durationMs: number;
  timing: DemoTiming;
};

/** Points the pointer at `target` without pressing it. */
export function move(target: DemoTarget): DemoStep {
  return { kind: "move", target };
}

/** Moves to a target and holds its hovered state for `ms`, without pressing or moving focus. */
export function hover(target: DemoTarget, ms = 1200): DemoStep {
  return { kind: "hover", target, ms };
}

/** Scrolls only the named container until its target is fully visible. */
export function scrollWithin(container: DemoTarget, target: DemoTarget, ms = 700): DemoStep {
  return { kind: "scrollWithin", container, target, ms };
}

/** Moves the pointer to `target` and clicks it, which runs the control's own handler. */
export function click(
  target: DemoTarget,
  options: StepOptions = {},
): Extract<DemoStep, { kind: "click" }> {
  return { kind: "click", target, ...options };
}

/** Moves the pointer to the field `target` and types `text` into it one character at a time. */
export function type(
  target: DemoTarget,
  text: string,
  options: StepOptions = {},
): Extract<DemoStep, { kind: "type" }> {
  return { kind: "type", target, text, ...options };
}

/**
 * Moves the pointer to `target`, presses it, drags it `by` over `ms` and lets
 * go. The island moves the control itself, through its `drag` handler.
 */
export function drag(
  target: DemoTarget,
  by: DemoOffset | ((element: HTMLElement) => DemoOffset),
  ms: number,
  options: StepOptions = {},
): Extract<DemoStep, { kind: "drag" }> {
  return { kind: "drag", target, by, ms, ...options };
}

/** Holds still for `ms` milliseconds. */
export function wait(ms: number): DemoStep {
  return { kind: "wait", ms };
}

/** Waits for the island's chart to finish redrawing (its `settle` handler) before the next step. */
export function settle(): DemoStep {
  return { kind: "settle" };
}

/** A target as a sentence names it: `button "Grouped column"`, or `textbox /title/i`. */
export function describeTarget(target: DemoTarget): string {
  const name = typeof target.name === "string" ? `"${target.name}"` : String(target.name);
  return `${target.role} ${name}`;
}

/**
 * How long one step takes. A click, a drag and a typed field include the
 * travel to their target; a drag also its press and release. A settle counts as zero: it lasts as long as the island's
 * redraw, which only the running page knows.
 */
function stepDuration(step: DemoStep, timing: DemoTiming): number {
  switch (step.kind) {
    case "move":
      return timing.moveMs;
    case "hover":
    case "scrollWithin":
      return timing.moveMs + step.ms;
    case "paste":
    case "dropFile":
    case "click":
      return timing.moveMs + timing.pressMs;
    case "type":
      return timing.moveMs + [...step.text].length * timing.perCharacterMs;
    case "drag":
      return timing.moveMs + timing.pressMs + step.ms;
    case "wait":
      return step.ms;
    case "settle":
      return 0;
  }
}

/** Throws a RangeError naming `what` when `ms` is not a finite, non-negative duration. */
function checkDuration(what: string, ms: number): void {
  if (!Number.isFinite(ms) || ms < 0) {
    throw new RangeError(
      `${what} is ${ms} ms; a demo duration must be a finite number of 0 or more.`,
    );
  }
}

/**
 * Gives each step its start time and duration, back to back from 0, at the
 * pace `timing` sets (any field left out keeps the landing page's pace).
 * @throws {RangeError} A wait, drag or timing value is negative or non-finite.
 */
export function compileScript(script: DemoScript, timing: Partial<DemoTiming> = {}): DemoTimeline {
  const pace = { ...DEFAULT_TIMING, ...timing };
  for (const [field, ms] of Object.entries(pace)) checkDuration(`The timing's ${field}`, ms);
  let clock = 0;
  const timed: TimedStep[] = [];
  const chapters: DemoTimeline["chapters"] = [];
  const append = (steps: readonly DemoStep[]) => {
    for (const step of steps) {
      const index = timed.length;
      if (step.kind === "wait") checkDuration(`Step ${index + 1}'s wait`, step.ms);
      if (step.kind === "scrollWithin") checkDuration(`Step ${index + 1}'s scroll`, step.ms);
      if (step.kind === "hover") checkDuration(`Step ${index + 1}'s hover`, step.ms);
      if (step.kind === "drag") checkDuration(`Step ${index + 1}'s drag`, step.ms);
      const durationMs = stepDuration(step, pace);
      timed.push({ step, startMs: clock, durationMs });
      clock += durationMs;
    }
  };
  for (const entry of script) {
    if ("steps" in entry) {
      if (!entry.steps.length) throw new RangeError(`The chapter "${entry.caption}" is empty.`);
      if (chapters.length) clock += pace.chapterHoldMs;
      chapters.push({
        caption: entry.caption,
        startStep: timed.length,
        startMs: clock,
        checkpoint: entry.checkpoint,
      });
      append(entry.steps);
    } else append([entry]);
  }
  return { steps: timed, chapters, durationMs: clock, timing: pace };
}
