/**
 * How the playground e2e specs reach the editor. The page's editor is a textarea
 * until the CodeMirror upgrade replaces it, so every spec reads and writes the
 * text through these helpers instead of textarea-only calls (`fill`,
 * `inputValue`, `toHaveValue`); only this file knows which editor is live.
 */
import { expect, type Locator, type Page } from "@playwright/test";

/** The editable element: focus, name, read-only and editable checks target it. */
export function editorInput(page: Page): Locator {
  return page.locator("#playground-editor");
}

/** Replaces the editor's whole text as a reader's edit would. */
export async function fillEditor(page: Page, text: string): Promise<void> {
  await editorInput(page).fill(text);
}

/** The editor's current text. */
export async function editorText(page: Page): Promise<string> {
  return editorInput(page).inputValue();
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
  return editorInput(page).evaluate((element: HTMLTextAreaElement) =>
    element.value.slice(element.selectionStart, element.selectionEnd),
  );
}
