/**
 * The player's state machine, apart from React. One controller lives while
 * motion is on for an island and plays its script at most once on its own:
 *
 * It puts the island in its start state at once, waits until the watched
 * stage is ready (required share in view, entrance over), then plays.
 *
 * `autoplay: false` keeps either pointer in `ready` until Play. Seeking stops
 * playback and restores a chapter checkpoint, without waiting for the stage;
 * Play continues there, while Replay resets to chapter zero. Starting or
 * resuming one demo pauses other visible, running demos. Stage-held runs
 * resume when their stage returns, without becoming reader pauses.
 *
 * Playback holds while the reader has paused it, less than the required share of the watched stage is in view or
 * the tab is hidden, and continues when all three clear. The reader's first
 * trusted mouse press, click or key inside the island (outside the demo
 * control) stops it for good where it is; the island is theirs from then on.
 * A finger or pen touching down doesn't count, since it may be a scroll; the
 * click a tap ends in does. Replay resets the island and plays again.
 * Disposing a controller mid-script (motion or docking changed) puts the
 * island back in its end state, and a controller made after the script's one
 * play starts `done`. A pause before that play survives a new controller.
 */
import type { DemoCaption } from "./caption";
import type { CursorMover } from "./cursor";
import { abortError, createPausableClock, isAbort, type PausableClock } from "./pausable-clock";
import { type PerformedStep, performStep } from "./perform-step";
import { DemoTargetError, resolveTarget } from "./resolve-target";
import { type RunIsland, runScript } from "./run-script";
import type { DemoCheckpoint, DemoStep, DemoTarget, DemoTimeline } from "./script";
import { type Stage, stageInView, watchStage } from "./stage";

/**
 * Where the demo is:
 * - `still`: no motion (reduced motion, GSAP loading or failed); the island shows its end state.
 * - `ready`: autoplay is disabled; waits for Play with the end state or sought checkpoint showing.
 * - `waiting`: in its start state, waiting to be in view.
 * - `playing`: the script is running.
 * - `paused`: the reader has held the script (including before it starts), or an autoplay seek is held at its checkpoint.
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

/** Marks the demo's own control, whose presses don't count as the reader taking over. */
export const CONTROL_ATTRIBUTE = "data-demo-control";

/** Events by which the reader takes over a demo. */
const TAKEOVER_EVENTS = ["pointerdown", "click", "keydown"] as const;

/** Pointers whose press may begin a scroll rather than a press of the island. */
const TOUCHLIKE = new Set(["touch", "pen"]);

export type DemoEvent =
  | { kind: "play" | "pause" | "replay" | "done" | "takeover" }
  | { kind: "seek"; chapter: number }
  | { kind: "error"; message: string };

const liveControllers = new Set<{ active: () => boolean; pause: () => void }>();
/** Watches trusted reader input, excluding demo controls and the start of a touch scroll. */
export function watchReaderInput(root: HTMLElement, onInput: (event: Event) => void): () => void {
  const input = (event: Event) => {
    if (!event.isTrusted) return;
    if (
      event instanceof PointerEvent &&
      event.type === "pointerdown" &&
      TOUCHLIKE.has(event.pointerType)
    )
      return;
    if (event.target instanceof Element && event.target.closest(`[${CONTROL_ATTRIBUTE}]`)) return;
    onInput(event);
  };
  for (const type of TAKEOVER_EVENTS) root.addEventListener(type, input, { capture: true });
  return () => {
    for (const type of TAKEOVER_EVENTS) root.removeEventListener(type, input, { capture: true });
  };
}

/** What a controller is built from. */
export type ControllerOptions = {
  root: HTMLElement;
  watched: HTMLElement;
  /** Required visible share of the watched element; half by default. */
  visibleShare?: number;
  onCaption: (caption: DemoCaption | null) => void;
  timeline: DemoTimeline;
  /** The island's current handlers, read each time one is needed. */
  handlers: () => DemoHandlers;
  autoplay?: boolean;
  onEvent?: (event: DemoEvent) => void;
  onChapter?: (index: number) => void;
  applyCheckpoint?: (checkpoint: DemoCheckpoint) => Promise<void>;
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
  /** The current chapter, initially zero (also zero for flat scripts). */
  readonly chapterIndex: number;
  /** True while a script is playing or held, or a reader step is active. */
  readonly playing: boolean;
  /**
   * Restores a chapter without playing any steps or waiting on the stage.
   * Resolves true once the island shows the chapter, false when the redraw failed
   * (logged, the island keeps what it had) or a later seek, takeover or dispose got in first.
   * A result renderer replaces the start checkpoint and leaves the cursor hidden.
   */
  seek(chapter: number, showResult?: () => Promise<void>): Promise<boolean>;
  /** Starts a ready demo or continues a paused run. */
  play(): void;
  /** Runs one reader step without reset or pointer travel; ignored during another run. */
  perform(step: DemoStep): Promise<void>;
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
    onCaption,
    label,
    played,
    paused = false,
    onPlayed,
  } = options;
  const auto = options.autoplay ?? true;
  let status: DemoStatus = played ? "done" : !auto ? "ready" : paused ? "paused" : "waiting";
  let stage: Stage = { ready: false, offscreen: true, hidden: false };
  let readerPaused = !played && paused;
  let chapterIndex = 0;
  let position: number | null = null;
  let seekState: "none" | "pending" | "held" = "none";
  let revision = 0;
  let disposed = false;
  let positionedCursor: { clock: PausableClock; cursor: CursorMover; target: DemoTarget } | null =
    null;
  const emit = (event: DemoEvent) => options.onEvent?.(event);
  const reportChapter = (index: number) => {
    chapterIndex = index;
    options.onChapter?.(index);
  };
  const clearPosition = () => {
    revision += 1;
    position = null;
    seekState = "none";
    positionedCursor?.cursor.hide();
    positionedCursor = null;
  };
  // True while the island shows a state the script put it in and the reader hasn't taken over.
  let scripted = false;
  let run: { abort: AbortController; clock: PausableClock; cursor: CursorMover } | null = null;

  let performed: PerformedStep | null = null;
  let reportedPlaying = false;
  const setStatus = (next: DemoStatus, sync = false) => {
    const playing = run !== null || performed !== null;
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

  const endPerformed = () => {
    const current = performed;
    performed = null;
    current?.cancel();
  };

  /** Ends the current run, if any, and hides its cursor. */
  const endRun = () => {
    onCaption(null);
    endPerformed();
    if (!run) return;
    run.abort.abort(abortError());
    run.cursor.hide();
    run = null;
  };

  const startRun = (kind: "play" | "replay" = "play") => {
    for (const other of liveControllers) {
      if (other !== live && other.active()) other.pause();
    }
    const chapter = position === null ? null : timeline.chapters[position];
    if (position !== null && !chapter) {
      throw new RangeError(`The ${label} demo has no chapter at index ${position}.`);
    }
    const from = chapter?.startStep ?? 0;
    const clock = positionedCursor?.clock ?? createPausableClock();
    const current = {
      abort: new AbortController(),
      clock,
      cursor: positionedCursor?.cursor ?? makeCursor(clock),
    };
    positionedCursor = null;
    position = null;
    seekState = "none";
    revision += 1;
    run = current;
    onPlayed();
    emit({ kind });
    setStatus(readerPaused ? "paused" : "playing");
    applyHolds();
    // Forwarded, not snapshotted: each call reaches the island's latest handlers, whose
    // closures see the state the script's earlier steps produced.
    const island: RunIsland = {
      type: (typing) => handlers().type?.(typing),
      drag: (dragging) => handlers().drag?.(dragging),
      paste: (pasting) => handlers().paste?.(pasting),
      drop: (dropping) => handlers().drop?.(dropping),
      settle: (settling) => handlers().settle?.(settling) ?? Promise.resolve(),
    };
    const context = {
      root,
      onChapter: reportChapter,
      caption: (caption: DemoCaption) => {
        if (run === current && !current.abort.signal.aborted) onCaption(caption);
      },
      island,
      cursor: current.cursor,
      clock,
      signal: current.abort.signal,
    };
    runScript(timeline, context, { from }).then(
      () => {
        if (run !== current) return;
        endRun();
        scripted = false;
        setStatus("done");
        emit({ kind: "done" });
      },
      (error: unknown) => {
        if (isAbort(error) || run !== current) return;
        // A broken script (a renamed control, a failed redraw) still leaves the island whole.
        const message = `The ${label} demo stopped before its end, so it shows its end state.`;
        console.error(message, error);
        emit({ kind: "error", message });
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

  const onReaderInput = (event?: Event) => {
    if (event && performed?.ownsInput(event)) return;
    if (performed) {
      endPerformed();
      setStatus(status, true);
    }
    if (status !== "waiting" && status !== "playing" && status !== "paused" && !scripted) return;
    clearPosition();
    readerPaused = false;
    endRun();
    scripted = false;
    onPlayed();
    // Applied before the event reaches the island, so its handler already sees the script stopped.
    setStatus("done", true);
    emit({ kind: "takeover" });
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
    emit({ kind: "pause" });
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

  const seekChapter = async (
    index: number,
    applyCheckpoint: (checkpoint: DemoCheckpoint) => Promise<void>,
    placeCursor = true,
  ): Promise<boolean> => {
    const previousStatus = status;
    const interrupted = run !== null;
    const previousReaderPaused = readerPaused;
    const previousSeekState = seekState;
    const previousPosition = position;
    const previousCursor = positionedCursor;
    const previousScripted = scripted;
    endRun();
    seekState = "pending";
    setStatus(auto ? "paused" : "ready", true);
    positionedCursor?.cursor.hide();
    positionedCursor = null;
    readerPaused = false;
    const request = ++revision;
    scripted = true;
    try {
      const chapter = timeline.chapters[index];
      if (!chapter) throw new RangeError(`The ${label} demo has no chapter at index ${index}.`);
      await applyCheckpoint(chapter.checkpoint);
      if (disposed || request !== revision) return false;
      position = index;
      const entry = timeline.steps[chapter.startStep];
      if (!entry) {
        throw new RangeError(`The ${label} demo has no first step for chapter at index ${index}.`);
      }
      const first = entry.step;
      if (placeCursor && "target" in first) {
        const clock = createPausableClock();
        const cursor = makeCursor(clock);
        const element = resolveTarget(root, first.target);
        positionedCursor = { clock, cursor, target: first.target };
        cursor.place(element);
      }
      seekState = "held";
      setStatus(auto ? "paused" : "ready");
      reportChapter(index);
      emit({ kind: "seek", chapter: index });
      return true;
    } catch (error) {
      if (disposed || request !== revision) return false;
      positionedCursor?.cursor.hide();
      positionedCursor = previousCursor;
      if (positionedCursor) {
        try {
          positionedCursor.cursor.place(resolveTarget(root, positionedCursor.target));
        } catch (restoreError) {
          // A failed redraw may have removed the previous target altogether.
          if (!(restoreError instanceof DemoTargetError)) throw restoreError;
        }
      }
      position = previousPosition;
      scripted = previousScripted;
      readerPaused = interrupted ? false : previousReaderPaused;
      seekState = interrupted ? "held" : previousSeekState;
      setStatus(interrupted ? (auto ? "paused" : "ready") : previousStatus);
      const message = `The ${label} demo could not seek to chapter ${index}.`;
      console.error(message, error);
      emit({ kind: "error", message });
      startWhenReady();
      return false;
    }
  };

  return {
    get status() {
      return status;
    },
    get playing() {
      return run !== null || performed !== null;
    },
    get chapterIndex() {
      return chapterIndex;
    },
    seek(index, showResult) {
      if (!Number.isInteger(index) || index < 0 || index >= timeline.chapters.length) {
        throw new RangeError(
          `Chapter index ${index} is outside ${timeline.chapters.length} chapters.`,
        );
      }
      const applyCheckpoint = showResult ?? options.applyCheckpoint;
      if (!applyCheckpoint) throw new TypeError(`The ${label} demo needs applyCheckpoint to seek.`);
      return seekChapter(index, applyCheckpoint, !showResult);
    },
    async perform(step) {
      if (disposed || run || performed || seekState === "pending") return;
      const after = status === "ready" ? "ready" : "done";
      onReaderInput();
      // A reader step owns the island even when autoplay has not started.
      clearPosition();
      scripted = false;
      readerPaused = false;
      if (after !== "ready") onPlayed();
      const current = performStep(root, step, handlers, true, label);
      performed = current;
      setStatus(after);
      await current.done;
      if (performed !== current) return;
      performed = null;
      setStatus(after);
    },
    play() {
      if (performed) return;
      if (seekState === "pending") return;
      if (status === "ready" || (status === "paused" && seekState === "held")) {
        if (position === null) {
          handlers().reset();
          if (timeline.chapters.length) reportChapter(0);
        }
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
        if (run) emit({ kind: "play" });
      }
      applyHolds();
      startWhenReady();
    },
    pause,
    replay() {
      clearPosition();
      if (timeline.chapters.length) reportChapter(0);
      endRun();
      readerPaused = false;
      handlers().reset();
      scripted = true;
      startRun("replay");
    },
    dispose() {
      disposed = true;
      clearPosition();
      liveControllers.delete(live);
      stopWatching();
      stopReaderInput();
      endRun();
      if (scripted) handlers().showEnd();
      scripted = false;
    },
  };
}
