/**
 * Wires the playground page together: loads the first text, then on each edit
 * runs the check step (check-step.ts, 250 ms after typing stops) and 500 ms
 * after typing stops rewrites the
 * address to a share link (share-address.ts). The address is untouched until
 * the first edit or template pick. The toolbar, restore notice, template
 * pickers and the site theme feed the same steps; usage-report.ts sends the
 * analytics events. The engine, the library mount and the link codec arrive through `import()`,
 * so the script the page loads up front stays small. Loaded only by
 * src/pages/playground/index.astro.
 */
import { track } from "../../lib/analytics";
import { checkTextSafely } from "./check-step";
import { createDraftStore, type DraftStore } from "./draft-store";
import { bindEditorShortcuts, createEditor } from "./editor";
import {
  findParts,
  isDark,
  type PageParts,
  type Playground,
  type PlaygroundState,
  readTemplates,
  showSource,
} from "./page";
import { createShareAddress } from "./share-address";
import { followDarkMode, setStageWidth, toggleTheme } from "./stage-controls";
import { createToolbar, downloadText, type Toolbar } from "./toolbar";
import type { LoadedSource, Template } from "./types";
import { createUsageReport } from "./usage-report";

const CHECK_DELAY_MS = 250;
const SHARE_DELAY_MS = 500;
const BYTE_ORDER_MARK = "﻿";

type Debounced = { schedule(): void; flush(): void };

/** The scheduled steps, plus picking a template, which every entry point shares. */
type Steps = { checker: Debounced; sharer: Debounced; pick(template: Template): void };

/** A step that runs `delayMs` after the last `schedule()`, or at once on `flush()`. */
function debounced(run: () => void, delayMs: number): Debounced {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return {
    schedule() {
      clearTimeout(timer);
      timer = setTimeout(run, delayMs);
    },
    flush() {
      clearTimeout(timer);
      run();
    },
  };
}

/**
 * Takes a change to the editor text as the reader's: the load problem goes,
 * the text becomes the draft, and the check runs (at once, or after typing
 * stops) with the share link after it. Every way the text changes comes here.
 */
function acceptText(page: Playground, steps: Steps, timing: "now" | "debounced"): void {
  page.state.loadProblem = undefined;
  page.state.persist = true;
  if (timing === "now") steps.checker.flush();
  else steps.checker.schedule();
  steps.sharer.schedule();
}

/** Puts `text` in the editor for the reader and runs the check at once. */
function replaceText(page: Playground, steps: Steps, text: string): void {
  page.editor.setText(text);
  acceptText(page, steps, "now");
}

function formatText(page: Playground, steps: Steps): void {
  const text = page.editor.getText();
  let parsed: unknown;
  try {
    // JSON.parse rejects a leading byte order mark, which checkSpec allows.
    parsed = JSON.parse(text.startsWith(BYTE_ORDER_MARK) ? text.slice(1) : text);
  } catch {
    // Invalid JSON can't be re-indented; the problems list already shows the syntax error.
    return;
  }
  replaceText(page, steps, JSON.stringify(parsed, null, 2));
}

function wireToolbar(page: Playground, steps: Steps): Toolbar {
  const toolbar = createToolbar(
    page.parts.toolbar,
    {
      format: () => formatText(page, steps),
      copyLink: () => void page.address.copyLink(page.editor.getText()),
      download: () => downloadText(page.doc, page.editor.getText(), "spec.json"),
      replay: () => page.stage.replay(),
      toggleDark: () => {
        page.state.darkChoice = !isDark(page);
        followDarkMode(page);
      },
      toggleTheme: () => toggleTheme(page),
      setWidth: (width) => setStageWidth(page, width),
      pickTemplate: steps.pick,
    },
    page.templates,
  );
  toolbar.showTheme(page.state.theme);
  return toolbar;
}

function wireNotice(page: Playground, steps: Steps): void {
  const { notice } = page.parts;
  notice.addEventListener("click", (event) => {
    const choice = (event.target as Element).closest<HTMLElement>("[data-notice-action]");
    if (!choice) return;
    const previous = page.drafts.readPrevious();
    if (choice.dataset.noticeAction === "restore" && previous !== undefined) {
      replaceText(page, steps, previous);
    }
    page.drafts.clearPrevious();
    notice.hidden = true;
  });
}

/** Connects edits, the theme and every control to the check and share steps, then runs the first check. */
function wire(page: Playground): void {
  const steps: Steps = {
    checker: debounced(() => checkTextSafely(page, steps.pick), CHECK_DELAY_MS),
    sharer: debounced(() => void page.address.share(page.editor.getText()), SHARE_DELAY_MS),
    pick(template) {
      page.toolbar?.closeMenu();
      replaceText(page, steps, template.text);
      page.editor.focus();
    },
  };
  page.editor.onChange(() => acceptText(page, steps, "debounced"));
  page.toolbar = wireToolbar(page, steps);
  bindEditorShortcuts(page.parts.editorPane, {
    format: () => formatText(page, steps),
    check: () => steps.checker.flush(),
  });
  wireNotice(page, steps);
  new MutationObserver(() => {
    if (page.state.darkChoice === undefined) followDarkMode(page);
  }).observe(page.doc.documentElement, { attributes: true, attributeFilter: ["class"] });
  followDarkMode(page);
  // The page ships the editor read-only until the first text is in. Unlocked
  // before the first check, so nothing that check does can leave it locked.
  page.editor.unlock();
  // The address is left alone until the reader edits or picks a template, so an
  // untouched `?src=` link keeps its query and a reload fetches it again.
  steps.checker.flush();
}

/**
 * Offers a shared text as the draft and says whether checks may save over the
 * draft: not when the old draft could not be moved aside, which adoptShared
 * also reports as false, so the stored draft tells the two apart.
 */
function adoptSource(parts: PageParts, drafts: DraftStore, source: LoadedSource): boolean {
  if (source.kind === "draft" || source.kind === "sample") return true;
  let displaced: boolean;
  try {
    displaced = drafts.adoptShared(source.text);
  } catch (error) {
    // Storage that fails in a way the store doesn't expect: the shared spec still
    // opens, and checks leave the stored draft alone.
    console.error("Saving the shared spec as the playground draft failed", error);
    return false;
  }
  if (displaced) parts.notice.hidden = false;
  return displaced || drafts.read() === source.text;
}

/** Loads the modules and the first text, then wires the page. */
async function startPlayground(doc: Document): Promise<void> {
  const parts = findParts(doc);
  // Created first, so the CodeMirror chunk loads alongside the modules below.
  const editor = createEditor(parts.editor);
  const templates = readTemplates(doc);
  const drafts = createDraftStore(
    () => window.localStorage,
    (error) => console.error("Saving the playground draft failed", error),
  );
  const [
    { loadInitialSource },
    { checkSpec },
    { createStage, mountIssueHref },
    { encodeSpecPayload },
  ] = await Promise.all([
    import("./load-source"),
    import("./check-spec"),
    import("./stage"),
    import("./link-codec"),
  ]);
  const loaded = await loadInitialSource({
    url: new URL(window.location.href),
    fetch: (input, init) => window.fetch(input, init),
    draft: drafts.read(),
    sample: templates[0]?.text ?? "",
  });
  const usage = createUsageReport(track);
  usage.opened(loaded.source.kind);
  editor.loadText(loaded.source.text);
  showSource(parts.source, loaded.source);
  const state: PlaygroundState = {
    loadProblem: loaded.problem,
    theme: loaded.host.theme,
    width: undefined,
    persist: adoptSource(parts, drafts, loaded.source),
  };
  wire({
    doc,
    parts,
    templates,
    editor,
    stage: createStage(parts.stage),
    drafts,
    host: loaded.host,
    checkSpec,
    encodeSpecPayload,
    mountIssueHref,
    usage,
    address: createShareAddress({
      currentAddress: () => window.location.href,
      currentTheme: () => state.theme,
      replaceAddress: (href) => window.history.replaceState(window.history.state, "", href),
      encodeSpecPayload,
      showNote: (note) => {
        parts.shareStatus.textContent = note;
      },
      writeClipboard: (text) => navigator.clipboard.writeText(text),
      onCopied: () => usage.linkCopied(),
    }),
    state,
  });
}

startPlayground(document).catch((error: unknown) => {
  console.error("The playground failed to start", error);
  const problems = document.querySelector("[data-playground-problems]");
  if (problems)
    problems.textContent = "The playground failed to load. Reload the page to try again.";
});
