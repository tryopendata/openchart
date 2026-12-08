/**
 * Renders problems and warnings into the problems list. Problems with a source
 * range are buttons that select the range in the editor. Every string from a
 * spec or the library goes in through textContent, so markup in a message is
 * shown as text.
 */
import type { Problem, SourceRange } from "./types";

/** Each warning once, by message: the sugar pass and the compile pass can report the same one. */
function uniqueByMessage(warnings: readonly Problem[]): Problem[] {
  const seen = new Set<string>();
  return warnings.filter(({ message }) => {
    if (seen.has(message)) return false;
    seen.add(message);
    return true;
  });
}

function textElement(doc: Document, tag: string, className: string, text: string): HTMLElement {
  const element = doc.createElement(tag);
  element.className = className;
  element.textContent = text;
  return element;
}

/** The message and suggestion of a problem, as the entry's children. */
function problemText(doc: Document, problem: Problem): HTMLElement[] {
  const parts = [textElement(doc, "span", "playground-problem-message", problem.message)];
  if (problem.suggestion) {
    parts.push(textElement(doc, "span", "playground-problem-suggestion", problem.suggestion));
  }
  return parts;
}

function problemLink(doc: Document, link: NonNullable<Problem["link"]>): HTMLAnchorElement {
  const anchor = doc.createElement("a");
  anchor.className = "playground-problem-link";
  anchor.href = link.href;
  anchor.target = "_blank";
  anchor.rel = "noopener noreferrer";
  anchor.textContent = link.label;
  return anchor;
}

/**
 * One problem as elements: a button selecting its range when it has one, else
 * a plain entry. A link goes beside the button, never inside it.
 */
function problemEntry(
  doc: Document,
  problem: Problem,
  onSelect: (range: SourceRange) => void,
): HTMLElement[] {
  const { range, link } = problem;
  const entry = doc.createElement(range ? "button" : "div");
  entry.className = `playground-problem playground-problem-${problem.severity}`;
  entry.dataset.problemCode = problem.code;
  entry.append(...problemText(doc, problem));
  if (entry instanceof HTMLButtonElement && range) {
    entry.type = "button";
    entry.addEventListener("click", () => onSelect(range));
    return link ? [entry, problemLink(doc, link)] : [entry];
  }
  if (link) entry.append(problemLink(doc, link));
  return [entry];
}

function problemGroup(
  doc: Document,
  className: string,
  heading: string,
  problems: readonly Problem[],
  onSelect: (range: SourceRange) => void,
): HTMLElement {
  const group = doc.createElement("div");
  group.className = className;
  group.append(textElement(doc, "p", "playground-problem-heading", heading));
  for (const problem of problems) group.append(...problemEntry(doc, problem, onSelect));
  return group;
}

/** Replaces the list's content: errors first, then warnings deduplicated by message. */
export function renderProblems(
  list: HTMLElement,
  problems: readonly Problem[],
  warnings: readonly Problem[],
  onSelect: (range: SourceRange) => void,
): void {
  const doc = list.ownerDocument;
  const groups: HTMLElement[] = [];
  if (problems.length > 0) {
    groups.push(problemGroup(doc, "playground-problems-errors", "Problems", problems, onSelect));
  }
  const shownWarnings = uniqueByMessage(warnings);
  if (shownWarnings.length > 0) {
    groups.push(
      problemGroup(doc, "playground-problems-warnings", "Warnings", shownWarnings, onSelect),
    );
  }
  list.replaceChildren(...groups);
}
