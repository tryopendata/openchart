/** Loads the payroll demo player and waits for the preceding playback to stop. */
import { type RefObject, useLayoutEffect, useState } from "react";
import { click, wait } from "../../../demo/player/script";
import { DemoControl } from "../../../demo/react/DemoControl";
import { useDemo } from "../../../demo/react/use-demo";

const MOTION_SCRIPT = [wait(1200), click({ role: "button", name: "Next month" })];

type Props = {
  root: RefObject<HTMLDivElement | null>;
  mounted: boolean;
  readerInput: RefObject<boolean>;
  reset: () => void;
  showEnd: () => void;
};

/** Keeps the silent player on the starting month until the first figure releases it. */
export default function MotionReplayDemo({ root, mounted, readerInput, reset, showEnd }: Props) {
  const [autoplay] = useState(() => !readerInput.current);
  const [playbackState, setPlaybackState] = useState("waiting");
  const [released, setReleased] = useState(false);
  useLayoutEffect(() => {
    const figure = root.current?.closest("#motion")?.querySelector("[data-playback-figure]");
    if (!figure) {
      // No playback figure above: nothing to wait for.
      setPlaybackState("stopped");
      setReleased(true);
      return;
    }
    const report = () => {
      const state = figure.getAttribute("data-playback-state") ?? "waiting";
      setPlaybackState(state);
      if (state === "stopped") setReleased(true);
    };
    const observer = new MutationObserver(report);
    observer.observe(figure, { attributes: true, attributeFilter: ["data-playback-state"] });
    report();
    return () => observer.disconnect();
  }, [root]);
  const player = useDemo(
    root,
    MOTION_SCRIPT,
    { reset, showEnd },
    {
      label: "motion update",
      autoplay,
      dock: { stageRef: root, docked: mounted && released ? false : null },
    },
  );
  const { pause, status } = player;
  useLayoutEffect(() => {
    if (playbackState === "playing" && status === "playing") pause();
  }, [playbackState, pause, status]);
  // While the figure above plays, this demo holds, so it offers no control that would do nothing.
  if (playbackState !== "stopped") return null;
  return (
    <DemoControl
      player={{ ...player, status: player.status === "ready" ? "done" : player.status }}
    />
  );
}
