/**
 * The drawn pointer travels to controls and dips for a press on every pointer.
 * It can also hold a press and glide for a drag, through pressDown, dragBy and release.
 * GSAP moves only the cursor, never the island or its chart. Coordinates are
 * measured against its containing block so it tracks targets as the page scrolls.
 * When no arrow is mounted, silentCursor keeps the same pace on the clock.
 */
import type { gsap as Gsap } from "gsap";
import { abortError, type PausableClock } from "./pausable-clock";
import type { DemoFile } from "./script";

/** Moves the pointer for the player. Every promise rejects with an AbortError when `signal` aborts. */
export type CursorMover = {
  /** Shows the cursor at its resting place in the island, before the first step. */
  appear(): void;
  /** Positions without travel; the next appear() keeps this position. */
  place(element: HTMLElement): void;
  /** Shows a carried file chip; null hides it. */
  carry(file: DemoFile | null): void;
  /** Travels to `element` over `ms`. */
  travelTo(element: HTMLElement, ms: number, signal: AbortSignal): Promise<void>;
  /** Presses down and back up over `ms`, then releases. */
  press(ms: number, signal: AbortSignal): Promise<void>;
  /** Presses down over `ms` and holds there, as a drag begins. */
  pressDown(ms: number, signal: AbortSignal): Promise<void>;
  /** Places the held cursor `dx`, `dy` px from where it pressed down. */
  dragBy(dx: number, dy: number): void;
  /** Lets go of a held press over `ms`. */
  release(ms: number, signal: AbortSignal): Promise<void>;
  /** Holds or continues the current movement. */
  pause(): void;
  resume(): void;
  /** Stops any movement and hides the cursor. */
  hide(): void;
};

/** Where on a control the arrow's tip lands, as a share of its width and height. */
const AIM = { x: 0.55, y: 0.6 };
/** Where the cursor rests before its first move, as a share of the island's width and height. */
const REST = { x: 0.88, y: 0.9 };
/** How far the arrow shrinks at the bottom of a press. */
const PRESSED_SCALE = 0.86;
/**
 * The element the pointer aims at for `element`: a visually hidden input's
 * wrapping label (a radio drawn as its label text), otherwise the element.
 */
function aimFor(element: HTMLElement): HTMLElement {
  const label = element instanceof HTMLInputElement ? element.labels?.[0] : undefined;
  return label?.contains(element) ? label : element;
}

/** The point `share` of the way across `rect`, relative to the cursor's containing block. */
function pointIn(cursor: HTMLElement, rect: DOMRect, share: { x: number; y: number }) {
  const frame = (cursor.offsetParent ?? cursor.ownerDocument.body) as HTMLElement;
  const origin = frame.getBoundingClientRect();
  return {
    x: rect.left - origin.left - frame.clientLeft + rect.width * share.x,
    y: rect.top - origin.top - frame.clientTop + rect.height * share.y,
  };
}

/** A cursor that GSAP moves around `island`, with a dip for each press. */
export function gsapCursor(
  cursor: HTMLElement,
  island: HTMLElement,
  { gsap }: { gsap: typeof Gsap },
): CursorMover {
  let current: gsap.core.Animation | null = null;
  let placed = false;
  const chip = cursor.querySelector<HTMLElement>("[data-demo-file]");
  let grip = { x: 0, y: 0 };

  /** Where the arrow's tip is now, in the containing block's coordinates. */
  const tip = () => ({
    x: Number(gsap.getProperty(cursor, "x")),
    y: Number(gsap.getProperty(cursor, "y")),
  });

  const down = (seconds: number) =>
    gsap.to(cursor, { scale: PRESSED_SCALE, duration: seconds, ease: "power1.in" });
  const up = (seconds: number) =>
    gsap.to(cursor, { scale: 1, duration: seconds, ease: "power1.out" });

  /** Plays `animation` to its end as a promise; an abort kills it and rejects. */
  const play = (animation: gsap.core.Animation, signal: AbortSignal) =>
    new Promise<void>((resolve, reject) => {
      if (signal.aborted) {
        animation.kill();
        return reject(abortError());
      }
      current = animation;
      const abort = () => {
        animation.kill();
        reject(abortError());
      };
      signal.addEventListener("abort", abort, { once: true });
      animation.eventCallback("onComplete", () => {
        signal.removeEventListener("abort", abort);
        current = null;
        resolve();
      });
    });

  return {
    place(element) {
      placed = true;
      gsap.set(cursor, {
        ...pointIn(cursor, aimFor(element).getBoundingClientRect(), AIM),
        scale: 1,
        autoAlpha: 1,
      });
    },
    carry(file) {
      if (chip) {
        chip.textContent = file?.name ?? "";
        chip.hidden = file === null;
      }
      if (file) gsap.set(cursor, { x: -40, y: island.clientHeight * 0.5, autoAlpha: 1 });
    },
    appear() {
      if (placed) {
        placed = false;
        return;
      }
      const rest = pointIn(cursor, island.getBoundingClientRect(), REST);
      gsap.set(cursor, { ...rest, scale: 1, autoAlpha: 1 });
    },
    travelTo(element, ms, signal) {
      const to = pointIn(cursor, aimFor(element).getBoundingClientRect(), AIM);
      return play(gsap.to(cursor, { ...to, duration: ms / 1000, ease: "power2.inOut" }), signal);
    },
    press(ms, signal) {
      const half = ms / 2000;
      return play(gsap.timeline().add(down(half)).add(up(half)), signal);
    },
    async pressDown(ms, signal) {
      await play(down(ms / 1000), signal);
      grip = tip();
    },
    dragBy(dx, dy) {
      gsap.set(cursor, { x: grip.x + dx, y: grip.y + dy });
    },
    release(ms, signal) {
      return play(up(ms / 1000), signal);
    },
    pause() {
      current?.pause();
    },
    resume() {
      current?.resume();
    },
    hide() {
      if (chip) {
        chip.hidden = true;
        chip.textContent = "";
      }
      current?.kill();
      current = null;
      gsap.set(cursor, { autoAlpha: 0 });
    },
  };
}

/** No cursor: each movement takes its time on `clock`, so a beat without a pointer keeps its pace. */
export function silentCursor(clock: PausableClock): CursorMover {
  return {
    appear() {},
    place() {},
    carry() {},
    travelTo: (_element, ms, signal) => clock.delay(ms, signal),
    press: (ms, signal) => clock.delay(ms, signal),
    pressDown: (ms, signal) => clock.delay(ms, signal),
    dragBy() {},
    release: (ms, signal) => clock.delay(ms, signal),
    pause() {},
    resume() {},
    hide() {},
  };
}
