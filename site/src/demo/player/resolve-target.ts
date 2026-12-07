/**
 * Finds a script's target inside an island by role and accessible name, the
 * way Testing Library's `getByRole` does: an explicit `role` or the element's
 * implicit one, a name from `aria-labelledby`, `aria-label`, a `<label>`, `alt`,
 * the element's text, or `title`, and only elements a reader can perceive. It
 * covers the HTML the landing islands use rather than the whole accname spec,
 * and it fails loudly: no match, or more than one, throws a `DemoTargetError`
 * that names the role and the name.
 */
import { type DemoTarget, describeTarget } from "./script";

/** A script step whose target is missing from the island, or matches more than one element. */
export class DemoTargetError extends Error {
  constructor(
    message: string,
    readonly target: DemoTarget,
  ) {
    super(message);
    this.name = "DemoTargetError";
  }
}

/** Roles whose accessible name comes from their own text (WAI-ARIA "name from content"). */
const NAME_FROM_CONTENT = new Set([
  "button",
  "cell",
  "checkbox",
  "columnheader",
  "heading",
  "link",
  "menuitem",
  "menuitemcheckbox",
  "menuitemradio",
  "option",
  "radio",
  "row",
  "rowheader",
  "switch",
  "tab",
  "treeitem",
]);

/** The role HTML gives an `<input>` of each type. */
const INPUT_ROLES: Record<string, string> = {
  button: "button",
  checkbox: "checkbox",
  email: "textbox",
  image: "button",
  number: "spinbutton",
  radio: "radio",
  range: "slider",
  reset: "button",
  search: "searchbox",
  submit: "button",
  tel: "textbox",
  text: "textbox",
  url: "textbox",
};

/** The role HTML gives other elements that have one. */
const TAG_ROLES: Record<string, string> = {
  article: "article",
  button: "button",
  dialog: "dialog",
  form: "form",
  h1: "heading",
  h2: "heading",
  h3: "heading",
  h4: "heading",
  h5: "heading",
  h6: "heading",
  li: "listitem",
  nav: "navigation",
  ol: "list",
  option: "option",
  progress: "progressbar",
  table: "table",
  td: "cell",
  textarea: "textbox",
  tr: "row",
  ul: "list",
};

/** The element's role: its explicit `role` attribute's first token, else the one HTML implies. */
export function roleOf(element: Element): string | null {
  const explicit = element.getAttribute("role")?.trim().split(/\s+/)[0];
  if (explicit) return explicit;
  const tag = element.localName;
  if (
    tag === "section" &&
    (element.hasAttribute("aria-label") || element.hasAttribute("aria-labelledby"))
  )
    return "region";
  if (tag === "input") return INPUT_ROLES[(element as HTMLInputElement).type] ?? "textbox";
  if (tag === "a" || tag === "area") return element.hasAttribute("href") ? "link" : null;
  if (tag === "img") return element.getAttribute("alt") === "" ? "presentation" : "img";
  if (tag === "select") {
    const select = element as HTMLSelectElement;
    return select.multiple || select.size > 1 ? "listbox" : "combobox";
  }
  // Testing Library's rule (aria-query): a header cell heads a row only when its scope says so.
  if (tag === "th") {
    const scope = element.getAttribute("scope");
    return scope === "row" || scope === "rowgroup" ? "rowheader" : "columnheader";
  }
  return TAG_ROLES[tag] ?? null;
}

/** Collapses runs of whitespace and trims, as accessible names are compared. */
function normalize(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

/** True when the element, or an ancestor up to `root`, is hidden from readers. */
function isHidden(element: Element, root: Element): boolean {
  const hiddenAncestor = element.closest('[aria-hidden="true"], [hidden], [inert]');
  if (hiddenAncestor && (hiddenAncestor === root || root.contains(hiddenAncestor))) return true;
  return (
    typeof element.checkVisibility === "function" &&
    !element.checkVisibility({ visibilityProperty: true })
  );
}

/** The text a subtree contributes to a name: its text, with `aria-label` and `alt` standing in for an element's own. */
function textOf(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? "";
  if (!(node instanceof Element) || node.getAttribute("aria-hidden") === "true") return "";
  // A field's content is its value, not part of the surrounding label.
  if (node.localName === "textarea") return "";
  const label = node.getAttribute("aria-label");
  if (label) return label;
  if (node.localName === "img") return node.getAttribute("alt") ?? "";
  return [...node.childNodes].map(textOf).join("");
}

/** The element's accessible name, by the accname steps the landing islands' markup needs. */
function nameOf(element: Element, role: string): string {
  const labelledBy = element.getAttribute("aria-labelledby");
  if (labelledBy) {
    const doc = element.ownerDocument;
    return normalize(
      labelledBy
        .split(/\s+/)
        .map((id) => {
          const label = doc.getElementById(id);
          return label ? textOf(label) : "";
        })
        .join(" "),
    );
  }
  const label = element.getAttribute("aria-label");
  if (label?.trim()) return normalize(label);
  const labels = "labels" in element ? (element as HTMLInputElement).labels : null;
  if (labels && labels.length > 0) return normalize([...labels].map(textOf).join(" "));
  if (element.localName === "img") return normalize(element.getAttribute("alt") ?? "");
  if (NAME_FROM_CONTENT.has(role)) {
    const content = normalize(textOf(element));
    if (content) return content;
  }
  return normalize(element.getAttribute("title") ?? "");
}

/** The accessible name a caption and a script target share. */
export function accessibleName(element: Element): string {
  return nameOf(element, roleOf(element) ?? "");
}

/** True when `name` is the target's name: equal to its string, or matching its pattern. */
function nameMatches(name: string, wanted: string | RegExp): boolean {
  if (typeof wanted === "string") return name === normalize(wanted);
  wanted.lastIndex = 0;
  return wanted.test(name);
}

/** Every element in `root` (root included) with the target's role and name that a reader can perceive. */
function queryAllTargets(root: Element, target: DemoTarget): HTMLElement[] {
  const candidates = [root, ...root.querySelectorAll("*")];
  return candidates.filter((element): element is HTMLElement => {
    if (!(element instanceof HTMLElement)) return false;
    const role = roleOf(element);
    if (role !== target.role || isHidden(element, root)) return false;
    return nameMatches(nameOf(element, role), target.name);
  });
}

/**
 * The one element in `root` with the target's role and name. Throws a
 * DemoTargetError naming the target when there is none or more than one.
 * @throws {DemoTargetError} The target is missing or ambiguous.
 */
export function resolveTarget(root: Element, target: DemoTarget): HTMLElement {
  const found = queryAllTargets(target.within ? resolveTarget(root, target.within) : root, target);
  const [only] = found;
  if (found.length === 1 && only) return only;
  const what = describeTarget(target);
  if (found.length === 0) {
    throw new DemoTargetError(
      `The demo script points at ${what}, but the island has no such control. Rename the step's target to match the control's role and accessible name.`,
      target,
    );
  }
  throw new DemoTargetError(
    `The demo script points at ${what}, which matches ${found.length} controls in the island. Give the target a name only one of them has.`,
    target,
  );
}
