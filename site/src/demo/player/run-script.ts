/** Runs the landing demos on a pausable clock and forwards drag frames to the island. */
import type { CursorMover } from "./cursor";
import type { PausableClock } from "./pausable-clock";
import { resolveTarget } from "./resolve-target";
import type { DemoStep, DemoTarget, DemoTimeline, DemoTiming } from "./script";

/** One frame of a drag: the control, how far the pointer has moved from where it pressed, and whether it has let go. */
export type DemoDragging = { element: HTMLElement; x: number; y: number; complete: boolean };

/** The edit island previews each frame and commits the completed drag. */
export type RunIsland = { drag?: (dragging: DemoDragging) => void };

/** Everything a run plays with. */
export type RunContext = {
  root: HTMLElement;
  island: RunIsland;
  cursor: CursorMover;
  clock: PausableClock;
  signal: AbortSignal;
};

/** Marks a control while the script presses it. */
export const PRESSED_ATTRIBUTE = "data-demo-pressed";
/** Elements whose scripted clicks run their handler but take no default action: links. */
export const INERT_SELECTOR = "a[href]";

/** Dispatches a click on `element`, cancelled before its default action where that would leave the page or download. */
function dispatchClick(element: HTMLElement): void {
  const event = new MouseEvent("click", {
    bubbles: true,
    cancelable: true,
    composed: true,
    view: window,
  });
  // A listener on the element itself in the capture phase runs before React's
  // root listener sees the event and before the browser's activation behavior.
  const cancel = (seen: Event) => {
    if (seen === event) seen.preventDefault();
  };
  const inert = element.closest(INERT_SELECTOR) !== null;
  if (inert) element.addEventListener("click", cancel, { capture: true, once: true });
  try {
    element.dispatchEvent(event);
  } finally {
    element.removeEventListener("click", cancel, { capture: true });
  }
}

/** A drag's frame length: 30 a second reads as smooth for a pointer and leaves the island time to redraw. */
const DRAG_FRAME_MS = 1000 / 30;

/** Ease in and out over `t` from 0 to 1, as a hand starts and stops a drag. */
function easeInOut(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
}

/** Travels to `target`, then finds it again: the island may have redrawn it on the way. */
async function reach(target: DemoTarget, timing: DemoTiming, context: RunContext) {
  const { root, cursor, signal } = context;
  await cursor.travelTo(resolveTarget(root, target), timing.moveMs, signal);
  return resolveTarget(root, target);
}

/** Plays one step to its end. */
async function playStep(
  scripted: DemoStep,
  timing: DemoTiming,
  context: RunContext,
): Promise<void> {
  const { root, island, cursor, clock, signal } = context;
  switch (scripted.kind) {
    case "wait":
      return clock.delay(scripted.ms, signal);
    case "click": {
      const pressed = await reach(scripted.target, timing, context);
      pressed.setAttribute(PRESSED_ATTRIBUTE, "");
      try {
        await cursor.press(timing.pressMs, signal);
        const element = resolveTarget(root, scripted.target);
        dispatchClick(element);
      } finally {
        pressed.removeAttribute(PRESSED_ATTRIBUTE);
      }
      return;
    }
    case "drag": {
      const pressed = await reach(scripted.target, timing, context);
      const by = typeof scripted.by === "function" ? scripted.by(pressed) : scripted.by;
      pressed.setAttribute(PRESSED_ATTRIBUTE, "");
      try {
        await cursor.pressDown(timing.pressMs / 2, signal);
        const frames = Math.max(1, Math.round(scripted.ms / DRAG_FRAME_MS));
        for (let frame = 1; frame <= frames; frame += 1) {
          // Integer deadlines preserve the duration when timers truncate fractions.
          const previous = Math.round(((frame - 1) * scripted.ms) / frames);
          const next = Math.round((frame * scripted.ms) / frames);
          await clock.delay(next - previous, signal);
          const share = easeInOut(frame / frames);
          const x = by.x * share;
          const y = by.y * share;
          cursor.dragBy(x, y);
          const element = resolveTarget(root, scripted.target);
          island.drag?.({ element, x, y, complete: frame === frames });
        }
        await cursor.release(timing.pressMs / 2, signal);
      } finally {
        pressed.removeAttribute(PRESSED_ATTRIBUTE);
      }
      return;
    }
  }
}

/** Runs every step once, waiting while its clock is paused. */
export async function runScript(timeline: DemoTimeline, context: RunContext): Promise<void> {
  const { cursor, clock, signal } = context;
  await clock.whenRunning(signal);
  cursor.appear();
  for (const { step } of timeline.steps) {
    await clock.whenRunning(signal);
    await playStep(step, timeline.timing, context);
    if (signal.aborted) throw signal.reason;
  }
}
