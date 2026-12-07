/** Connects a landing island to the player after motion tools and its chart are ready. */
import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useMotionTools } from "../../components/shared/use-motion-tools";
import {
  createDemoController,
  type DemoController,
  type DemoHandlers,
  type DemoStatus,
} from "../player/controller";
import { gsapCursor, silentCursor } from "../player/cursor";
import { watchReaderInput } from "../player/reader-input";
import { compileScript, type DemoScript, type DemoTiming } from "../player/script";

/** Existing callers use false when ready and null while their chart is mounting. */
export type DemoDock = {
  stageRef: RefObject<HTMLElement | null>;
  docked: false | null;
};
export type DemoOptions = {
  autoplay?: boolean;
  dock?: DemoDock;
  timing?: Partial<DemoTiming>;
  label?: string;
};
export type DemoPlayer = {
  status: DemoStatus;
  playing: boolean;
  cursor: "arrow" | null;
  cursorRef: RefObject<HTMLDivElement | null>;
  play: () => void;
  pause: () => void;
  replay: () => void;
};

export function useDemo(
  rootRef: RefObject<HTMLElement | null>,
  script: DemoScript,
  handlers: DemoHandlers,
  options: DemoOptions = {},
): DemoPlayer {
  const { timing, label = "landing", autoplay = true, dock } = options;
  const held = dock?.docked === null;
  const tools = useMotionTools(`the ${label} demo`);
  const [{ status, playing }, setPlayback] = useState<{ status: DemoStatus; playing: boolean }>({
    status: "still",
    playing: false,
  });
  const cursorRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<DemoController | null>(null);
  const handlersRef = useRef(handlers);
  const scriptRef = useRef(script);
  const timingRef = useRef(timing);
  const playedRef = useRef(false);
  const pausedRef = useRef(false);
  useLayoutEffect(() => {
    handlersRef.current = handlers;
    scriptRef.current = script;
    timingRef.current = timing;
  });
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    return watchReaderInput(root, () => {
      pausedRef.current = false;
      if (!controllerRef.current) playedRef.current = true;
    });
  }, [rootRef]);
  useEffect(() => {
    const root = rootRef.current;
    if (!tools || !root || held) return;
    const controller = createDemoController({
      root,
      timeline: compileScript(scriptRef.current, timingRef.current),
      autoplay,
      watched: root,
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
      played: playedRef.current,
      paused: pausedRef.current,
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
  }, [tools, held, rootRef, label, autoplay]);
  return {
    status,
    playing,
    cursor: tools === null ? null : "arrow",
    cursorRef,
    play: () => {
      pausedRef.current = false;
      controllerRef.current?.play();
    },
    pause: () => {
      pausedRef.current = true;
      controllerRef.current?.pause();
    },
    replay: () => {
      pausedRef.current = false;
      controllerRef.current?.replay();
    },
  };
}
