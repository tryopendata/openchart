/**
 * Plays the callout demonstration once when the figure is visible. Reader
 * input commits the current preview through the handler and stops the player.
 */
import { type RefObject, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { prefersReducedMotion } from "../../../scripts/motion";
import type { playCalloutDemo } from "./callout-demo";
import type { Offset } from "./callout-offset";

/** Share of the figure that must be on screen before the callout moves by itself. */
const VISIBLE_SHARE = 0.6;
/** Where a touch takes over at once: the callout and Reset. */
const TOUCH_TAKEOVER_SELECTOR = ".oc-annotation-text, .edit-reset";

/** What the demonstration hook needs from the island. */
export type CalloutDemoSetup = {
  /** An element inside the figure; the figure around it is watched. */
  root: RefObject<HTMLElement | null>;
  /** True once the live chart has replaced the static one. */
  live: boolean;
  /** The player, which loads lazily with the live chart (edit-tools.ts); null until then. */
  play: typeof playCalloutDemo | null;
  from: Offset;
  to: Offset;
  /** Sets the callout's offset. */
  setOffset: (offset: Offset | null) => void;
  commit: (offset: Offset) => void;
  restored: boolean;
};

/** True when a press should end the demonstration now rather than wait to see if it is a tap. */
function takesOverAtOnce(event: PointerEvent): boolean {
  if (event.pointerType !== "touch") return true;
  return event.target instanceof Element && event.target.closest(TOUCH_TAKEOVER_SELECTOR) !== null;
}

/** Runs the demonstration once; true while it is moving the callout. */
export function useCalloutDemo({
  root,
  live,
  play,
  from,
  to,
  setOffset,
  commit,
  restored,
}: CalloutDemoSetup): boolean {
  const [running, setRunning] = useState(false);
  const consumed = useRef(false);

  useEffect(() => {
    const element = root.current;
    if (restored) consumed.current = true;
    if (!live || !play || !element || consumed.current || prefersReducedMotion()) return;
    const figure = element.closest("figure") ?? element;
    let stop: (() => void) | null = null;
    let finished = false;
    let pendingTap = false;
    let lastOffset = from;

    const finish = () => {
      consumed.current = true;
      finished = true;
      observer.disconnect();
      figure.removeEventListener("pointerdown", onPointerDown, true);
      figure.removeEventListener("pointerup", onPointerUp, true);
      figure.removeEventListener("pointercancel", onPointerCancel, true);
      figure.removeEventListener("keydown", takeOver, true);
    };
    const takeOver = () => {
      const wasRunning = stop !== null;
      stop?.();
      stop = null;
      finish();
      // Synchronous, so the press that took over already sees the settled readout and Reset.
      if (wasRunning)
        flushSync(() => {
          commit(lastOffset);
          setRunning(false);
        });
    };
    const onPointerDown = (event: PointerEvent) => {
      if (takesOverAtOnce(event)) takeOver();
      else pendingTap = true;
    };
    const onPointerUp = () => {
      if (pendingTap) takeOver();
    };
    const onPointerCancel = () => {
      pendingTap = false;
    };
    const start = () => {
      observer.disconnect();
      stop = play({
        from,
        to,
        onOffset: (offset) =>
          flushSync(() => {
            lastOffset = offset;
            setRunning(true);
            setOffset(offset);
          }),
        onComplete: () => {
          stop = null;
          finish();
          commit(to);
          setRunning(false);
        },
        onStop: () => {
          // Reduced motion turned on mid-run: put the callout back where the spec has it.
          stop = null;
          finish();
          setOffset(null);
          setRunning(false);
        },
      });
    };
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.intersectionRatio >= VISIBLE_SHARE)) start();
      },
      { threshold: VISIBLE_SHARE },
    );

    observer.observe(figure);
    figure.addEventListener("pointerdown", onPointerDown, true);
    figure.addEventListener("pointerup", onPointerUp, true);
    figure.addEventListener("pointercancel", onPointerCancel, true);
    figure.addEventListener("keydown", takeOver, true);
    return () => {
      stop?.();
      if (!finished) finish();
    };
  }, [root, live, play, from, to, setOffset, commit, restored]);

  return running;
}
