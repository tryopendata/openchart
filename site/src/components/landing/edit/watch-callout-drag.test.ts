/** Exercises mouse previews on browsers without a TouchEvent constructor. */
import { heuristicMeasure } from "@opendata-ai/openchart-core";
import { compileChart } from "@opendata-ai/openchart-engine";
import { expect, it, vi } from "vitest";
import { editSpec } from "./edit-spec";
import { transactionLine } from "./edit-state";
import { watchCalloutDrag } from "./watch-callout-drag";

it("reports and clears a mouse preview when TouchEvent is unavailable", () => {
  vi.stubGlobal("TouchEvent", undefined);
  const stage = document.createElement("div");
  stage.innerHTML =
    '<div class="oc-chart-root"><svg><g class="oc-annotation-text" data-annotation-index="0"><text>Callout</text></g></svg></div>';
  document.body.append(stage);
  const svg = stage.querySelector("svg");
  const label = stage.querySelector("text");
  if (!svg || !label) throw new Error("The drag fixture has no callout.");
  Object.defineProperty(svg, "viewBox", { value: { baseVal: { width: 720, height: 480 } } });
  svg.getBoundingClientRect = () => new DOMRect(0, 0, 720, 480);
  const layout = compileChart(editSpec, { width: 720, height: 480, measureText: heuristicMeasure });
  const rows: (string | null)[] = [];
  const errors: unknown[] = [];
  const onError = (event: ErrorEvent) => {
    errors.push(event.error);
    event.preventDefault();
  };
  window.addEventListener("error", onError);
  const stop = watchCalloutDrag(
    stage,
    () => ({ layout, spec: editSpec }),
    (transaction) => rows.push(transaction ? transactionLine(transaction) : null),
  );
  try {
    label.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, clientX: 500, clientY: 100 }));
    document.dispatchEvent(new MouseEvent("mousemove", { clientX: 460, clientY: 150 }));
    document.dispatchEvent(new MouseEvent("mouseup"));
    expect(errors).toEqual([]);
    expect(rows).toEqual(['set /annotations/0/offset {"dx":72,"dy":58} +2 more', null]);
  } finally {
    stop();
    stage.remove();
    window.removeEventListener("error", onError);
    vi.unstubAllGlobals();
  }
});
