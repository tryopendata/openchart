/**
 * The playground toolbar's DOM: routes clicks on its `data-action` buttons and
 * the width select to the page's handlers, opens and closes the Templates
 * menu, and shows the dark and theme choices on their buttons. It decides
 * nothing about the spec; index.ts owns what each action does.
 */
import type { Template } from "./types";

/** The widths the stage can be held to, in CSS pixels; undefined lets it fit its column. */
export type StageWidth = number | undefined;

/** The value of the width select's Fit option. */
const FIT = "fit";

/** What the toolbar's controls ask the page to do. */
export type ToolbarHandlers = {
  format(): void;
  copyLink(): void;
  download(): void;
  replay(): void;
  toggleDark(): void;
  toggleTheme(): void;
  setWidth(width: StageWidth): void;
  pickTemplate(template: Template): void;
};

/** The toolbar a page owns. */
export interface Toolbar {
  closeMenu(): void;
  /** Marks the Dark button pressed when the stage draws dark. */
  showDark(dark: boolean): void;
  /** Marks the Site theme button pressed when the stage uses the site's theme. */
  showTheme(theme: "spec" | "site"): void;
}

/** The Templates menu. Its buttons exist only while it is open, so they never double the stage's. */
function templateMenu(root: HTMLElement, templates: readonly Template[]) {
  const menu = required(root, "[data-playground-template-menu]");
  const toggle = root.querySelector("[data-action='templates']");
  const close = () => {
    menu.hidden = true;
    menu.replaceChildren();
    toggle?.setAttribute("aria-expanded", "false");
  };
  const open = () => {
    const buttons = templates.map(({ id, title }) => {
      const button = root.ownerDocument.createElement("button");
      button.type = "button";
      button.dataset.template = id;
      button.textContent = title;
      return button;
    });
    menu.replaceChildren(...buttons);
    menu.hidden = false;
    toggle?.setAttribute("aria-expanded", "true");
  };
  return { close, toggle: () => (menu.hidden ? open() : close()) };
}

function required<T extends HTMLElement>(root: HTMLElement, selector: string): T {
  const element = root.querySelector<T>(selector);
  if (!element) throw new Error(`The playground toolbar has no ${selector} element.`);
  return element;
}

/** The width an option value names: Fit, or a whole number of pixels. */
function parseWidth(value: string): StageWidth {
  return value === FIT ? undefined : Number(value);
}

/**
 * Wires the toolbar in `root`: its action buttons, the Templates menu and the
 * `[data-playground-width]` select.
 *
 * @throws {Error} When `root` lacks the template menu or the width select.
 */
export function createToolbar(
  root: HTMLElement,
  handlers: ToolbarHandlers,
  templates: readonly Template[],
): Toolbar {
  const menu = templateMenu(root, templates);
  const actions: Record<string, () => void> = {
    format: handlers.format,
    "copy-link": handlers.copyLink,
    download: handlers.download,
    replay: handlers.replay,
    dark: handlers.toggleDark,
    theme: handlers.toggleTheme,
    templates: menu.toggle,
  };
  root.addEventListener("click", (event) => {
    const target = event.target as Element;
    const picked = target.closest<HTMLElement>("[data-template]")?.dataset.template;
    const template = templates.find(({ id }) => id === picked);
    if (template) return handlers.pickTemplate(template);
    const action = target.closest<HTMLElement>("[data-action]")?.dataset.action;
    if (action) actions[action]?.();
  });
  root.addEventListener("keydown", (event) => {
    if (event.key === "Escape") menu.close();
  });
  const width = required<HTMLSelectElement>(root, "select[data-playground-width]");
  width.addEventListener("change", () => handlers.setWidth(parseWidth(width.value)));
  const press = (name: string, pressed: boolean) =>
    root.querySelector(`[data-action='${name}']`)?.setAttribute("aria-pressed", String(pressed));
  return {
    closeMenu: menu.close,
    showDark: (dark) => press("dark", dark),
    showTheme: (theme) => press("theme", theme === "site"),
  };
}

/** Saves `text` as a JSON file named `fileName` through a temporary object URL. */
export function downloadText(doc: Document, text: string, fileName: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  const link = doc.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
