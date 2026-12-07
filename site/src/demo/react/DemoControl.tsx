/**
 * The demo's one control: Pause while the script plays, Play while it is
 * ready or paused, Replay once it has played or
 * the reader took over. It renders nothing while the player is still (no
 * motion), so the server render and readers without motion never get a dead
 * button. Pressing it never counts as the reader taking over the demo.
 */
import "../styles/demo-pointer.css";
import type { DemoStatus } from "../player/controller";
import { CONTROL_ATTRIBUTE } from "../player/reader-input";
import type { DemoPlayer } from "./use-demo";

type ControlPlayer = Pick<DemoPlayer, "status" | "play" | "pause" | "replay">;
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
  act: (player) => player.replay(),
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
export function DemoControl({ player }: { player: ControlPlayer }) {
  if (player.status === "still") return null;
  const face = FACES[player.status];
  return (
    <button
      type="button"
      className="btn demo-player-control"
      aria-label={face.name}
      onClick={() => face.act(player)}
      {...{ [CONTROL_ATTRIBUTE]: "" }}
    >
      {face.text}
    </button>
  );
}
