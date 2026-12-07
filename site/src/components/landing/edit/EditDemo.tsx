/** Plays the callout drag and commits its preview through the chart's edit handler. */
import { type RefObject, useLayoutEffect, useRef, useState } from "react";
import { createPortal, flushSync } from "react-dom";
import { drag, wait } from "../../../demo/player/script";
import { DemoControl } from "../../../demo/react/DemoControl";
import { DemoPointer } from "../../../demo/react/DemoPointer";
import { useDemo } from "../../../demo/react/use-demo";
import type { Offset } from "./callout-offset";
import { startOffset } from "./edit-spec";

const END = { dx: 150, dy: 84 };
const SCRIPT = [
  wait(500),
  drag(
    { testId: "edit-callout" },
    { x: END.dx - startOffset.dx, y: END.dy - startOffset.dy },
    1350,
  ),
];

type Props = {
  root: RefObject<HTMLDivElement | null>;
  stage: RefObject<HTMLDivElement | null>;
  readerInput: RefObject<boolean>;
  saved: boolean;
  reset: () => void;
  setOffset: (offset: Offset | null) => void;
  commit: (offset: Offset) => void;
  onPlaying: (playing: boolean) => void;
};

export default function EditDemo({
  root,
  stage,
  readerInput,
  saved,
  reset,
  setOffset,
  commit,
  onPlaying,
}: Props) {
  const figure = useRef<HTMLElement | null>(null);
  // The player resolves HTML targets; the chart draws its callout in SVG.
  const target = useRef<HTMLSpanElement>(null);
  const preview = useRef<Offset | null>(null);
  const [autoplay, setAutoplay] = useState(() => !readerInput.current && !saved);
  const commitPreview = () => {
    const offset = preview.current;
    preview.current = null;
    if (offset) commit(offset);
  };
  useLayoutEffect(() => {
    figure.current = root.current?.closest("figure") ?? null;
  }, [root]);
  // A pen press takes over at once. A touch on the plot may start a scroll.
  useLayoutEffect(() => {
    const element = figure.current;
    if (!element) return;
    const input = (event: PointerEvent) => {
      if (event.target instanceof Element && event.target.closest("[data-demo-control]")) return;
      if (
        !event.isTrusted ||
        (event.pointerType !== "touch" && event.pointerType !== "pen") ||
        (event.pointerType === "touch" &&
          !(
            event.target instanceof Element &&
            event.target.closest(".oc-annotation-text, .edit-reset")
          ))
      )
        return;
      if (!player.playing && !autoplay) return;
      flushSync(() => {
        commitPreview();
        // Recreating a consumed controller ends playback before the native gesture.
        setAutoplay((current) => !current);
      });
    };
    element.addEventListener("pointerdown", input, true);
    return () => element.removeEventListener("pointerdown", input, true);
  });
  const player = useDemo(
    figure,
    SCRIPT,
    {
      reset: () => {
        reset();
        preview.current = null;
        setOffset(startOffset);
      },
      showEnd: () => {
        preview.current = null;
        setOffset(null);
      },
      drag: ({ x, y, complete }) => {
        const offset = { dx: startOffset.dx + x, dy: startOffset.dy + y };
        preview.current = offset;
        flushSync(() => setOffset(offset));
        if (complete) commitPreview();
      },
    },
    { label: "edit callout", autoplay },
  );
  useLayoutEffect(() => {
    if (!player.playing) {
      commitPreview();
      setOffset(null);
    }
    onPlaying(player.playing);
  });
  useLayoutEffect(() => {
    const element = stage.current;
    if (!element) return;
    const measure = () => {
      const label = element.querySelector(".oc-annotation-label");
      if (!label || !target.current) return;
      const box = label.getBoundingClientRect();
      const frame = element.getBoundingClientRect();
      Object.assign(target.current.style, {
        left: `${box.x - frame.x}px`,
        top: `${box.y - frame.y}px`,
        width: `${box.width}px`,
        height: `${box.height}px`,
      });
    };
    const observer = new MutationObserver(measure);
    const resize = new ResizeObserver(measure);
    observer.observe(element, { childList: true, subtree: true });
    resize.observe(element);
    measure();
    return () => {
      observer.disconnect();
      resize.disconnect();
    };
  }, [stage]);
  return (
    <>
      <DemoControl
        player={{ ...player, status: player.status === "ready" ? "done" : player.status }}
      />
      {stage.current &&
        createPortal(
          <span
            ref={target}
            data-testid="edit-callout"
            aria-hidden="true"
            className="edit-demo-target"
          />,
          stage.current,
        )}
      {figure.current && createPortal(<DemoPointer player={player} />, figure.current)}
    </>
  );
}
