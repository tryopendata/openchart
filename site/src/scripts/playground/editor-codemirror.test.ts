/**
 * The CodeMirror editor and the page editor that swaps it in behind one
 * handle: what the swap carries over from the textarea, the EditorHandle
 * contract (text, edits, selection, diagnostics, lock), and the textarea
 * staying when the chunk fails. Edits are dispatched to the real view the
 * way CodeMirror's input handling does, with a user event and no page annotation.
 */
import { undo } from "@codemirror/commands";
import { diagnosticCount, forEachDiagnostic } from "@codemirror/lint";
import { EditorView } from "@codemirror/view";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createEditor, type PageEditor } from "./editor";
import { createCodeMirrorEditor, toDiagnostics } from "./editor-codemirror";
import type { Problem } from "./types";

const SPEC = '{"mark": "line", "encoding": {"y": {"field": "valeu"}}}';
const TYPO_OFFSET = SPEC.indexOf("valeu");

/** The page's textarea as index.astro ships it: locked, labelled, described and masked. */
function pageTextarea(text = SPEC): HTMLTextAreaElement {
  const pane = document.createElement("div");
  const textarea = document.createElement("textarea");
  textarea.id = "playground-editor";
  textarea.className = "playground-editor";
  textarea.setAttribute("aria-label", "Spec JSON");
  textarea.setAttribute("aria-describedby", "playground-editor-hint");
  textarea.setAttribute("aria-busy", "true");
  textarea.setAttribute("data-ph-mask", "");
  textarea.readOnly = true;
  textarea.value = text;
  pane.append(textarea);
  document.body.append(pane);
  return textarea;
}

/** The live editable element, whichever editor it belongs to. */
const editable = () => document.getElementById("playground-editor") as HTMLElement;

function liveView(): EditorView {
  const view = EditorView.findFromDOM(document.querySelector(".cm-editor") as HTMLElement);
  if (!view) throw new Error("No CodeMirror view on the page.");
  return view;
}

/** Replaces the whole text the way CodeMirror reports a reader's typing. */
function typeIntoView(text: string): void {
  const view = liveView();
  view.dispatch({
    changes: { from: 0, to: view.state.doc.length, insert: text },
    userEvent: "input.type",
  });
}

function diagnosticsShown(): Array<{ from: number; to: number; message: string }> {
  const shown: Array<{ from: number; to: number; message: string }> = [];
  forEachDiagnostic(liveView().state, ({ message }, from, to) => shown.push({ from, to, message }));
  return shown;
}

const typo: Problem = {
  severity: "error",
  code: "UNKNOWN_FIELD",
  message: 'Field "valeu" is not in the data.',
  suggestion: 'Did you mean "value"?',
  range: { offset: TYPO_OFFSET, length: 5 },
};

async function upgradedPageEditor(textarea = pageTextarea()): Promise<PageEditor> {
  const editor = createEditor(textarea);
  await vi.waitFor(() => expect(document.querySelector(".cm-editor")).not.toBeNull());
  return editor;
}

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe("createCodeMirrorEditor", () => {
  it("takes the textarea's place with its text, id, name, description, mask and lock", async () => {
    const textarea = pageTextarea();

    const editor = await createCodeMirrorEditor(textarea);

    expect(textarea.isConnected).toBe(false);
    expect(editor.getText()).toBe(SPEC);
    expect(editable()).toHaveClass("cm-content");
    expect(editable()).toHaveAttribute("aria-label", "Spec JSON");
    expect(editable()).toHaveAttribute("aria-describedby", "playground-editor-hint");
    expect(editable()).toHaveAttribute("data-ph-mask");
    expect(editable()).toHaveAttribute("aria-readonly", "true");
    expect(editable()).toHaveAttribute("aria-busy", "true");
    expect(document.querySelector(".cm-editor")).toHaveClass("playground-editor");
  });

  it("unlocks: no longer read-only or busy", async () => {
    const editor = await createCodeMirrorEditor(pageTextarea());

    editor.unlock();

    expect(editable()).not.toHaveAttribute("aria-readonly");
    expect(editable()).not.toHaveAttribute("aria-busy");
    expect(liveView().state.readOnly).toBe(false);
  });

  it("reports each reader edit once and never the text the page sets", async () => {
    const editor = await createCodeMirrorEditor(pageTextarea());
    const listener = vi.fn();
    const unsubscribe = editor.onChange(listener);

    editor.setText("{}");
    typeIntoView('{"a": 1}');
    unsubscribe();
    typeIntoView('{"a": 2}');

    expect(editor.getText()).toBe('{"a": 2}');
    expect(listener.mock.calls).toEqual([['{"a": 1}']]);
  });

  // One select per editor: happy-dom fires selectionchange synchronously inside
  // CodeMirror's update once the view has focus, which browsers never do.
  it.each([
    ["a problem's range", { offset: TYPO_OFFSET, length: 5 }, "valeu"],
    ["a range past the end, clamped", { offset: SPEC.length - 2, length: 50 }, "}}"],
  ])("selects %s and focuses the editor", async (_name, range, selected) => {
    const editor = await createCodeMirrorEditor(pageTextarea());

    editor.select(range);
    const { from, to } = liveView().state.selection.main;

    expect(SPEC.slice(from, to)).toBe(selected);
    expect(liveView().hasFocus).toBe(true);
  });

  it("shows problems with ranges as diagnostics and clears them when the text is fixed", async () => {
    const editor = await createCodeMirrorEditor(pageTextarea());

    editor.setDiagnostics([typo, { severity: "error", code: "MOUNT_FAILED", message: "No range" }]);
    const shown = diagnosticsShown();
    editor.setDiagnostics([]);

    expect(shown).toEqual([
      { from: TYPO_OFFSET, to: TYPO_OFFSET + 5, message: `${typo.message}\n${typo.suggestion}` },
    ]);
    expect(diagnosticCount(liveView().state)).toBe(0);
  });
});

describe("toDiagnostics", () => {
  it("keeps severity, drops problems without a range and clamps ranges past the text", () => {
    const warning: Problem = { ...typo, severity: "warning", suggestion: undefined };
    const past: Problem = { ...typo, range: { offset: 8, length: 20 } };
    const noRange: Problem = { severity: "error", code: "JSON_SYNTAX", message: "Broken" };

    expect(toDiagnostics([warning, past, noRange], 10)).toEqual([
      { from: 10, to: 10, severity: "warning", message: typo.message },
      { from: 8, to: 10, severity: "error", message: `${typo.message}\n${typo.suggestion}` },
    ]);
  });
});

describe("createEditor", () => {
  it("keeps listeners, text and the unlock working across the swap to CodeMirror", async () => {
    const textarea = pageTextarea();
    const editor = createEditor(textarea);
    const listener = vi.fn();
    editor.onChange(listener);
    editor.setText(SPEC);
    editor.setDiagnostics([typo]);

    await vi.waitFor(() => expect(textarea.isConnected).toBe(false));
    editor.unlock();
    typeIntoView('{"mark": "bar"}');

    expect(listener.mock.calls).toEqual([['{"mark": "bar"}']]);
    expect(editor.getText()).toBe('{"mark": "bar"}');
    expect(editable()).not.toHaveAttribute("aria-busy");
  });

  it("carries diagnostics and an unlock made before the swap", async () => {
    const textarea = pageTextarea();
    const editor = createEditor(textarea);
    editor.setDiagnostics([typo]);
    editor.unlock();

    await vi.waitFor(() => expect(textarea.isConnected).toBe(false));

    expect(diagnosticsShown()).toHaveLength(1);
    expect(editable()).not.toHaveAttribute("aria-readonly");
    expect(editable()).not.toHaveAttribute("aria-busy");
  });

  it("drives CodeMirror once it is live", async () => {
    const editor = await upgradedPageEditor();

    editor.setText("[1, 2]");
    editor.select({ offset: 1, length: 1 });

    expect(liveView().state.doc.toString()).toBe("[1, 2]");
    expect(liveView().state.selection.main).toMatchObject({ from: 1, to: 2 });
  });

  it("keeps the textarea working, logging once, when the chunk fails", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const textarea = pageTextarea();
    const failure = new TypeError("Failed to fetch dynamically imported module");
    const editor = createEditor(textarea, () => Promise.reject(failure));
    const listener = vi.fn();
    editor.onChange(listener);

    await vi.waitFor(() => expect(logged).toHaveBeenCalledTimes(1));
    editor.unlock();
    textarea.value = "{}";
    textarea.dispatchEvent(new Event("input"));

    expect(logged.mock.calls[0]?.[1]).toBe(failure);
    expect(textarea.isConnected).toBe(true);
    expect(textarea.readOnly).toBe(false);
    expect(textarea).not.toHaveAttribute("aria-busy");
    expect(listener.mock.calls).toEqual([["{}"]]);
  });
});

describe("text the page loads", () => {
  it("is not an undo step: Undo after a load leaves the loaded spec, not an empty editor", async () => {
    const editor = await createCodeMirrorEditor(pageTextarea(""));
    // Unlocked as the page does once wired; a read-only editor refuses Undo outright.
    editor.unlock();
    editor.loadText(SPEC);
    expect(undo(liveView())).toBe(false);
    expect(editor.getText()).toBe(SPEC);
  });

  it("is not an undo step when the swap resyncs text set on the textarea meanwhile", async () => {
    const textarea = pageTextarea("");
    let finish: (editor: PageEditor) => void = () => {};
    const editor = createEditor(textarea, () => new Promise((resolve) => (finish = resolve)));
    editor.loadText(SPEC);
    editor.unlock();
    const codeMirror = await createCodeMirrorEditor(pageTextarea(""));
    finish(codeMirror);
    await vi.waitFor(() => expect(codeMirror.getText()).toBe(SPEC));
    expect(undo(liveView())).toBe(false);
    expect(editor.getText()).toBe(SPEC);
  });

  it("keeps the reader's own edits undoable after a load", async () => {
    const editor = await createCodeMirrorEditor(pageTextarea(""));
    // Unlocked as the page does once wired; a read-only editor refuses Undo outright.
    editor.unlock();
    editor.loadText(SPEC);
    typeIntoView("{}");
    expect(undo(liveView())).toBe(true);
    expect(editor.getText()).toBe(SPEC);
  });
});

describe("the pane's settled mark", () => {
  it("names CodeMirror once the swap is done, and is absent before", async () => {
    const textarea = pageTextarea();
    const pane = textarea.parentElement as HTMLElement;
    let finish: (editor: PageEditor) => void = () => {};
    createEditor(textarea, () => new Promise((resolve) => (finish = resolve)));
    expect(pane.hasAttribute("data-editor")).toBe(false);
    finish(await createCodeMirrorEditor(pageTextarea()));
    await vi.waitFor(() => expect(pane.getAttribute("data-editor")).toBe("codemirror"));
  });

  it("names the textarea when the chunk fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const textarea = pageTextarea();
    createEditor(textarea, () => Promise.reject(new Error("chunk blocked")));
    await vi.waitFor(() =>
      expect(textarea.parentElement?.getAttribute("data-editor")).toBe("textarea"),
    );
  });
});
