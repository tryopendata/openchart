/**
 * Renders problems and warnings into the problems list. Problems with a source
 * range are buttons that select the range in the editor.
 */
import type { Problem, SourceRange } from "./types";

/** Replaces the list's content: errors first, then warnings deduplicated by message. */
export function renderProblems(
  _list: HTMLElement,
  _problems: readonly Problem[],
  _warnings: readonly Problem[],
  _onSelect: (range: SourceRange) => void,
): void {
  throw new Error("not implemented");
}
