/** Checks title wrapping against the starting title using the chart's resolved geometry. */
import {
  type MeasureTextFn,
  type ResolvedChromeElement,
  wrapText,
} from "@opendata-ai/openchart-core";
import { editSpec } from "./edit-spec";

export function titleFitsLines(
  text: string,
  title: ResolvedChromeElement,
  measure: MeasureTextFn,
): boolean {
  const initial = editSpec.chrome?.title;
  const startingText = typeof initial === "string" ? initial : (initial?.text ?? "");
  const lines = (value: string) =>
    wrapText(
      value,
      title.style.fontSize,
      title.style.fontWeight,
      title.maxWidth,
      measure,
      title.style.fontFamily,
    ).length;
  return lines(text) <= lines(startingText);
}
