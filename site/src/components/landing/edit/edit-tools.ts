/**
 * Everything the edit section needs only once its chart is live, as one lazy
 * chunk: the rule deciding which edits apply (it carries the chart library's
 * core), the guard that narrows the library's edit gestures, the touch relay
 * and the self-demonstration. None of it does anything before the live chart
 * exists, so none of it rides in the page's up-front JavaScript.
 */
import type { MeasureTextFn, ResolvedChromeElement } from "@opendata-ai/openchart-core";
import { titleFitsLines } from "./title-layout";

export { playCalloutDemo } from "./callout-demo";
export { guardEdits } from "./edit-guard";
export {
  moveTransaction,
  reduceEdit,
  restoreEditState,
  STORAGE_KEY,
  transactionLine,
} from "./edit-state";
export { relayDetachedTouches } from "./touch-drag-relay";

export { watchCalloutDrag } from "./watch-callout-drag";

/** Uses the chart font and wrap width for the title acceptance rule. */
export function acceptsTitleAtLayout(text: string, title: ResolvedChromeElement): boolean {
  const context = document.createElement("canvas").getContext("2d");
  if (!context) return false;
  const measure: MeasureTextFn = (text, size, weight, family) => {
    context.font = `${weight ?? 400} ${size}px ${family ?? title.style.fontFamily}`;
    return { width: context.measureText(text).width, height: size };
  };
  return titleFitsLines(text, title, measure);
}
