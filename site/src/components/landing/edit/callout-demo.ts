/** Animates the callout once; the island commits its final position through onEdit. */
import { type MotionTools, withMotion } from "../../../scripts/motion";
import type { Offset } from "./callout-offset";

/** What the demonstration needs from the island. */
export type CalloutDemoOptions = {
  /** Where the callout starts. */
  from: Offset;
  /** Where the callout ends. */
  to: Offset;
  /** Called with each offset on the way. */
  onOffset: (offset: Offset) => void;
  /** Called once the callout reaches `to`. */
  onComplete?: () => void;
  /**
   * Called when the run is cut short by something other than the returned stop
   * function: the reader turning on reduced motion mid-run.
   */
  onStop?: () => void;
};

/** Duration of the move and hold, in seconds. */
const DEMO_SECONDS = 1.6;
/** The pause at the far position, in seconds, so the move reads as deliberate. */
const HOLD_SECONDS = 0.25;

/** Plays the demonstration once; the returned function stops it at once, without `onStop`. */
export function playCalloutDemo(options: CalloutDemoOptions): () => void {
  const { from, to, onOffset, onComplete, onStop } = options;
  const leg = (DEMO_SECONDS - HOLD_SECONDS) / 2;
  let started = false;
  let settled = false;

  function calloutDemo({ gsap }: MotionTools) {
    // withMotion runs setup again when motion is turned back on; the demonstration already had its turn.
    if (started) return;
    started = true;
    const position = { ...from };
    // Reverting the context renders the tweens back to their start; once stopped, that is not a move.
    const report = () => {
      if (!settled) onOffset({ dx: position.dx, dy: position.dy });
    };
    const timeline = gsap.timeline({
      onComplete: () => {
        settled = true;
        onComplete?.();
      },
    });
    timeline
      .to(position, { ...to, duration: leg * 2, ease: "power2.inOut", onUpdate: report })
      .to({}, { duration: HOLD_SECONDS });
    return () => {
      timeline.kill();
      if (settled) return;
      settled = true;
      onStop?.();
    };
  }

  const revert = withMotion(calloutDemo);
  return () => {
    settled = true;
    revert();
  };
}
