/** Limits edit gestures to moving the callout and editing the title text. */

/** What the guard needs from the chart. */
export type EditGuardChart = {
  /** Selects the callout (and focuses the chart). */
  selectCallout: () => void;
  /** Clears the selection. */
  deselect: () => void;
  selectTitle: () => void;
  titleSelected: () => boolean;
  /** True while the callout is selected. */
  calloutSelected: () => boolean;
};

/** The callout group whose label can be dragged. */
const CALLOUT_SELECTOR = '[data-annotation-index="0"]';
/** Everything the library makes editable or draggable. */
const EDITABLE_SELECTOR =
  "[data-annotation-index], [data-chrome-key], .oc-legend, [data-legend-index], .oc-connector-handle, .oc-anchor-handle";
/** Parts of the callout that edit something other than its position. */
const CALLOUT_HANDLE_SELECTOR = ".oc-connector-handle, .oc-anchor-handle";
const BLOCKED_KEYS = new Set(["Delete", "Backspace"]);
const TITLE_SELECTOR = '[data-chrome-key="title"]';
const PRESS_EVENTS = ["mousedown", "touchstart", "click"] as const;

/** True when a press on `target` would select or drag something other than the callout. */
function pressesSomethingElse(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  if (target.closest(CALLOUT_HANDLE_SELECTOR)) return true;
  const editable = target.closest(EDITABLE_SELECTOR);
  return editable !== null && !editable.closest(CALLOUT_SELECTOR);
}

/** True when `target` is the chart's own SVG, the element that holds keyboard focus in edit mode. */
const isChartSvg = (target: EventTarget | null) =>
  target instanceof SVGSVGElement &&
  target.ownerSVGElement === null &&
  target.closest(".oc-chart-root") !== null;

/** Guards the chart inside `stage`; returns the teardown. */
export function guardEdits(stage: HTMLElement, chart: EditGuardChart): () => void {
  const swallow = (event: Event) => {
    event.preventDefault();
    event.stopPropagation();
  };
  const onPress = (event: Event) => {
    if (event.target instanceof Element && event.target.closest(TITLE_SELECTOR)) {
      // Mouse and touch presses start a title drag in the library.
      if (event.type !== "click") event.stopPropagation();
      return;
    }
    if (pressesSomethingElse(event.target)) event.stopPropagation();
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (!isChartSvg(event.target)) return;
    if (event.key === "Enter" && !chart.titleSelected()) return swallow(event);
    if (BLOCKED_KEYS.has(event.key)) return swallow(event);
    if (event.key !== "Tab") return;
    event.stopPropagation();
    if (!event.shiftKey && chart.calloutSelected()) {
      event.preventDefault();
      chart.selectTitle();
      return;
    }
    if (event.shiftKey && chart.titleSelected()) {
      event.preventDefault();
      chart.selectCallout();
      return;
    }
    // Leaving the chart either way: drop the selection and let the browser move focus on.
    chart.deselect();
  };
  const onFocusIn = (event: FocusEvent) => {
    const target = event.target;
    if (isChartSvg(target) && (target as Element).matches(":focus-visible")) {
      if (!chart.calloutSelected()) chart.selectCallout();
    }
  };

  const onDoubleClick = (event: Event) => {
    if (!(event.target instanceof Element && event.target.closest(TITLE_SELECTOR))) swallow(event);
  };
  stage.addEventListener("dblclick", onDoubleClick, true);
  stage.addEventListener("keydown", onKeyDown, true);
  stage.addEventListener("focusin", onFocusIn);
  for (const type of PRESS_EVENTS) stage.addEventListener(type, onPress, true);
  return () => {
    stage.removeEventListener("dblclick", onDoubleClick, true);
    stage.removeEventListener("keydown", onKeyDown, true);
    stage.removeEventListener("focusin", onFocusIn);
    for (const type of PRESS_EVENTS) stage.removeEventListener(type, onPress, true);
  };
}
