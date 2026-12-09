/**
 * The docs home's spec panel: the lead demo's spec as highlighted JSON, cut
 * into its blocks (spec-blocks.ts). The whole spec is highlighted in one pass,
 * so a block that starts mid-object still colors its keys as keys, and the
 * highlighted lines are then dealt out to the blocks by line count.
 */
import type { VizSpec } from "@opendata-ai/openchart-core";
import { highlightCode } from "../../../lib/demo/highlight";
import { type SpecBlockGroup, specBlocks } from "./spec-blocks";

/** One block as the page prints it: its link and its highlighted lines in a `<pre>`. */
export type SpecPanelBlock = SpecBlockGroup & { readonly html: string };

/** The panel's blocks and the stylesheet their token classes need. */
export type SpecPanel = {
  readonly blocks: readonly SpecPanelBlock[];
  readonly css: string;
};

/** Thrown when Shiki's output is not the `<pre><code>` of one span per line this module splits. */
export class SpecPanelError extends Error {}

const CODE = /^(<pre[^>]*><code[^>]*>)([\s\S]*)(<\/code><\/pre>)$/;

/** The highlighted block's opening tags, its lines and its closing tags. */
function highlightedLines(html: string, expected: number) {
  const match = CODE.exec(html);
  const lines = match?.[2]?.split("\n") ?? [];
  if (!match || lines.length !== expected) {
    throw new SpecPanelError(
      `The highlighted spec has ${lines.length} lines where its code has ${expected}; the highlighter's markup changed.`,
    );
  }
  // Shiki makes each block focusable so a reader can scroll it; these blocks wrap and never scroll.
  const open = (match[1] ?? "").replace(' tabindex="0"', "");
  return { open, lines, close: match[3] ?? "" };
}

/**
 * The spec panel for `spec`, one block per group.
 *
 * @throws {SpecBlockError} When the groups do not cover the spec's top-level keys one to one.
 * @throws {SpecPanelError} When the highlighted markup cannot be split by line.
 */
export async function specPanel(
  spec: VizSpec,
  groups: readonly SpecBlockGroup[],
): Promise<SpecPanel> {
  const blocks = specBlocks(spec, groups);
  const code = blocks.map((block) => block.code).join("\n");
  // JSON with comments, so the line counting the folded rows highlights as a comment.
  const { html, css } = await highlightCode([{ code, lang: "jsonc" }]);
  const { open, lines, close } = highlightedLines(html[0] ?? "", code.split("\n").length);
  let next = 0;
  return {
    css,
    blocks: blocks.map(({ code: own, ...group }) => {
      const count = own.split("\n").length;
      const block = lines.slice(next, next + count);
      next += count;
      return { ...group, html: open + block.join("\n") + close };
    }),
  };
}
