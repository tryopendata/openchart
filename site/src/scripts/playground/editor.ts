/**
 * The textarea editor behind EditorHandle: the instant baseline, and the
 * fallback when a richer editor cannot load. Tab indents by two spaces; Escape
 * then Tab moves focus on, so the textarea never traps a keyboard reader.
 */
import type { EditorHandle, SourceRange } from "./types";

const INDENT = "  ";

/** Inserts the indent at the selection, replacing any selected text, and leaves the caret after it. */
function insertIndent(textarea: HTMLTextAreaElement): void {
  const { selectionStart, selectionEnd, value } = textarea;
  textarea.value = `${value.slice(0, selectionStart)}${INDENT}${value.slice(selectionEnd)}`;
  const caret = selectionStart + INDENT.length;
  textarea.setSelectionRange(caret, caret);
}

/** Scrolls so the line holding `offset` sits mid-textarea. The textarea doesn't wrap, so lines map to rows. */
function scrollToOffset(textarea: HTMLTextAreaElement, offset: number): void {
  const line = textarea.value.slice(0, offset).split("\n").length - 1;
  const lineHeight = Number.parseFloat(getComputedStyle(textarea).lineHeight);
  // "normal" (or no layout, as in tests) gives NaN; the browser's own caret scroll then stands.
  if (!Number.isFinite(lineHeight)) return;
  textarea.scrollTop = Math.max(0, line * lineHeight - textarea.clientHeight / 2);
}

/** Wraps the page's textarea as an EditorHandle. */
export function createTextareaEditor(textarea: HTMLTextAreaElement): EditorHandle {
  const listeners = new Set<(text: string) => void>();
  const notify = () => {
    for (const listener of listeners) listener(textarea.value);
  };
  let escaped = false;

  textarea.addEventListener("input", notify);
  textarea.addEventListener("keydown", (event) => {
    const plainTab =
      event.key === "Tab" && !event.shiftKey && !event.altKey && !event.ctrlKey && !event.metaKey;
    if (plainTab && !escaped) {
      event.preventDefault();
      insertIndent(textarea);
      notify();
    }
    escaped = event.key === "Escape";
  });

  return {
    getText: () => textarea.value,
    setText(text: string) {
      textarea.value = text;
    },
    onChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    select({ offset, length }: SourceRange) {
      textarea.focus();
      textarea.setSelectionRange(offset, offset + length);
      scrollToOffset(textarea, offset);
    },
    // The textarea has no inline marks; the problems list carries the diagnostics.
    setDiagnostics() {},
    focus: () => textarea.focus(),
  };
}
