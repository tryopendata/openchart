/**
 * Wires the playground page together: loads the first text, then on each edit
 * checks it (250 ms after typing stops), saves the draft, renders or marks the
 * stage stale, lists the problems, and 500 ms after typing stops rewrites the
 * address to a `#spec=` link. The address is untouched until the first edit or
 * template pick; query params other than `src` are kept, and `theme=site` follows
 * the theme button. The toolbar, restore notice, template pickers and the site
 * theme feed the same steps. Usage goes to analytics as the load's source, the
 * spec kind of its first render and each problem code once, never spec text.
 * The engine, the library mount and the link codec arrive through `import()`,
 * so the script the page loads up front stays small. Loaded only by
 * src/pages/playground/index.astro.
 */
import type { VizSpec } from "@opendata-ai/openchart-core";
import { track } from "../../lib/analytics";
import { Events } from "../../lib/events";
import { createDraftStore, type DraftStore } from "./draft-store";
import { createTextareaEditor } from "./editor";
import type { HostOptions } from "./load-source";
import { renderProblems } from "./problems-list";
import { MAX_FRAGMENT_CHARS, type ShareState, shareState } from "./share-url";
import type { Stage, StageOutcome, StageRender } from "./stage";
import { createToolbar, downloadText, type StageWidth, type Toolbar } from "./toolbar";
import type { CheckResult, EditorHandle, LoadedSource, Problem, Template } from "./types";

const CHECK_DELAY_MS = 250;
const SHARE_DELAY_MS = 500;
const PAGE_PATH = "/playground/";
const BYTE_ORDER_MARK = "﻿";

/** The page's contract elements. */
type PageParts = {
  editor: HTMLTextAreaElement;
  stage: HTMLElement;
  problems: HTMLElement;
  toolbar: HTMLElement;
  notice: HTMLElement;
  source: HTMLElement;
  shareStatus: HTMLElement;
};

/** What changes while the page is open. */
type PlaygroundState = {
  /** A link or `?src=` failure from load, shown until the reader edits. */
  loadProblem?: Problem;
  /** The reader's pick from the Dark button; until then the stage follows the site theme. */
  darkChoice?: boolean;
  /** Whose theme the stage draws with; starts from the link's `theme` param. */
  theme: "spec" | "site";
  width: StageWidth;
  /**
   * Whether checks save the text as the draft. False while a shared text could
   * not be adopted (the old draft couldn't be moved aside), until the reader edits.
   */
  persist: boolean;
  /** Counts share runs, so an encode that finishes after a newer edit is dropped. */
  shareRun: number;
  /** Set once the load's first successful render has been reported. */
  renderReported: boolean;
  /** Problem codes already reported this load. */
  reportedCodes: Set<string>;
};

/** Everything the steps below read: the page, its modules and its state. */
type Playground = {
  doc: Document;
  parts: PageParts;
  templates: readonly Template[];
  editor: EditorHandle;
  stage: Stage;
  drafts: DraftStore;
  host: HostOptions;
  checkSpec: (text: string) => CheckResult;
  encodeSpecPayload: (text: string) => Promise<string>;
  mountIssueHref: (message: string, origin: string, payload?: string) => string;
  state: PlaygroundState;
  /** Set by wire(); the controls exist once the page is wired. */
  toolbar?: Toolbar;
};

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

function required<T extends Element>(doc: Document, selector: string): T {
  const element = doc.querySelector<T>(selector);
  if (!element) throw new Error(`The playground page has no ${selector} element.`);
  return element;
}

function findParts(doc: Document): PageParts {
  return {
    editor: required(doc, "textarea#playground-editor"),
    stage: required(doc, "[data-playground-stage]"),
    problems: required(doc, "[data-playground-problems]"),
    toolbar: required(doc, ".playground-toolbar"),
    notice: required(doc, "[data-playground-notice]"),
    source: required(doc, "[data-playground-source]"),
    shareStatus: required(doc, "[data-playground-share-status]"),
  };
}

function readTemplates(doc: Document): Template[] {
  return JSON.parse(required(doc, "#playground-templates").textContent ?? "[]");
}

/** Names the `?src=` host; the tooltip stops at the path, since the query may carry a token. */
function showSource(note: HTMLElement, source: LoadedSource): void {
  if (source.kind !== "src") return;
  const url = new URL(source.url);
  note.textContent = `Loaded from ${url.host}`;
  note.title = `${url.origin}${url.pathname}`;
  note.hidden = false;
}

const isDark = (page: Playground) =>
  page.state.darkChoice ?? page.doc.documentElement.classList.contains("dark");

const renderOptions = (page: Playground): StageRender => ({
  ...page.host,
  dark: isDark(page),
  theme: page.state.theme,
  width: page.state.width,
});

/** The library's spec kinds by `type`; anything else is a layer or a chart. */
const KIND_BY_TYPE: Record<string, string> = {
  race: "race",
  table: "table",
  graph: "graph",
  sankey: "sankey",
  tilemap: "tilemap",
  map: "geo",
  barlist: "barlist",
};

/** The spec's kind for analytics, read the way demo-mount dispatches it. */
function specKind(spec: VizSpec): string {
  const { type, layer } = spec as { type?: unknown; layer?: unknown };
  if (typeof type === "string" && Object.hasOwn(KIND_BY_TYPE, type))
    return KIND_BY_TYPE[type] as string;
  return Array.isArray(layer) ? "layer" : "chart";
}

/** Sends the kind of the load's first successful render; later renders send nothing. */
function reportRender(page: Playground, spec: VizSpec): void {
  if (page.state.renderReported) return;
  page.state.renderReported = true;
  track(Events.playgroundRendered, { kind: specKind(spec) });
}

/** Sends each problem code the first time this load shows it. Only the code leaves the page. */
function reportProblems(page: Playground, problems: readonly Problem[]): void {
  for (const { code } of problems) {
    if (page.state.reportedCodes.has(code)) continue;
    page.state.reportedCodes.add(code);
    track(Events.playgroundProblem, { code });
  }
}

function showProblems(
  page: Playground,
  problems: readonly Problem[],
  warnings: readonly Problem[],
) {
  const { loadProblem } = page.state;
  const all = loadProblem ? [loadProblem, ...problems] : [...problems];
  renderProblems(page.parts.problems, all, warnings, (range) => page.editor.select(range));
  page.editor.setDiagnostics(all);
  reportProblems(page, all);
}

/** Checks the text, saves it, and renders it or keeps the last render marked stale. */
function checkText(page: Playground, pick: (template: Template) => void): void {
  const { editor, stage, state } = page;
  const text = editor.getText();
  // Checked before it is saved, so a text that crashes the check never becomes the draft.
  const checked = text.trim() === "" ? undefined : page.checkSpec(text);
  if (state.persist) page.drafts.write(text);
  if (!checked) {
    stage.showTemplates(page.templates, pick);
    showProblems(page, [], []);
    return;
  }
  if (!checked.spec) {
    stage.markStale(stage.hasRender());
    showProblems(page, checked.problems, checked.warnings);
    return;
  }
  const outcome = stage.render(checked.spec, renderOptions(page));
  if (!outcome.problem) reportRender(page, checked.spec);
  stage.markStale(outcome.problem !== undefined && stage.hasRender());
  showRenderOutcome(page, outcome, [...checked.warnings, ...outcome.warnings]);
}

/**
 * Runs the check, turning an unexpected throw into a listed problem: an
 * exception here must never leave the page without a working check step.
 */
function checkTextSafely(page: Playground, pick: (template: Template) => void): void {
  try {
    checkText(page, pick);
  } catch (error) {
    console.error("Checking the playground spec failed", error);
    const reason = error instanceof Error ? error.message : String(error);
    const problem: Problem = {
      severity: "error",
      code: "CHECK_FAILED",
      message: `Checking this spec failed: ${reason}`,
    };
    showProblems(page, [problem], []);
  }
}

/** Lists a render's problem and warnings; a mount failure's issue link then gains the spec. */
function showRenderOutcome(page: Playground, outcome: StageOutcome, warnings: readonly Problem[]) {
  const { problem } = outcome;
  showProblems(page, problem ? [problem] : [], warnings);
  if (problem?.code === "MOUNT_FAILED") void linkSpecToReport(page, problem, warnings);
}

/**
 * Rebuilds a mount failure's "Report this" link with the encoded spec, so the
 * issue opens on it (reportIssueUrl leaves it out when it's too long). Dropped
 * when the text changed while encoding.
 */
async function linkSpecToReport(
  page: Playground,
  problem: Problem,
  warnings: readonly Problem[],
): Promise<void> {
  const text = page.editor.getText();
  try {
    const payload = await page.encodeSpecPayload(text);
    if (page.editor.getText() !== text) return;
    const href = page.mountIssueHref(problem.message, window.location.origin, payload);
    showProblems(page, [{ ...problem, link: { label: "Report this", href } }], warnings);
  } catch (error) {
    // The link without the spec stays; the reader can attach the JSON by hand.
    console.error("Adding the spec to the playground issue link failed", error);
  }
}

/** The address with `theme=site` when the stage uses the site's theme, and no `theme` otherwise. */
function withTheme(url: URL, theme: "spec" | "site"): URL {
  if (theme === "site") url.searchParams.set("theme", "site");
  else url.searchParams.delete("theme");
  return url;
}

/** This page's address for a share state: with the link, or bare when there is none. `?src=` is dropped. */
function shareAddress(state: ShareState | undefined, theme: "spec" | "site"): string {
  const url = withTheme(new URL(window.location.href), theme);
  url.pathname = PAGE_PATH;
  url.searchParams.delete("src");
  url.hash = state?.kind === "link" ? state.hash : "";
  return url.href;
}

function shareNote(state: ShareState | undefined): string {
  if (state?.kind !== "too-large") return "";
  return `Too large to share as a link: the encoded spec is ${state.length.toLocaleString()} characters and a link holds ${MAX_FRAGMENT_CHARS.toLocaleString()}. Download the JSON to share it.`;
}

/** Rewrites the address to the text's link and says when the text is too large for one. */
async function shareText(page: Playground): Promise<void> {
  const run = ++page.state.shareRun;
  const text = page.editor.getText();
  try {
    const payload = text.trim() === "" ? undefined : await page.encodeSpecPayload(text);
    if (run !== page.state.shareRun) return;
    const state = payload === undefined ? undefined : shareState(payload);
    window.history.replaceState(window.history.state, "", shareAddress(state, page.state.theme));
    page.parts.shareStatus.textContent = shareNote(state);
  } catch (error) {
    console.error("Building the playground share link failed", error);
    page.parts.shareStatus.textContent = "Could not build a share link. Download the JSON instead.";
  }
}

/** Lists the problem when a redraw with new options failed; the last good render stays up. */
function showRedraw(page: Playground, outcome: StageOutcome | undefined): void {
  if (outcome?.problem) showRenderOutcome(page, outcome, outcome.warnings);
}

/** Shows the page's dark mode on the Dark button and redraws the stage in it. */
function followDarkMode(page: Playground): void {
  const dark = isDark(page);
  page.toolbar?.showDark(dark);
  showRedraw(page, page.stage.rerender({ dark }));
}

/**
 * Switches between the spec's own theme and the site's, redraws, and puts the
 * choice in the address at once (only the `theme` param, so an untouched
 * `?src=` link still reloads its source).
 */
function toggleTheme(page: Playground): void {
  const theme = page.state.theme === "site" ? "spec" : "site";
  page.state.theme = theme;
  page.toolbar?.showTheme(theme);
  const address = withTheme(new URL(window.location.href), theme);
  window.history.replaceState(window.history.state, "", address.href);
  showRedraw(page, page.stage.rerender({ theme }));
}

function setStageWidth(page: Playground, width: StageWidth): void {
  page.state.width = width;
  showRedraw(page, page.stage.rerender({ width }));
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

async function copyLink(page: Playground): Promise<void> {
  await shareText(page);
  if (!window.location.hash.startsWith("#spec=")) return;
  try {
    await navigator.clipboard.writeText(window.location.href);
    page.parts.shareStatus.textContent = "Link copied.";
    track(Events.playgroundLinkCopied);
  } catch (error) {
    console.warn("Copying the playground link failed", error);
    page.parts.shareStatus.textContent = "Copy failed. Copy the address bar instead.";
  }
}

function wireToolbar(page: Playground, steps: Steps): Toolbar {
  const toolbar = createToolbar(
    page.parts.toolbar,
    {
      format: () => formatText(page, steps),
      copyLink: () => void copyLink(page),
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

/** Lets the reader type: the page ships the editor read-only until the first text is in. */
function unlockEditor(editor: HTMLTextAreaElement): void {
  editor.readOnly = false;
  editor.removeAttribute("aria-busy");
}

/** Connects edits, the theme and every control to the check and share steps, then runs the first check. */
function wire(page: Playground): void {
  const steps: Steps = {
    checker: debounced(() => checkTextSafely(page, steps.pick), CHECK_DELAY_MS),
    sharer: debounced(() => void shareText(page), SHARE_DELAY_MS),
    pick(template) {
      page.toolbar?.closeMenu();
      replaceText(page, steps, template.text);
      page.editor.focus();
    },
  };
  page.editor.onChange(() => acceptText(page, steps, "debounced"));
  page.toolbar = wireToolbar(page, steps);
  wireNotice(page, steps);
  new MutationObserver(() => {
    if (page.state.darkChoice === undefined) followDarkMode(page);
  }).observe(page.doc.documentElement, { attributes: true, attributeFilter: ["class"] });
  followDarkMode(page);
  // Before the first check, so nothing that check does can leave the editor locked.
  unlockEditor(page.parts.editor);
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
  track(Events.playgroundOpened, { source: loaded.source.kind });
  const editor = createTextareaEditor(parts.editor);
  editor.setText(loaded.source.text);
  showSource(parts.source, loaded.source);
  const persist = adoptSource(parts, drafts, loaded.source);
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
    state: {
      loadProblem: loaded.problem,
      theme: loaded.host.theme,
      width: undefined,
      persist,
      shareRun: 0,
      renderReported: false,
      reportedCodes: new Set(),
    },
  });
}

startPlayground(document).catch((error: unknown) => {
  console.error("The playground failed to start", error);
  const problems = document.querySelector("[data-playground-problems]");
  if (problems)
    problems.textContent = "The playground failed to load. Reload the page to try again.";
});
