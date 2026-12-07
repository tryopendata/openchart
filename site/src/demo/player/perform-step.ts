/** One reader-requested step, using the runner without its scripted pointer. */
import { silentCursor } from "./cursor";
import { abortError, createPausableClock, isAbort } from "./pausable-clock";
import { DemoTargetError, resolveTarget } from "./resolve-target";
import { type DemoDragging, type RunIsland, runScript } from "./run-script";
import { compileScript, type DemoStep } from "./script";

export type PerformedStep = {
  done: Promise<void>;
  cancel: () => void;
  ownsInput: (event: Event) => boolean;
};

/** An interrupted reader drag finishes at its destination before the next reader action. */
export function performStep(
  root: HTMLElement,
  step: DemoStep,
  handlers: () => RunIsland,
  motion: boolean,
  label: string,
): PerformedStep {
  const abort = new AbortController();
  const clock = createPausableClock();
  let destination: DemoDragging | null = null;
  let complete = false;
  const measure = (element: HTMLElement) => {
    if (step.kind !== "drag") return { x: 0, y: 0 };
    const by = typeof step.by === "function" ? step.by(element) : step.by;
    destination = { element, ...by, complete: true };
    return by;
  };
  const finish = () => {
    if (step.kind !== "drag" || complete) return;
    if (!destination) measure(resolveTarget(root, step.target));
    complete = true;
    if (destination) handlers().drag?.(destination);
  };
  const prepared = step.kind === "drag" ? { ...step, by: measure } : step;
  const instant =
    !motion &&
    (prepared.kind === "drag" || prepared.kind === "wait" || prepared.kind === "scrollWithin")
      ? { ...prepared, ms: 0 }
      : prepared;
  const timeline = compileScript([instant], {
    moveMs: 0,
    pressMs: 0,
    ...(!motion ? { perCharacterMs: 0 } : {}),
  });
  const done = runScript(timeline, {
    root,
    clock,
    cursor: silentCursor(clock),
    signal: abort.signal,
    caption: () => {},
    island: {
      type: (typing) => handlers().type?.(typing),
      paste: (pasting) => handlers().paste?.(pasting),
      drop: (dropping) => handlers().drop?.(dropping),
      settle: (settling) => handlers().settle?.(settling) ?? Promise.resolve(),
      drag: (frame) => {
        complete = frame.complete;
        handlers().drag?.(frame);
      },
    },
  }).catch((error: unknown) => {
    if (isAbort(error)) return;
    if (destination) finish();
    console.error(`The ${label} demo could not perform the reader's step.`, error);
  });
  return {
    done,
    ownsInput(event) {
      // Tab leaves the target, so it finishes the step before focus moves on.
      if (event instanceof KeyboardEvent && event.key === "Tab") return false;
      if (!("target" in step) || !(event.target instanceof Node)) return false;
      try {
        return resolveTarget(root, step.target).contains(event.target);
      } catch (error) {
        if (error instanceof DemoTargetError) return false;
        throw error;
      }
    },
    cancel() {
      abort.abort(abortError());
      try {
        finish();
      } catch (error) {
        console.error(`The ${label} demo could not finish the reader's step.`, error);
      }
    },
  };
}
