/**
 * The playground's check step: checks the editor text, saves it as the draft,
 * renders it or marks the last render stale, and lists the problems, including
 * a mount failure's "Report this" link, which gains the spec once it is encoded.
 */
import type { Playground } from "./page";
import { renderOptions } from "./page";
import { renderProblems } from "./problems-list";
import type { StageOutcome } from "./stage";
import type { Problem, Template } from "./types";

/** Lists the problems and marks them in the editor; the load problem stays first until the reader edits. */
export function showProblems(
  page: Playground,
  problems: readonly Problem[],
  warnings: readonly Problem[],
) {
  const { loadProblem } = page.state;
  const all = loadProblem ? [loadProblem, ...problems] : [...problems];
  renderProblems(page.parts.problems, all, warnings, (range) => page.editor.select(range));
  page.editor.setDiagnostics(all);
  page.usage.problems(all);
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
  if (!outcome.problem) page.usage.rendered(checked.spec);
  stage.markStale(outcome.problem !== undefined && stage.hasRender());
  showRenderOutcome(page, outcome, [...checked.warnings, ...outcome.warnings]);
}

/**
 * Runs the check, turning an unexpected throw into a listed problem: an
 * exception here must never leave the page without a working check step.
 */
export function checkTextSafely(page: Playground, pick: (template: Template) => void): void {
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

/** Lists the problem when a redraw with new options failed; the last good render stays up. */
export function showRedraw(page: Playground, outcome: StageOutcome | undefined): void {
  if (outcome?.problem) showRenderOutcome(page, outcome, outcome.warnings);
}
