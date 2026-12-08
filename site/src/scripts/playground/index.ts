/**
 * Wires the playground page together: loads the first text, then on each edit
 * checks it (250 ms after typing stops), saves the draft, renders or marks the
 * stage stale, lists the problems, and 500 ms after typing stops rewrites the
 * address to a `#spec=` link. The address is untouched until the first edit or
 * template pick, and query params other than `src` are kept. The toolbar, restore notice, template pickers and
 * the site theme feed the same steps. The engine, the library mount and the
 * link codec arrive through `import()`, so the script the page loads up front
 * stays small. Loaded only by src/pages/playground/index.astro.
 */
import type { VizSpec } from "@opendata-ai/openchart-core";
import { createDraftStore, type DraftStore } from "./draft-store";
import { createTextareaEditor } from "./editor";
import type { HostOptions } from "./load-source";
import { renderProblems } from "./problems-list";
import { MAX_FRAGMENT_CHARS, type ShareState, shareState } from "./share-url";
import type { Stage, StageRender } from "./stage";
import type { CheckResult, EditorHandle, LoadedSource, Problem, Template } from "./types";

const CHECK_DELAY_MS = 250;
const SHARE_DELAY_MS = 500;
const PAGE_PATH = "/playground/";

/** The page's contract elements. */
type PageParts = {
  editor: HTMLTextAreaElement;
  stage: HTMLElement;
  problems: HTMLElement;
  toolbar: HTMLElement;
  menu: HTMLElement;
  notice: HTMLElement;
  source: HTMLElement;
  shareStatus: HTMLElement;
};

/** What changes while the page is open. */
type PlaygroundState = {
  /** A link or `?src=` failure from load, shown until the reader edits. */
  loadProblem?: Problem;
  lastGood?: VizSpec;
  /** The reader's pick from the Dark button; until then the stage follows the site theme. */
  darkChoice?: boolean;
  /** Counts share runs, so an encode that finishes after a newer edit is dropped. */
  shareRun: number;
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
    menu: required(doc, "[data-playground-template-menu]"),
    notice: required(doc, "[data-playground-notice]"),
    source: required(doc, "[data-playground-source]"),
    shareStatus: required(doc, "[data-playground-share-status]"),
  };
}

function readTemplates(doc: Document): Template[] {
  return JSON.parse(required(doc, "#playground-templates").textContent ?? "[]");
}

function showSource(note: HTMLElement, source: LoadedSource): void {
  if (source.kind !== "src") return;
  note.textContent = `Loaded from ${new URL(source.url).host}`;
  note.title = source.url;
  note.hidden = false;
}

const isDark = (page: Playground) =>
  page.state.darkChoice ?? page.doc.documentElement.classList.contains("dark");

const renderOptions = (page: Playground): StageRender => ({ dark: isDark(page), ...page.host });

function showProblems(
  page: Playground,
  problems: readonly Problem[],
  warnings: readonly Problem[],
) {
  const { loadProblem } = page.state;
  const all = loadProblem ? [loadProblem, ...problems] : [...problems];
  renderProblems(page.parts.problems, all, warnings, (range) => page.editor.select(range));
  page.editor.setDiagnostics(all);
}

/** Checks the text, saves it, and renders it or keeps the last render marked stale. */
function checkText(page: Playground, pick: (template: Template) => void): void {
  const { editor, stage, state } = page;
  const text = editor.getText();
  page.drafts.write(text);
  if (text.trim() === "") {
    state.lastGood = undefined;
    stage.showTemplates(page.templates, pick);
    showProblems(page, [], []);
    return;
  }
  const checked = page.checkSpec(text);
  if (!checked.spec) {
    stage.markStale(state.lastGood !== undefined);
    showProblems(page, checked.problems, checked.warnings);
    return;
  }
  const outcome = stage.render(checked.spec, renderOptions(page));
  if (!outcome.problem) state.lastGood = checked.spec;
  stage.markStale(outcome.problem !== undefined && state.lastGood !== undefined);
  showRenderOutcome(page, outcome, [...checked.warnings, ...outcome.warnings]);
}

/** Lists a render's problem and warnings; a mount failure's issue link then gains the spec. */
function showRenderOutcome(
  page: Playground,
  outcome: ReturnType<Stage["render"]>,
  warnings: readonly Problem[],
): void {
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

/** This page's address for a share state: with the link, or bare when there is none. `?src=` is dropped. */
function shareAddress(state: ShareState | undefined): string {
  const url = new URL(window.location.href);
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
    window.history.replaceState(window.history.state, "", shareAddress(state));
    page.parts.shareStatus.textContent = shareNote(state);
  } catch (error) {
    console.error("Building the playground share link failed", error);
    page.parts.shareStatus.textContent = "Could not build a share link. Download the JSON instead.";
  }
}

/** Draws the last good spec again when the stage's mode no longer matches the page. */
function followDarkMode(page: Playground): void {
  const { parts, state } = page;
  const dark = isDark(page);
  parts.toolbar.querySelector("[data-action='dark']")?.setAttribute("aria-pressed", String(dark));
  if (!state.lastGood || parts.stage.dataset.dark === String(dark)) return;
  const outcome = page.stage.render(state.lastGood, renderOptions(page));
  if (outcome.problem) showRenderOutcome(page, outcome, outcome.warnings);
}

/** The Templates menu. Its buttons exist only while it is open, so they never double the stage's. */
function templateMenu(page: Playground) {
  const { parts, doc } = page;
  const toggle = parts.toolbar.querySelector("[data-action='templates']");
  const close = () => {
    parts.menu.hidden = true;
    parts.menu.replaceChildren();
    toggle?.setAttribute("aria-expanded", "false");
  };
  const open = () => {
    const buttons = page.templates.map(({ id, title }) => {
      const button = doc.createElement("button");
      button.type = "button";
      button.dataset.template = id;
      button.textContent = title;
      return button;
    });
    parts.menu.replaceChildren(...buttons);
    parts.menu.hidden = false;
    toggle?.setAttribute("aria-expanded", "true");
  };
  return { close, toggle: () => (parts.menu.hidden ? open() : close()) };
}

function formatText(page: Playground, steps: Steps): void {
  let parsed: unknown;
  try {
    parsed = JSON.parse(page.editor.getText());
  } catch {
    // Invalid JSON can't be re-indented; the problems list already shows the syntax error.
    return;
  }
  page.editor.setText(JSON.stringify(parsed, null, 2));
  steps.checker.flush();
  steps.sharer.schedule();
}

async function copyLink(page: Playground): Promise<void> {
  await shareText(page);
  if (!window.location.hash.startsWith("#spec=")) return;
  try {
    await navigator.clipboard.writeText(window.location.href);
    page.parts.shareStatus.textContent = "Link copied.";
  } catch (error) {
    console.warn("Copying the playground link failed", error);
    page.parts.shareStatus.textContent = "Copy failed. Copy the address bar instead.";
  }
}

function downloadText(doc: Document, text: string, fileName: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  const link = doc.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

function wireToolbar(page: Playground, steps: Steps, menu: ReturnType<typeof templateMenu>) {
  const actions: Record<string, () => void> = {
    format: () => formatText(page, steps),
    "copy-link": () => void copyLink(page),
    download: () => downloadText(page.doc, page.editor.getText(), "spec.json"),
    replay: () => page.stage.replay(),
    dark: () => {
      page.state.darkChoice = !isDark(page);
      followDarkMode(page);
    },
    templates: menu.toggle,
  };
  const { toolbar } = page.parts;
  toolbar.addEventListener("click", (event) => {
    const target = event.target as Element;
    const picked = target.closest<HTMLElement>("[data-template]")?.dataset.template;
    const template = page.templates.find(({ id }) => id === picked);
    if (template) return steps.pick(template);
    const action = target.closest<HTMLElement>("[data-action]")?.dataset.action;
    if (action) actions[action]?.();
  });
  toolbar.addEventListener("keydown", (event) => {
    if (event.key === "Escape") menu.close();
  });
}

function wireNotice(page: Playground, steps: Steps): void {
  const { notice } = page.parts;
  notice.addEventListener("click", (event) => {
    const choice = (event.target as Element).closest<HTMLElement>("[data-notice-action]");
    if (!choice) return;
    const previous = page.drafts.readPrevious();
    if (choice.dataset.noticeAction === "restore" && previous !== undefined) {
      page.editor.setText(previous);
      page.state.loadProblem = undefined;
      steps.checker.flush();
      steps.sharer.schedule();
    }
    page.drafts.clearPrevious();
    notice.hidden = true;
  });
}

/** Connects edits, the theme and every control to the check and share steps, then runs the first check. */
function wire(page: Playground): void {
  const menu = templateMenu(page);
  const steps: Steps = {
    checker: debounced(() => checkText(page, steps.pick), CHECK_DELAY_MS),
    sharer: debounced(() => void shareText(page), SHARE_DELAY_MS),
    pick(template) {
      page.editor.setText(template.text);
      page.state.loadProblem = undefined;
      menu.close();
      steps.checker.flush();
      steps.sharer.schedule();
      page.editor.focus();
    },
  };
  page.editor.onChange(() => {
    page.state.loadProblem = undefined;
    steps.checker.schedule();
    steps.sharer.schedule();
  });
  wireToolbar(page, steps, menu);
  wireNotice(page, steps);
  new MutationObserver(() => {
    if (page.state.darkChoice === undefined) followDarkMode(page);
  }).observe(page.doc.documentElement, { attributes: true, attributeFilter: ["class"] });
  followDarkMode(page);
  // The address is left alone until the reader edits or picks a template, so an
  // untouched `?src=` link keeps its query and a reload fetches it again.
  steps.checker.flush();
  // The page ships the editor read-only: text typed before the first source loaded
  // would be replaced by it, and before this point no edit reaches the checker.
  page.parts.editor.readOnly = false;
  page.parts.editor.removeAttribute("aria-busy");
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
  const editor = createTextareaEditor(parts.editor);
  editor.setText(loaded.source.text);
  showSource(parts.source, loaded.source);
  const shared = loaded.source.kind !== "draft" && loaded.source.kind !== "sample";
  if (shared && drafts.adoptShared(loaded.source.text)) parts.notice.hidden = false;
  const stage = createStage(parts.stage);
  const state: PlaygroundState = { loadProblem: loaded.problem, shareRun: 0 };
  wire({
    doc,
    parts,
    templates,
    editor,
    stage,
    drafts,
    host: loaded.host,
    checkSpec,
    encodeSpecPayload,
    mountIssueHref,
    state,
  });
}

startPlayground(document).catch((error: unknown) => {
  console.error("The playground failed to start", error);
  const problems = document.querySelector("[data-playground-problems]");
  if (problems)
    problems.textContent = "The playground failed to load. Reload the page to try again.";
});
