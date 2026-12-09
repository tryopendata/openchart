// @vitest-environment node
// The spec panel highlights the lead demo's spec once and deals the lines out to its blocks.
import { describe, expect, it } from "vitest";
import { getDemo } from "../../../demos/registry";
import { LEAD_DEMO, leadSpecBlocks } from "./home-copy";
import { specBlocks } from "./spec-blocks";
import { specPanel } from "./spec-panel";

const spec = getDemo(LEAD_DEMO).spec;
const groups = leadSpecBlocks.map(({ keys, page }) => ({
  keys,
  label: page,
  href: `/docs/${page}/`,
}));

/** A highlighted block's text: tags dropped, entities read back. */
const textOf = (html: string) =>
  html
    .replace(/<[^>]+>/g, "")
    .replaceAll("&quot;", '"')
    .replaceAll("&#x3C;", "<")
    .replaceAll("&#x26;", "&")
    .replaceAll("&amp;", "&");

describe("specPanel", () => {
  it("gives each block the highlighted lines of its own code, in a pre that takes no focus", async () => {
    const panel = await specPanel(spec, groups);
    const blocks = specBlocks(spec, groups);
    expect(panel.blocks.map((block) => textOf(block.html))).toEqual(
      blocks.map((block) => block.code),
    );
    for (const block of panel.blocks) {
      expect(block.html).toMatch(/^<pre class="shiki[^>]*><code>/);
      expect(block.html).not.toContain("tabindex");
    }
    expect(panel.css).not.toBe("");
  });

  it("colors a key that opens a later block as a key, not as a string value", async () => {
    const { blocks } = await specPanel(spec, groups);
    const classOf = (html: string, token: string) =>
      new RegExp(`<span class="([^"]+)">[^<]*${token}`).exec(html)?.[1];
    const key = classOf(blocks[0]?.html ?? "", '"mark"');
    expect(key).toBeDefined();
    expect(classOf(blocks[1]?.html ?? "", '"encoding"')).toBe(key);
  });
});
