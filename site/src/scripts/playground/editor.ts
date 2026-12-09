/**
 * The page's editor behind EditorHandle. The textarea is the instant baseline
 * and the fallback when CodeMirror (editor-codemirror.ts, loaded lazily)
 * cannot load; createEditor hands out one handle that survives the swap. Tab
 * indents by two spaces; Escape then Tab moves focus on, so neither editor
 * traps a keyboard reader. Also binds the editor's Format and Check shortcuts.
 */
import type { EditorHandle, Problem, SourceRange } from "./types";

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

/** The page's editor: an EditorHandle that ships locked until the page is wired. */
export interface PageEditor extends EditorHandle {
  /** Clears the read-only and `aria-busy` state the page ships the editor in. */
  unlock(): void;
  /**
   * Puts text in that the reader never typed (the first load, the resync after
   * the swap) with no undo step, so Undo can't empty the editor back past it.
   */
  loadText(text: string): void;
}

/** Set on the editor's pane once the CodeMirror swap is done ("codemirror") or has failed ("textarea"). */
export const EDITOR_SETTLED_ATTR = "data-editor";

/** Builds the richer editor in the textarea's place. */
export type EditorUpgrade = (textarea: HTMLTextAreaElement) => Promise<PageEditor>;

/** Loads the CodeMirror chunk on demand; it is never part of the page's up-front script. */
async function loadCodeMirror(textarea: HTMLTextAreaElement): Promise<PageEditor> {
  const { createCodeMirrorEditor } = await import("./editor-codemirror");
  return createCodeMirrorEditor(textarea);
}

/** The textarea as a PageEditor: unlocking clears its `readonly` and `aria-busy`. */
function textareaPageEditor(textarea: HTMLTextAreaElement): PageEditor {
  return {
    ...createTextareaEditor(textarea),
    // Setting a textarea's value already clears its undo history.
    loadText(text) {
      textarea.value = text;
    },
    unlock() {
      textarea.readOnly = false;
      textarea.removeAttribute("aria-busy");
    },
  };
}

/**
 * Returns the page's editor at once, backed by the textarea, and swaps
 * CodeMirror in behind the same handle when its chunk arrives. Listeners, the
 * text, the lock and the diagnostics carry over the swap. If the chunk fails to
 * load or build, the textarea stays and the failure is logged once.
 */
export function createEditor(
  textarea: HTMLTextAreaElement,
  upgrade: EditorUpgrade = loadCodeMirror,
): PageEditor {
  const listeners = new Set<(text: string) => void>();
  const notify = (text: string) => {
    for (const listener of listeners) listener(text);
  };
  let live = textareaPageEditor(textarea);
  let stopListening = live.onChange(notify);
  let unlocked = false;
  let diagnostics: readonly Problem[] = [];

  function adopt(next: PageEditor): void {
    stopListening();
    live = next;
    stopListening = next.onChange(notify);
    // Calls made between the swap and here reached the textarea, which has left the page.
    if (next.getText() !== textarea.value) next.loadText(textarea.value);
    if (unlocked) next.unlock();
    next.setDiagnostics(diagnostics);
  }

  // The pane says which editor it settled on, once the swap is done or has failed.
  const pane = textarea.parentElement;
  upgrade(textarea).then(
    (next) => {
      adopt(next);
      pane?.setAttribute(EDITOR_SETTLED_ATTR, "codemirror");
    },
    (error: unknown) => {
      console.error("The code editor failed to load; the plain text editor stays", error);
      pane?.setAttribute(EDITOR_SETTLED_ATTR, "textarea");
    },
  );

  return {
    getText: () => live.getText(),
    setText: (text) => live.setText(text),
    loadText: (text) => live.loadText(text),
    onChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    select: (range) => live.select(range),
    setDiagnostics(problems) {
      diagnostics = problems;
      live.setDiagnostics(problems);
    },
    focus: () => live.focus(),
    unlock() {
      unlocked = true;
      live.unlock();
    },
  };
}

/** What the editor's keyboard shortcuts run. */
export type EditorShortcuts = { format(): void; check(): void };

const SHORTCUT_KEYS = new Map<string, keyof EditorShortcuts>([
  ["s", "format"],
  ["enter", "check"],
]);

/**
 * Binds Cmd/Ctrl+S to Format (instead of the browser's save dialog) and
 * Cmd/Ctrl+Enter to an immediate check, for whichever editor is live inside
 * `container`. Listens in the capture phase so CodeMirror's own Mod-Enter
 * binding never sees the key.
 */
export function bindEditorShortcuts(container: HTMLElement, shortcuts: EditorShortcuts): void {
  container.addEventListener(
    "keydown",
    (event) => {
      if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return;
      const shortcut = SHORTCUT_KEYS.get(event.key.toLowerCase());
      if (!shortcut) return;
      event.preventDefault();
      event.stopPropagation();
      shortcuts[shortcut]();
    },
    { capture: true },
  );
}
