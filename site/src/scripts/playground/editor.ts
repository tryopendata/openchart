/**
 * The textarea editor behind EditorHandle: the instant baseline, and the
 * fallback when a richer editor cannot load.
 */
import type { EditorHandle } from "./types";

/** Wraps the page's textarea as an EditorHandle. */
export function createTextareaEditor(_textarea: HTMLTextAreaElement): EditorHandle {
  throw new Error("not implemented");
}
