/** Reports a provisional transaction while the library previews a mouse or touch drag. */
import type { ChartLayout, ChartSpec, EditTransaction } from "@opendata-ai/openchart-core";
import {
  createAnnotationEditContext,
  inverseLabelPlacement,
  previewAnnotationMove,
} from "@opendata-ai/openchart-engine";
import { moveTransaction } from "./edit-state";

const ref = { type: "annotation", index: 0, path: "/annotations/0" } as const;
export function watchCalloutDrag(
  stage: HTMLElement,
  read: () => { layout: ChartLayout; spec: ChartSpec } | null,
  report: (transaction: EditTransaction | null) => void,
): () => void {
  let stop: (() => void) | null = null;
  const start = (event: MouseEvent | TouchEvent) => {
    if (
      !(event.target instanceof Element) ||
      !event.target.closest('.oc-annotation-text[data-annotation-index="0"]')
    )
      return;
    if (event instanceof MouseEvent && event.button !== 0) return;
    if (event instanceof TouchEvent && event.touches.length !== 1) return;
    const source = read();
    const svg = stage.querySelector(".oc-chart-root svg");
    if (!source || !(svg instanceof SVGSVGElement)) return;
    stop?.();
    const point = event instanceof MouseEvent ? event : event.touches[0];
    if (!point) return;
    const from = { x: point.clientX, y: point.clientY };
    const box = svg.getBoundingClientRect();
    const scaleX = svg.viewBox.baseVal.width / box.width;
    const scaleY = svg.viewBox.baseVal.height / box.height;
    const context = createAnnotationEditContext(source.layout, source.spec);
    const move = (event: MouseEvent | TouchEvent) => {
      const point = event instanceof MouseEvent ? event : event.touches[0];
      if (!point) return;
      const delta = {
        dx: (point.clientX - from.x) * scaleX,
        dy: (point.clientY - from.y) * scaleY,
      };
      if (Math.abs(delta.dx) <= 3 && Math.abs(delta.dy) <= 3) return;
      const preview = previewAnnotationMove(context, ref, delta);
      if (!preview.bounds) return;
      const placement = inverseLabelPlacement(context, ref, preview.bounds);
      if (placement.offset?.dx === undefined || placement.offset.dy === undefined) return;
      report(moveTransaction({ dx: placement.offset.dx, dy: placement.offset.dy }));
    };
    const end = () => {
      stop?.();
      report(null);
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") end();
    };
    stop = () => {
      document.removeEventListener("mousemove", move);
      document.removeEventListener("touchmove", move);
      document.removeEventListener("mouseup", end);
      document.removeEventListener("touchend", end);
      document.removeEventListener("touchcancel", end);
      document.removeEventListener("keydown", key, true);
      stage.removeEventListener("oc-cancel-drag", end, true);
      stop = null;
    };
    document.addEventListener("mousemove", move);
    document.addEventListener("touchmove", move, { passive: true });
    document.addEventListener("mouseup", end);
    document.addEventListener("touchend", end);
    document.addEventListener("touchcancel", end);
    document.addEventListener("keydown", key, true);
    stage.addEventListener("oc-cancel-drag", end, true);
  };
  stage.addEventListener("mousedown", start, true);
  stage.addEventListener("touchstart", start, { capture: true, passive: true });
  return () => {
    stop?.();
    stage.removeEventListener("mousedown", start, true);
    stage.removeEventListener("touchstart", start, true);
  };
}
