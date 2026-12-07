/**
 * The demo's one control: Pause while the script plays, Play while it is
 * ready or paused, Replay once it has played or
 * the reader took over. It renders nothing while the player is still (no
 * motion), so the server render and readers without motion never get a dead
 * button. Pressing it never counts as the reader taking over the demo.
 */
import "../styles/demo-pointer.css";
import { CONTROL_ATTRIBUTE, type DemoStatus } from "../player/controller";
import type { DemoPlayer } from "./use-demo";

type ControlPlayer = Pick<DemoPlayer, "status" | "play" | "pause"> &
  Partial<Pick<DemoPlayer, "replay">>;
type ControlFace = {
  text: "Play" | "Pause" | "Replay";
  name: string;
  act: (player: ControlPlayer) => void;
};

const PLAY: ControlFace = { text: "Play", name: "Play demo", act: (player) => player.play() };
const PAUSE: ControlFace = { text: "Pause", name: "Pause demo", act: (player) => player.pause() };
const REPLAY: ControlFace = {
  text: "Replay",
  name: "Replay demo",
  act: (player) => player.replay?.(),
};

/** What the control says and does in each status. */
const FACES: Record<Exclude<DemoStatus, "still">, ControlFace> = {
  ready: PLAY,
  waiting: PAUSE,
  playing: PAUSE,
  paused: PLAY,
  done: REPLAY,
};

/** The Pause and Play button for `player`, with Replay when the player supplies it. */
export function DemoControl({
  player,
  className,
  labels,
}: {
  player: ControlPlayer;
  className?: string;
  labels?: { Play?: string; Pause?: string; Replay?: string };
}) {
  if (player.status === "still" || (player.status === "done" && !player.replay)) return null;
  const face = FACES[player.status];
  return (
    <button
      type="button"
      className={className ? `btn demo-player-control ${className}` : "btn demo-player-control"}
      aria-label={labels?.[face.text] ?? face.name}
      onClick={() => face.act(player)}
      {...{ [CONTROL_ATTRIBUTE]: "" }}
    >
      {face.text}
    </button>
  );
}
