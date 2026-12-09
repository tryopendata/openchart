/**
 * The CodeMirror editor behind EditorHandle, loaded by editor.ts through
 * `import()` so the page's up-front script never carries it. It takes the
 * textarea's place after first paint with the textarea's text, selection,
 * focus, name, description and lock, keeps `#playground-editor` on its
 * editable element, and shows problems with ranges as lint underlines with
 * gutter markers. Colors come from the site's tokens, so both themes work.
 */
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { json } from "@codemirror/lang-json";
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { type Diagnostic, lintGutter, setDiagnostics } from "@codemirror/lint";
import {
  Annotation,
  Compartment,
  EditorSelection,
  EditorState,
  Transaction,
} from "@codemirror/state";
import { EditorView, keymap, lineNumbers } from "@codemirror/view";
import { tags } from "@lezer/highlight";
import type { PageEditor } from "./editor";
import type { Problem, SourceRange } from "./types";

/** Marks the text changes the page makes, which `onChange` does not report. */
const setByPage = Annotation.define<boolean>();

/** Textarea attributes the editable element keeps: the contract id, name, description and privacy mask. */
const CARRIED_ATTRIBUTES = ["id", "aria-label", "aria-describedby", "data-ph-mask"];

/** JSON token colors, the same as the site's highlighted code blocks (global.css). */
const jsonHighlight = HighlightStyle.define([
  { tag: tags.propertyName, color: "var(--color-code-key)" },
  { tag: tags.string, color: "var(--color-code-string)" },
  { tag: [tags.number, tags.bool, tags.null], color: "var(--color-code-number)" },
  { tag: [tags.separator, tags.squareBracket, tags.brace], color: "var(--color-muted)" },
]);

/** The editor's look, from the tokens in global.css; CodeMirror's own styles outrank the site's layers. */
const siteTheme = EditorView.theme({
  "&": {
    color: "var(--color-ink)",
    backgroundColor: "var(--color-panel)",
    padding: "0",
    fontSize: "13px",
  },
  "&.cm-focused": { outline: "none", borderColor: "var(--color-line-strong)" },
  ".cm-scroller": { fontFamily: "var(--font-mono)", lineHeight: "1.25rem" },
  ".cm-content": { caretColor: "var(--color-ink)", padding: "0.75rem 0" },
  ".cm-cursor, .cm-dropCursor": { borderLeftColor: "var(--color-ink)" },
  "&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground":
    { backgroundColor: "color-mix(in srgb, var(--color-accent) 25%, transparent)" },
  ".cm-gutters": {
    color: "var(--color-muted)",
    backgroundColor: "var(--color-panel)",
    borderRight: "1px solid var(--color-line)",
  },
  ".cm-activeLineGutter": { color: "var(--color-ink)" },
  ".cm-lintRange-error, .cm-lintRange-warning": {
    backgroundImage: "none",
    textDecoration: "underline wavy var(--color-accent)",
    textDecorationSkipInk: "none",
    textUnderlineOffset: "3px",
  },
  ".cm-lintRange-warning": { textDecorationColor: "var(--color-muted)" },
  // CodeMirror draws its markers as a `content` image with fixed colors.
  ".cm-lint-marker-error, .cm-lint-marker-warning": {
    content: "none",
    borderRadius: "50%",
    width: "0.5em",
    height: "0.5em",
    margin: "0.25em",
  },
  ".cm-lint-marker-error": { backgroundColor: "var(--color-accent)" },
  ".cm-lint-marker-warning": { backgroundColor: "var(--color-muted)" },
  ".cm-tooltip": {
    color: "var(--color-ink)",
    backgroundColor: "var(--color-canvas)",
    border: "1px solid var(--color-line)",
  },
  ".cm-diagnostic-error": { borderLeftColor: "var(--color-accent)" },
  ".cm-diagnostic-warning": { borderLeftColor: "var(--color-muted)" },
});

/**
 * Turns problems into CodeMirror diagnostics. Only problems with a range get
 * one (the problems list shows the rest); ranges are clamped to the text, and
 * the suggestion goes on its own line under the message.
 */
export function toDiagnostics(problems: readonly Problem[], textLength: number): Diagnostic[] {
  return problems.flatMap(({ range, severity, message, suggestion }) => {
    if (!range) return [];
    const text = suggestion ? `${message}\n${suggestion}` : message;
    return [{ ...clampRange(range, textLength), severity, message: text }];
  });
}

/** The range as positions inside a text of `textLength`, which may have changed since it was found. */
function clampRange({ offset, length }: SourceRange, textLength: number) {
  const from = Math.min(Math.max(offset, 0), textLength);
  return { from, to: Math.min(from + Math.max(length, 0), textLength) };
}

/** Resolves on the next frame, so the swap happens after the textarea has painted. */
function nextFrame(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}

function carriedAttributes(textarea: HTMLTextAreaElement): Record<string, string> {
  const carried: Record<string, string> = {};
  for (const name of CARRIED_ATTRIBUTES) {
    const value = textarea.getAttribute(name);
    if (value !== null) carried[name] = value;
  }
  return carried;
}

/** Read-only with `aria-busy`, the state the page ships the editor in until it is wired. */
function lockedState() {
  return [EditorState.readOnly.of(true), EditorView.contentAttributes.of({ "aria-busy": "true" })];
}

/** Builds the view from the textarea's text, selection and lock; `onEdit` hears the reader's edits. */
function buildView(
  textarea: HTMLTextAreaElement,
  lock: Compartment,
  onEdit: (text: string) => void,
): EditorView {
  const selection = EditorSelection.single(textarea.selectionStart, textarea.selectionEnd);
  return new EditorView({
    state: EditorState.create({
      doc: textarea.value,
      selection,
      extensions: [
        lineNumbers(),
        history(),
        json(),
        syntaxHighlighting(jsonHighlight),
        lintGutter(),
        keymap.of([...defaultKeymap, ...historyKeymap, indentWithTab]),
        lock.of(textarea.readOnly ? lockedState() : []),
        EditorView.contentAttributes.of(carriedAttributes(textarea)),
        // A contenteditable is focusable already; axe only counts a tabindex as
        // focusable content for the scroller around it (scrollable-region-focusable).
        EditorView.contentAttributes.of({ tabindex: "0" }),
        EditorView.editorAttributes.of({ class: textarea.className }),
        siteTheme,
        EditorView.updateListener.of((update) => {
          const byReader = !update.transactions.some((tr) => tr.annotation(setByPage));
          if (update.docChanged && byReader) onEdit(update.state.doc.toString());
        }),
      ],
    }),
  });
}

/** Replaces the textarea with the view, keeping focus where the reader had it. */
function swapIn(textarea: HTMLTextAreaElement, view: EditorView): void {
  const hadFocus = textarea.ownerDocument.activeElement === textarea;
  textarea.replaceWith(view.dom);
  if (hadFocus) view.focus();
}

/**
 * Replaces the page's textarea with CodeMirror after the next frame and wraps
 * it as a PageEditor. The textarea leaves the page; its listeners stay with it.
 */
export async function createCodeMirrorEditor(textarea: HTMLTextAreaElement): Promise<PageEditor> {
  await nextFrame();
  const listeners = new Set<(text: string) => void>();
  const lock = new Compartment();
  const view = buildView(textarea, lock, (text) => {
    for (const listener of listeners) listener(text);
  });
  swapIn(textarea, view);

  return {
    getText: () => view.state.doc.toString(),
    setText(text) {
      const changes = { from: 0, to: view.state.doc.length, insert: text };
      view.dispatch({ changes, annotations: setByPage.of(true) });
    },
    loadText(text) {
      const changes = { from: 0, to: view.state.doc.length, insert: text };
      view.dispatch({
        changes,
        annotations: [setByPage.of(true), Transaction.addToHistory.of(false)],
      });
    },
    onChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    select(range) {
      const { from, to } = clampRange(range, view.state.doc.length);
      view.dispatch({
        selection: EditorSelection.single(from, to),
        effects: EditorView.scrollIntoView(from, { y: "center" }),
      });
      view.focus();
    },
    setDiagnostics(problems) {
      view.dispatch(setDiagnostics(view.state, toDiagnostics(problems, view.state.doc.length)));
    },
    focus: () => view.focus(),
    unlock() {
      view.dispatch({ effects: lock.reconfigure([]) });
    },
  };
}
