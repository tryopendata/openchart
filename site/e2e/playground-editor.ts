/**
 * How the playground e2e specs reach the editor. The page's editor is a textarea
 * until the CodeMirror upgrade replaces it (or for good, when the chunk fails),
 * so every spec reads and writes the text through these helpers instead of
 * textarea-only calls (`fill`, `inputValue`, `toHaveValue`); only this file
 * knows which editor is live. Both keep `#playground-editor` on the editable
 * element: the textarea itself, or CodeMirror's `.cm-content`.
 */
import { expect, type Locator, type Page } from "@playwright/test";

/** The editable element: focus, name, read-only and editable checks target it. */
export function editorInput(page: Page): Locator {
  return page.locator("#playground-editor");
}

/** Replaces the editor's whole text as a reader's edit would. Both editors take Playwright's fill. */
export async function fillEditor(page: Page, text: string): Promise<void> {
  await editorInput(page).fill(text);
}

/**
 * The live editor's text and selection, read in the page. CodeMirror renders
 * only the lines in view, so its text comes from the view's state, reached
 * through the tile CodeMirror 6.4x keeps on its DOM (`EditorView.findFromDOM`
 * reads the same property). A CodeMirror update that renames it fails here loudly.
 */
async function readEditor(page: Page): Promise<{ text: string; selected: string }> {
  return editorInput(page).evaluate((element) => {
    if (element instanceof HTMLTextAreaElement) {
      const { value, selectionStart, selectionEnd } = element;
      return { text: value, selected: value.slice(selectionStart, selectionEnd) };
    }
    type View = {
      state: {
        doc: { toString(): string };
        selection: { main: { from: number; to: number } };
        sliceDoc(from: number, to: number): string;
      };
    };
    const view = (element as unknown as { cmTile?: { root?: { view?: View } } }).cmTile?.root?.view;
    if (!view) {
      throw new Error("#playground-editor is neither a textarea nor CodeMirror's content element.");
    }
    const { from, to } = view.state.selection.main;
    return { text: view.state.doc.toString(), selected: view.state.sliceDoc(from, to) };
  });
}

/** The editor's current text. */
export async function editorText(page: Page): Promise<string> {
  return (await readEditor(page)).text;
}

/** Waits until the editor's text matches. */
export async function expectEditorText(page: Page, expected: string | RegExp): Promise<void> {
  await expect
    .poll(() => editorText(page))
    .toMatch(typeof expected === "string" ? new RegExp(`^${escapeRegExp(expected)}$`) : expected);
}

/** Waits until the editor's text no longer matches. */
export async function expectEditorTextNot(page: Page, unexpected: string | RegExp): Promise<void> {
  await expect
    .poll(() => editorText(page))
    .not.toMatch(
      typeof unexpected === "string" ? new RegExp(`^${escapeRegExp(unexpected)}$`) : unexpected,
    );
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** The text the editor has selected. */
export async function editorSelection(page: Page): Promise<string> {
  return (await readEditor(page)).selected;
}
