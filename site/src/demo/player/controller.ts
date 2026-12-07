/** Holds playback for visibility or reader pauses and stops it on reader input. */
import type { CursorMover } from "./cursor";
import { abortError, createPausableClock, isAbort, type PausableClock } from "./pausable-clock";
import { watchReaderInput } from "./reader-input";
import { type RunIsland, runScript } from "./run-script";
import type { DemoTimeline } from "./script";
import { type Stage, stageInView, watchStage } from "./stage";

/**
 * Where the demo is:
 * - `still`: no motion (reduced motion, GSAP loading or failed); the island shows its end state.
 * - `ready`: autoplay is disabled; waits for Play.
 * - `waiting`: in its start state, waiting to be in view.
 * - `playing`: the script is running.
 * - `paused`: the reader has paused the script, including before it starts.
 * - `done`: played to the end, or stopped by the reader.
 */
export type DemoStatus = "still" | "ready" | "waiting" | "playing" | "paused" | "done";

/** What the island gives the player. Every handler is the island's own state change. */
export type DemoHandlers = RunIsland & {
  /** Puts the island in the state the script starts from. */
  reset: () => void;
  /** Puts the island in the script's end state, the same state the server renders. */
  showEnd: () => void;
};

const liveControllers = new Set<{ active: () => boolean; pause: () => void }>();
/** What a controller is built from. */
export type ControllerOptions = {
  root: HTMLElement;
  watched: HTMLElement;
  /** Required visible share of the watched element; half by default. */
  visibleShare?: number;
  timeline: DemoTimeline;
  /** The island's current handlers, read each time one is needed. */
  handlers: () => DemoHandlers;
  autoplay?: boolean;
  /** The cursor for one run, on that run's clock. */
  makeCursor: (clock: PausableClock) => CursorMover;
  /** Called when the status or existence of a live run changes; `sync` asks for it to be applied before the current event goes on. */
  onStatus: (status: DemoStatus, sync: boolean, playing: boolean) => void;
  /** Names the island in a logged error, such as "the hero desk". */
  label: string;
  /**
   * True when this island's script already had its one play this page view
   * (a controller made again after motion or the pointer changed): it starts
   * `done`, leaves the island as it is, and plays again only on Replay.
   */
  played: boolean;
  /** The reader paused before this controller was made; ignored when already played. */
  paused?: boolean;
  /** Called when a run starts or the reader takes over, so the caller can remember it across controllers. */
  onPlayed: () => void;
};

/** The reader's controls over a demo. */
export type DemoController = {
  readonly status: DemoStatus;
  /** True while a script is playing or paused. */
  readonly playing: boolean;
  /** Starts a ready demo or continues a paused run. */
  play(): void;
  pause(): void;
  /** Resets the island and plays the script again. */
  replay(): void;
  /** Stops everything; an island left mid-script goes to its end state. */
  dispose(): void;
};

/**
 * Starts a controller for one island.
 * @throws An island's reset handler fails during construction.
 */
export function createDemoController(options: ControllerOptions): DemoController {
  const {
    root,
    watched,
    timeline,
    handlers,
    makeCursor,
    onStatus,
    label,
    played,
    paused = false,
    onPlayed,
  } = options;
  const auto = options.autoplay ?? true;
  let status: DemoStatus = played ? "done" : !auto ? "ready" : paused ? "paused" : "waiting";
  let stage: Stage = { ready: false, offscreen: true, hidden: false };
  let readerPaused = !played && paused;
  // True while the island shows a state the script put it in and the reader hasn't taken over.
  let scripted = false;
  let run: { abort: AbortController; clock: PausableClock; cursor: CursorMover } | null = null;

  let reportedPlaying = false;
  const setStatus = (next: DemoStatus, sync = false) => {
    const playing = run !== null;
    if (next === status && playing === reportedPlaying) return;
    status = next;
    reportedPlaying = playing;
    onStatus(next, sync, playing);
  };

  /** Holds or continues the running script to match the reader's pause and the stage. */
  const applyHolds = () => {
    if (!run) return;
    if (readerPaused || stage.offscreen || stage.hidden) {
      run.clock.pause();
      run.cursor.pause();
    } else {
      run.clock.resume();
      run.cursor.resume();
    }
  };

  /** Ends the current run, if any, and hides its cursor. */
  const endRun = () => {
    if (!run) return;
    run.abort.abort(abortError());
    run.cursor.hide();
    run = null;
  };

  const startRun = () => {
    for (const other of liveControllers) {
      if (other !== live && other.active()) other.pause();
    }
    const clock = createPausableClock();
    const current = {
      abort: new AbortController(),
      clock,
      cursor: makeCursor(clock),
    };
    run = current;
    onPlayed();
    setStatus(readerPaused ? "paused" : "playing");
    applyHolds();
    const island: RunIsland = { drag: (frame) => handlers().drag?.(frame) };
    const context = {
      root,
      island,
      cursor: current.cursor,
      clock,
      signal: current.abort.signal,
    };
    runScript(timeline, context).then(
      () => {
        if (run !== current) return;
        endRun();
        scripted = false;
        setStatus("done");
      },
      (error: unknown) => {
        if (isAbort(error) || run !== current) return;
        // A broken script (a renamed control, a failed redraw) still leaves the island whole.
        const message = `The ${label} demo stopped before its end, so it shows its end state.`;
        console.error(message, error);
        endRun();
        scripted = false;
        handlers().showEnd();
        setStatus("done");
      },
    );
  };

  /** Starts the auto demo once the stage allows and the reader hasn't paused it. */
  const startWhenReady = () => {
    if (auto && status === "waiting" && stage.ready && !readerPaused) startRun();
  };

  const onStage = (next: Stage) => {
    stage = next;
    applyHolds();
    startWhenReady();
  };

  const onReaderInput = () => {
    if (status !== "waiting" && status !== "playing" && status !== "paused" && !scripted) return;
    readerPaused = false;
    endRun();
    scripted = false;
    onPlayed();
    // Applied before the event reaches the island, so its handler already sees the script stopped.
    setStatus("done", true);
  };

  if (auto && !played) {
    handlers().reset();
    scripted = true;
  }
  const stopWatching = watchStage(watched, onStage, options.visibleShare);
  const stopReaderInput = watchReaderInput(root, onReaderInput);

  const pause = () => {
    if (status !== "waiting" && status !== "playing") return;
    readerPaused = true;
    setStatus("paused");
    applyHolds();
  };
  const live = {
    active: () =>
      status === "playing" &&
      !stage.offscreen &&
      !stage.hidden &&
      document.visibilityState !== "hidden" &&
      stageInView(watched, options.visibleShare),
    pause,
  };
  liveControllers.add(live);

  return {
    get status() {
      return status;
    },
    get playing() {
      return run !== null;
    },
    play() {
      if (status === "ready") {
        handlers().reset();
        readerPaused = false;
        scripted = true;
        startRun();
        return;
      }
      if (!readerPaused) return;
      readerPaused = false;
      if (status === "paused") {
        for (const other of liveControllers) if (other !== live && other.active()) other.pause();
        setStatus(run ? "playing" : "waiting");
      }
      applyHolds();
      startWhenReady();
    },
    pause,
    replay() {
      endRun();
      readerPaused = false;
      handlers().reset();
      scripted = true;
      startRun();
    },
    dispose() {
      liveControllers.delete(live);
      stopWatching();
      stopReaderInput();
      endRun();
      if (scripted) handlers().showEnd();
      scripted = false;
    },
  };
}
