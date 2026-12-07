/**
 * The drawn pointer: an ink arrow with a paper outline, hidden from assistive
 * technology and from the pointer, positioned against the island's root (give
 * the root `position: relative`). It renders only when the player has a cursor
 * to move, and stays invisible until the script starts.
 */
import "../styles/demo-pointer.css";
import type { DemoPlayer } from "./use-demo";

/** The arrow's outline, tip at the top-left corner of a 16 by 22 box. */
const ARROW_PATH = "M1 1 L1 17.5 L5.2 13.6 L8 20.4 L10.9 19.2 L8.2 12.6 L14 12.4 Z";

/** The travelling arrow, for mouse and touch, while motion is available. */
export function DemoPointer({ player }: { player: DemoPlayer }) {
  if (!player.cursor) return null;
  return (
    <div ref={player.cursorRef} className="demo-pointer" aria-hidden="true">
      <span data-demo-file hidden className="demo-pointer-file" />
      {/* Named so a test can find it among hidden elements; aria-hidden above keeps it from readers. */}
      <svg role="img" aria-label="Demo pointer" viewBox="0 0 16 22" width="16" height="22">
        <path d={ARROW_PATH} />
      </svg>
    </div>
  );
}
