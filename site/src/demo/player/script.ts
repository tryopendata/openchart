/** Compiles the landing demos' wait, click and drag steps into a timed script. */
export type DemoTarget =
  | { testId: string }
  | { role: string; name: string | RegExp; within?: DemoTarget };

export type DemoOffset = { x: number; y: number };
export type DemoStep =
  | { kind: "click"; target: DemoTarget }
  | {
      kind: "drag";
      target: DemoTarget;
      by: DemoOffset | ((element: HTMLElement) => DemoOffset);
      ms: number;
    }
  | { kind: "wait"; ms: number };
export type DemoScript = readonly DemoStep[];
export type DemoTiming = { moveMs: number; pressMs: number };
export const DEFAULT_TIMING: DemoTiming = { moveMs: 700, pressMs: 180 };
export type TimedStep = { step: DemoStep; startMs: number; durationMs: number };
export type DemoTimeline = { steps: TimedStep[]; durationMs: number; timing: DemoTiming };

/** Travels to a control and runs its click handler. */
export function click(target: DemoTarget): Extract<DemoStep, { kind: "click" }> {
  return { kind: "click", target };
}

/** Sends the island each drag frame, followed by a committed drop. */
export function drag(
  target: DemoTarget,
  by: DemoOffset | ((element: HTMLElement) => DemoOffset),
  ms: number,
): Extract<DemoStep, { kind: "drag" }> {
  return { kind: "drag", target, by, ms };
}

export function wait(ms: number): DemoStep {
  return { kind: "wait", ms };
}

export function describeTarget(target: DemoTarget): string {
  if ("testId" in target) return `test id "${target.testId}"`;
  const name = typeof target.name === "string" ? `"${target.name}"` : String(target.name);
  return `${target.role} ${name}`;
}

function checkDuration(what: string, ms: number): void {
  if (!Number.isFinite(ms) || ms < 0)
    throw new RangeError(
      `${what} is ${ms} ms; a demo duration must be a finite number of 0 or more.`,
    );
}

/** Includes pointer travel and press time in each click or drag. */
export function compileScript(script: DemoScript, timing: Partial<DemoTiming> = {}): DemoTimeline {
  const pace = { ...DEFAULT_TIMING, ...timing };
  for (const [field, ms] of Object.entries(pace)) checkDuration(`The timing's ${field}`, ms);
  let clock = 0;
  const steps = script.map((step, index) => {
    if (step.kind === "wait" || step.kind === "drag")
      checkDuration(`Step ${index + 1}'s ${step.kind}`, step.ms);
    const durationMs =
      step.kind === "wait"
        ? step.ms
        : pace.moveMs + pace.pressMs + (step.kind === "drag" ? step.ms : 0);
    const entry = { step, startMs: clock, durationMs };
    clock += durationMs;
    return entry;
  });
  return { steps, durationMs: clock, timing: pace };
}
