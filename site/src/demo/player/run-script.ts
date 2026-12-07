/**
 * Plays a compiled script once against an island. Each step resolves its
 * target at the moment it runs, the cursor travels there, and the step acts.
 * The island re-renders while the pointer moves, so the target is resolved
 * again where it acts: after the travel, before the click lands, and before
 * each typed character. A control gone by then fails with a DemoTargetError
 * naming it.
 *
 * - a click dispatches a real, untrusted `click` on the control, so the
 *   island's own handler runs. It never moves focus. On a link (`a[href]`) the
 *   click is cancelled before it lands, so the handler runs but no navigation
 *   or download follows; any other side effect is the island's to skip while
 *   `playing`. While pressed the control carries `data-demo-pressed`, for its
 *   pressed look.
 * - hover travels, dispatches mouse and pointer entry events, holds on the pausable
 *   clock, then dispatches exit events, including when playback is cancelled.
 * - paste and dropFile travel and press without clicking or dispatching DOM
 *   paste/drop events, then hand the complete text or file to the island.
 * - typing hands the island the text typed so far, one character at a time;
 *   the island owns the field's value.
 * - a drag presses the control and hands the island how far the pointer has
 *   moved since, once a frame (eased in and out), then lets go; the island
 *   moves the control. A function `by` measures its offset once, after travel.
 *   The control carries `data-demo-pressed` throughout.
 * - a settle awaits the island's redraw, for at most `settleTimeoutMs` of
 *   running time; past that it fails with a DemoSettleError.
 *
 * Playback starts at step `from`, ignoring earlier timing, and holds on the
 * pausable clock between chapters (never before the first played chapter).
 * The run resolves when the last step ends and rejects with an AbortError when
 * `signal` aborts, or with the error a step hit (a missing target, a redraw
 * that failed or never came).
 */
import { captionFor, type DemoCaption } from "./caption";
import type { CursorMover } from "./cursor";
import type { PausableClock } from "./pausable-clock";
import { resolveTarget } from "./resolve-target";
import type { DemoFile, DemoStep, DemoTarget, DemoTimeline, DemoTiming } from "./script";

/** A settle step whose redraw never resolved within the timing's `settleTimeoutMs`. */
export class DemoSettleError extends Error {
  constructor(
    readonly step: number,
    readonly timeoutMs: number,
  ) {
    super(
      `Step ${step}'s settle waited ${timeoutMs} ms and the island's settle() never resolved. Make it resolve once the chart has redrawn, as a mount's whenDrawn() does.`,
    );
    this.name = "DemoSettleError";
  }
}

/** One step of typing: the field, the text it holds so far, and whether that is all of it. */
export type DemoTyping = { element: HTMLElement; text: string; complete: boolean };

/** One frame of a drag: the control, how far the pointer has moved from where it pressed, and whether it has let go. */
export type DemoDragging = { element: HTMLElement; x: number; y: number; complete: boolean };

/** A settle step's running time and lifetime, both owned by the player. */
export type DemoSettling = {
  delay: (ms: number) => Promise<void>;
  signal: AbortSignal;
};

/** What a run needs from the island. */
export type RunIsland = {
  /** Receives the complete text after a press; omitted handlers simply continue. */
  paste?: (pasting: { element: HTMLElement; text: string }) => void;
  /** Receives the file after a press; no DOM clipboard or drag events are dispatched. */
  drop?: (dropping: { element: HTMLElement; file: DemoFile }) => void;
  /** Sets the field to the text typed so far; commits it when `complete`. */
  type?: (typing: DemoTyping) => void;
  /** Moves the dragged control to follow the pointer; commits the move when `complete`. */
  drag?: (dragging: DemoDragging) => void;
  /** Resolves once the island's chart has redrawn, such as its mount's `whenDrawn()`. */
  settle?: (settling: DemoSettling) => Promise<unknown>;
};

/** Everything a run plays with. */
export type RunContext = {
  /** Reports each chapter as it starts, after the preceding chapter hold. */
  onChapter?: (index: number) => void;
  root: HTMLElement;
  caption: (caption: DemoCaption) => void;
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

/**
 * Waits for the island's redraw, the run's abort or the deadline, whichever
 * comes first. The deadline runs on the clock, so a paused demo never times out.
 */
async function settled(step: number, context: RunContext, timeoutMs: number): Promise<void> {
  const { island, clock, signal } = context;
  const local = new AbortController();
  const stopLocal = () => local.abort(signal.reason);
  signal.addEventListener("abort", stopLocal, { once: true });
  const aborted = new Promise<never>((_, reject) => {
    local.signal.addEventListener("abort", () => reject(local.signal.reason), { once: true });
  });
  const deadline = clock.delay(timeoutMs, local.signal).then(() => {
    throw new DemoSettleError(step, timeoutMs);
  });
  try {
    await Promise.race([
      island.settle?.({ delay: (ms) => clock.delay(ms, local.signal), signal: local.signal }),
      deadline,
      aborted,
    ]);
  } finally {
    signal.removeEventListener("abort", stopLocal);
    // Ends the deadline's timer; race has already handled the rejections this causes.
    local.abort();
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

/** Plays `scripted`, step number `step` counting from 1, to its end. */
async function playStep(
  step: number,
  scripted: DemoStep,
  timing: DemoTiming,
  context: RunContext,
): Promise<void> {
  const { root, island, cursor, clock, signal } = context;
  const report = (caption: DemoCaption | null) => {
    if (caption) context.caption(caption);
  };
  switch (scripted.kind) {
    case "wait":
      return clock.delay(scripted.ms, signal);
    case "settle":
      return settled(step, context, timing.settleTimeoutMs);
    case "move":
      await reach(scripted.target, timing, context);
      return;
    case "scrollWithin": {
      const container = await reach(scripted.container, timing, context);
      const target = resolveTarget(container, scripted.target);
      const box = container.getBoundingClientRect();
      const item = target.getBoundingClientRect();
      const from = { x: container.scrollLeft, y: container.scrollTop };
      const dx = item.left < box.left ? item.left - box.left : Math.max(0, item.right - box.right);
      const dy = item.top < box.top ? item.top - box.top : Math.max(0, item.bottom - box.bottom);
      const frames = Math.max(1, Math.round(scripted.ms / DRAG_FRAME_MS));
      for (let frame = 1; frame <= frames; frame++) {
        await clock.delay(
          Math.round((frame * scripted.ms) / frames) -
            Math.round(((frame - 1) * scripted.ms) / frames),
          signal,
        );
        const share = easeInOut(frame / frames);
        container.scrollTo({
          left: from.x + dx * share,
          top: from.y + dy * share,
          behavior: "instant",
        });
      }
      return;
    }
    case "hover": {
      const element = await reach(scripted.target, timing, context);
      element.dispatchEvent(
        new PointerEvent("pointerover", { bubbles: true, pointerType: "mouse" }),
      );
      element.dispatchEvent(new MouseEvent("mouseover", { bubbles: true, view: window }));
      try {
        await clock.delay(scripted.ms, signal);
      } finally {
        element.dispatchEvent(
          new PointerEvent("pointerout", { bubbles: true, pointerType: "mouse" }),
        );
        element.dispatchEvent(new MouseEvent("mouseout", { bubbles: true, view: window }));
      }
      return;
    }
    case "paste":
    case "dropFile":
    case "click": {
      if (scripted.kind === "dropFile") cursor.carry(scripted.file);
      const pressed = await reach(scripted.target, timing, context);
      report(captionFor(scripted, pressed));
      pressed.setAttribute(PRESSED_ATTRIBUTE, "");
      try {
        await cursor.press(timing.pressMs, signal);
        const element = resolveTarget(root, scripted.target);
        if (scripted.kind === "paste") island.paste?.({ element, text: scripted.text });
        else if (scripted.kind === "dropFile") island.drop?.({ element, file: scripted.file });
        else dispatchClick(element);
      } finally {
        pressed.removeAttribute(PRESSED_ATTRIBUTE);
        cursor.carry(null);
      }
      return;
    }
    case "drag": {
      const pressed = await reach(scripted.target, timing, context);
      const by = typeof scripted.by === "function" ? scripted.by(pressed) : scripted.by;
      report(captionFor(scripted, pressed));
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
    case "type": {
      const arrived = await reach(scripted.target, timing, context);
      report(captionFor(scripted, arrived, ""));
      const characters = [...scripted.text];
      for (const [index] of characters.entries()) {
        await clock.delay(timing.perCharacterMs, signal);
        const element = resolveTarget(root, scripted.target);
        const text = characters.slice(0, index + 1).join("");
        island.type?.({ element, text, complete: index === characters.length - 1 });
        report(captionFor(scripted, element, text));
      }
      return;
    }
  }
}

/** Plays from step `from`, spending no time on earlier steps or their chapter holds. */
export async function runScript(
  timeline: DemoTimeline,
  context: RunContext,
  { from = 0 }: { from?: number } = {},
): Promise<void> {
  const { cursor, clock, signal } = context;
  await clock.whenRunning(signal);
  cursor.appear();
  for (const [index, { step }] of timeline.steps.entries()) {
    if (index < from) continue;
    const chapterIndex = timeline.chapters.findIndex((chapter) => chapter.startStep === index);
    if (chapterIndex >= 0) {
      if (index > from) await clock.delay(timeline.timing.chapterHoldMs, signal);
      context.onChapter?.(chapterIndex);
    }
    await clock.whenRunning(signal);
    await playStep(index + 1, step, timeline.timing, context);
    if (signal.aborted) throw signal.reason;
  }
}
