/**
 * The playground page's shape: its contract elements, the state that changes
 * while it is open, and the modules the steps share, plus reading them from the
 * document. index.ts builds a Playground and wires it; check-step.ts runs on it.
 */
import type { DraftStore } from "./draft-store";
import type { PageEditor } from "./editor";
import type { HostOptions } from "./load-source";
import type { ShareAddress } from "./share-address";
import type { Stage, StageRender } from "./stage";
import type { StageWidth, Toolbar } from "./toolbar";
import type { CheckResult, LoadedSource, Problem, Template } from "./types";
import type { UsageReport } from "./usage-report";

/** The page's contract elements. */
export type PageParts = {
  editor: HTMLTextAreaElement;
  editorPane: HTMLElement;
  stage: HTMLElement;
  problems: HTMLElement;
  toolbar: HTMLElement;
  notice: HTMLElement;
  source: HTMLElement;
  shareStatus: HTMLElement;
};

/** What changes while the page is open. */
export type PlaygroundState = {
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
};

/** Everything the steps below read: the page, its modules and its state. */
export type Playground = {
  doc: Document;
  parts: PageParts;
  templates: readonly Template[];
  editor: PageEditor;
  stage: Stage;
  drafts: DraftStore;
  host: HostOptions;
  checkSpec: (text: string) => CheckResult;
  encodeSpecPayload: (text: string) => Promise<string>;
  mountIssueHref: (message: string, origin: string, payload?: string) => string;
  usage: UsageReport;
  address: ShareAddress;
  state: PlaygroundState;
  /** Set by wire(); the controls exist once the page is wired. */
  toolbar?: Toolbar;
};

function required<T extends Element>(doc: Document, selector: string): T {
  const element = doc.querySelector<T>(selector);
  if (!element) throw new Error(`The playground page has no ${selector} element.`);
  return element;
}

/** Finds the page's contract elements. @throws {Error} When the page lacks one. */
export function findParts(doc: Document): PageParts {
  return {
    editor: required(doc, "textarea#playground-editor"),
    editorPane: required(doc, ".playground-editor-pane"),
    stage: required(doc, "[data-playground-stage]"),
    problems: required(doc, "[data-playground-problems]"),
    toolbar: required(doc, ".playground-toolbar"),
    notice: required(doc, "[data-playground-notice]"),
    source: required(doc, "[data-playground-source]"),
    shareStatus: required(doc, "[data-playground-share-status]"),
  };
}

/** The templates the page embeds for the menu and the empty stage. */
export function readTemplates(doc: Document): Template[] {
  return JSON.parse(required(doc, "#playground-templates").textContent ?? "[]");
}

/** Names the `?src=` host; the tooltip stops at the path, since the query may carry a token. */
export function showSource(note: HTMLElement, source: LoadedSource): void {
  if (source.kind !== "src") return;
  const url = new URL(source.url);
  note.textContent = `Loaded from ${url.host}`;
  note.title = `${url.origin}${url.pathname}`;
  note.hidden = false;
}

/** Whether the stage draws dark: the reader's Dark pick, else the site theme. */
export const isDark = (page: Playground) =>
  page.state.darkChoice ?? page.doc.documentElement.classList.contains("dark");

/** The options the stage renders with now. */
export const renderOptions = (page: Playground): StageRender => ({
  ...page.host,
  dark: isDark(page),
  theme: page.state.theme,
  width: page.state.width,
});
