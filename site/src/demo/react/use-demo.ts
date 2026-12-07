/**
 * The demo pointer player as a React hook. An island passes its root, its
 * script and its handlers, and renders `<DemoPointer>` and `<DemoControl>` with
 * what the hook returns.
 *
 * The player runs only once GSAP has loaded through `useMotionTools`, so under
 * reduced motion, before GSAP loads and when it fails to load, it does nothing
 * and the island keeps its server render or the reader's own changes. On
 * a coarse pointer it plays with the same travelling arrow.
 *
 * A docked island renders `<DemoPlaybar player={player} />` as the last child
 * of the stage's block and its panel's `<DemoControl>` only while
 * `!player.docked`. `stageRef` points at an element mounted with the root and
 * kept for the island's life, because the player reads it once when it starts.
 * `docked: null` holds the player until the island knows its layout.
 * A change to `docked` restarts the player, like motion availability.
 * A reader's pause before the one play survives those restarts.
 * `autoplay: false` waits in ready on either pointer. A still-state seek
 * selects a chapter without applying a checkpoint, and a controller that
 * arrives later (GSAP loading after the seek) keeps that chapter current.
 *
 * The script and timing are read when the player starts, so a new array or
 * object each render changes nothing mid-play; module constants are still the
 * clearest. Handlers may change every render; the player always calls the
 * latest ones. The script plays by itself at most once per mount: if the
 * player starts over after that play, it comes back `done`, with Replay.
 */
import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useMotionTools } from "../../components/shared/use-motion-tools";
import type { DemoCaption } from "../player/caption";
import {
  createDemoController,
  type DemoController,
  type DemoHandlers,
  type DemoStatus,
  watchReaderInput,
} from "../player/controller";
import { gsapCursor, silentCursor } from "../player/cursor";
import { type PerformedStep, performStep } from "../player/perform-step";
import {
  compileScript,
  type DemoCheckpoint,
  type DemoScript,
  type DemoStep,
  type DemoTiming,
} from "../player/script";
import { reportDemo } from "./report-demo";

/** The query for touch-sized controls; every pointer uses the same arrow. */
export const COARSE_POINTER_QUERY = "(pointer: coarse)";

/**
 * Where an island's playbar docks: inside `stageRef`'s element, the block
 * that holds the chart, while `docked` is true, which the island sets while
 * it stacks its chart over its controls. `wholeIsland` requires 85% of the
 * island in view instead of half the stage. Null holds playback until layout is known.
 */
export type DemoDock = {
  stageRef: RefObject<HTMLElement | null>;
  docked: boolean | null;
  wholeIsland?: boolean;
};

/** Options for one island's player. */
export type DemoOptions = {
  /** Enables demo_interacted capture with this demo id. */
  id?: string;
  /** Defaults to true; false waits for Play whatever the pointer. */
  autoplay?: boolean;
  /** The stacked layout and chart stage for the playbar. */
  dock?: DemoDock;
  /** The pace; the landing page's by default. Tests pass a fast one. */
  timing?: Partial<DemoTiming>;
  /** Names the island in logged errors, such as "the hero desk". */
  label?: string;
};

/** What an island renders and reads from its player. */
export type DemoPlayer = {
  chapters: readonly { caption: string }[];
  chapterIndex: number;
  /** Resolves true once the island shows the chapter; false when the redraw failed or a later action got in first. */
  seek: (chapter: number, showResult?: () => Promise<void>) => Promise<boolean>;
  status: DemoStatus;
  /** True after motion failed to load; omitted by players that cannot report availability. */
  unavailable?: boolean;
  /** True while a script is playing or paused, or a reader step is active: skip side effects such as downloads. */
  playing: boolean;
  /** The travelling arrow on every pointer, or none without motion. */
  cursor: "arrow" | null;
  /** True while the island says it stacks (`dock.docked`). */
  docked: boolean;
  /** The control the script is using now, for the playbar; null when no script is running. */
  caption: DemoCaption | null;
  /** Attached by `<DemoPointer>` to the cursor element. */
  cursorRef: RefObject<HTMLDivElement | null>;
  /** Starts a ready demo or continues a paused run. */
  play: () => void;
  pause: () => void;
  /**
   * Runs a reader's step on the script's clock, without reset or pointer travel.
   * Ignores requests during a run; without motion, applies the step immediately.
   * Further input outside the target, Tab or unmount finishes a drag at its destination.
   */
  perform: (step: DemoStep) => Promise<void>;
  /** Resets the island and plays the script again. */
  replay: () => void;
};

/**
 * Plays `script` once against the island at `rootRef` when it comes into view.
 *
 * @param rootRef The island's root element; targets resolve inside it, and the reader's input there stops the script.
 * @param script Flat steps or chapters with start checkpoints, using `move`, `click`, `type`, `drag`, `paste`, `dropFile`, `wait` and `settle`.
 * @param handlers The island's `reset`, `showEnd`, `type`, `drag`, `paste`, `drop` and `settle`; `applyCheckpoint` restores a chapter and resolves after its redraw.
 */
export function useDemo(
  rootRef: RefObject<HTMLElement | null>,
  script: DemoScript,
  handlers: DemoHandlers & { applyCheckpoint?: (checkpoint: DemoCheckpoint) => Promise<void> },
  options: DemoOptions = {},
): DemoPlayer {
  const { timing, label = "landing", autoplay = true, id, dock } = options;
  const docked = dock ? dock.docked : false;
  const stageRef = dock?.stageRef;
  const wholeIsland = dock?.wholeIsland ?? false;
  const unavailable = false;
  const tools = useMotionTools(`the ${label} demo`);
  const [chapterIndex, setChapterIndex] = useState(0);
  const [chapters, setChapters] = useState<readonly { caption: string }[]>(() =>
    compileScript(script, timing).chapters.map(({ caption }) => ({ caption })),
  );
  const [caption, setCaption] = useState<DemoCaption | null>(null);
  const [{ status, playing }, setPlayback] = useState<{ status: DemoStatus; playing: boolean }>({
    status: "still",
    playing: false,
  });
  const cursorRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<DemoController | null>(null);
  const performedRef = useRef<PerformedStep | null>(null);
  const handlersRef = useRef(handlers);
  const scriptRef = useRef(script);
  const timingRef = useRef(timing);
  // Survives the controller: one play per mount, whichever controller ran it.
  const playedRef = useRef(false);
  const pausedRef = useRef(false);
  // A chapter the reader picked before any controller existed; the first controller keeps it.
  const chosenRef = useRef<number | null>(null);
  const warnedMissingStageRef = useRef(false);
  useLayoutEffect(() => {
    handlersRef.current = handlers;
    scriptRef.current = script;
    timingRef.current = timing;
  });

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const cancel = () => {
      performedRef.current?.cancel();
      performedRef.current = null;
    };
    const stop = watchReaderInput(root, (event) => {
      if (performedRef.current?.ownsInput(event)) return;
      cancel();
      pausedRef.current = false;
      if (!controllerRef.current) playedRef.current = true;
    });
    return () => {
      stop();
      cancel();
    };
  }, [rootRef]);

  useEffect(() => {
    const root = rootRef.current;
    if (!tools || !root || docked === null) return;
    const watched = docked && !wholeIsland ? (stageRef?.current ?? root) : root;
    if (docked && !stageRef?.current && !warnedMissingStageRef.current) {
      warnedMissingStageRef.current = true;
      console.warn(
        `The ${label} demo is docked without a stage, so its root decides when it is in view.`,
      );
    }
    const played = playedRef.current;
    const timeline = compileScript(scriptRef.current, timingRef.current);
    setChapters(timeline.chapters.map(({ caption }) => ({ caption })));
    setChapterIndex(chosenRef.current ?? 0);
    const paused = pausedRef.current;
    const controller = createDemoController({
      root,
      timeline,
      autoplay,
      get applyCheckpoint() {
        return handlersRef.current.applyCheckpoint;
      },
      onChapter: setChapterIndex,
      onEvent: (event) => reportDemo(id, event),
      watched,
      visibleShare: docked && wholeIsland ? 0.85 : 0.5,
      onCaption: setCaption,
      handlers: () => handlersRef.current,
      makeCursor: (clock) => {
        const cursor = cursorRef.current;
        return cursor ? gsapCursor(cursor, root, tools) : silentCursor(clock);
      },
      onStatus: (status, sync, playing) => {
        const update = () => setPlayback({ status, playing });
        if (sync) flushSync(update);
        else update();
      },
      label,
      played,
      paused,
      onPlayed: () => {
        playedRef.current = true;
      },
    });
    controllerRef.current = controller;
    setPlayback({ status: controller.status, playing: controller.playing });
    return () => {
      controller.dispose();
      controllerRef.current = null;
      setPlayback({ status: "still", playing: false });
    };
  }, [tools, docked, wholeIsland, rootRef, label, stageRef, autoplay, id]);

  return {
    chapters,
    chapterIndex,
    seek: (chapter, showResult) => {
      if (!Number.isInteger(chapter) || chapter < 0 || chapter >= chapters.length) {
        throw new RangeError(`Chapter index ${chapter} is outside ${chapters.length} chapters.`);
      }
      const controller = controllerRef.current;
      if (controller) {
        chosenRef.current = null;
        return controller.seek(chapter, showResult);
      }
      // Choose at request time: an earlier result may finish after a later seek.
      chosenRef.current = chapter;
      setChapterIndex(chapter);
      return showResult ? showResult().then(() => true) : Promise.resolve(true);
    },
    status,
    unavailable,
    playing,
    cursor: tools === null ? null : "arrow",
    docked: docked === true,
    caption,
    cursorRef,
    play: () => {
      chosenRef.current = null;
      pausedRef.current = false;
      controllerRef.current?.play();
    },
    pause: () => {
      pausedRef.current = true;
      controllerRef.current?.pause();
    },
    perform: async (step) => {
      const controller = controllerRef.current;
      if (controller) return controller.perform(step);
      const root = rootRef.current;
      if (!root || performedRef.current) return;
      playedRef.current = true;
      const current = performStep(root, step, () => handlersRef.current, false, label);
      performedRef.current = current;
      await current.done;
      if (performedRef.current === current) performedRef.current = null;
    },
    replay: () => {
      chosenRef.current = null;
      pausedRef.current = false;
      controllerRef.current?.replay();
    },
  };
}
