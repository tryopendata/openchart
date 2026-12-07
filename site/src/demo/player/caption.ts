/**
 * What the playbar says while a script step acts on a control: the control's
 * label, and for a field the text typed so far. A caption mirrors a control
 * the reader may not have on screen, so its words are the control's own
 * accessible name unless the step carries a `caption`.
 */
import { accessibleName, roleOf } from "./resolve-target";
import type { DemoStep } from "./script";

/** The steps that act on a control, and so have a caption. */
export type CaptionedStep = Extract<
  DemoStep,
  { kind: "click" | "type" | "drag" | "paste" | "dropFile" }
>;

/** One control as the playbar mirrors it. */
export type DemoCaption =
  | { kind: "press"; label: string }
  | { kind: "type"; label: string; text: string }
  | { kind: "drag"; label: string };

/**
 * The caption for `step` acting on `element`, or null when the control has no
 * name to show. A click on a text field mirrors the field with its current
 * value; a type step mirrors it with `typed`, the text entered so far.
 */
export function captionFor(
  step: CaptionedStep,
  element: HTMLElement,
  typed?: string,
): DemoCaption | null {
  const label = ("caption" in step ? step.caption : undefined) || accessibleName(element);
  if (!label) return null;
  if (step.kind === "type") return { kind: "type", label, text: typed ?? "" };
  if (step.kind === "drag") return { kind: "drag", label };
  if (
    element instanceof HTMLInputElement &&
    ["textbox", "searchbox"].includes(roleOf(element) ?? "")
  ) {
    return { kind: "type", label, text: element.value };
  }
  return { kind: "press", label };
}
