// @vitest-environment node
/**
 * Checks that the encoding recipes and example links published in
 * `docs/playground-links.md` produce payloads the playground's codec decodes.
 * The Node payload is made here with zlib; the Python payload is committed in
 * `fixtures/python-recipe.txt`; the browser recipe is lifted from the page and run.
 */
import { readFileSync } from "node:fs";
import { deflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { checkSpec } from "./check-spec";
import { decodeJsonPayload, decodeSpecPayload, readFragment } from "./link-codec";

const LINKS_PAGE = readFileSync(
  new URL("../../../../docs/playground-links.md", import.meta.url),
  "utf8",
);
const RECIPE_SPEC_TEXT = readFileSync(
  new URL("./fixtures/recipe-spec.json", import.meta.url),
  "utf8",
);
const PYTHON_PAYLOAD = readFileSync(
  new URL("./fixtures/python-recipe.txt", import.meta.url),
  "utf8",
).trim();
const RECIPE_SPEC: unknown = JSON.parse(RECIPE_SPEC_TEXT);

const MAX_RECIPE_LINES = 10;
/**
 * A playground URL with a real payload. The examples are code blocks, not Markdown
 * links, because the site's link check reads a `/playground/#...` href as a heading anchor.
 * The recipes' templates (`#spec=${payload}`) and the `#spec=...` placeholder don't match.
 */
const EXAMPLE_LINK =
  /https:\/\/openchart\.steamfield\.io\/playground\/[^\s)]*#(?:spec|json)=[A-Za-z0-9_%=+-]+/g;

/** The body of the page's fenced code block titled `title`. */
function recipeCode(title: string): string {
  const fence = new RegExp(`\`\`\`\\w+ title="${title}"\\n([\\s\\S]*?)\`\`\``);
  const match = fence.exec(LINKS_PAGE);
  if (!match?.[1]) throw new Error(`docs/playground-links.md has no code block titled "${title}".`);
  return match[1];
}

/** The spec text a `#spec=` or `#json=` link carries. */
async function specTextOf(link: string): Promise<string> {
  const fragment = readFragment(new URL(link).hash);
  if (!fragment) throw new Error(`No #spec= or #json= fragment in ${link}`);
  return fragment.kind === "spec"
    ? decodeSpecPayload(fragment.payload)
    : decodeJsonPayload(fragment.payload);
}

describe("the page's recipes", () => {
  it("keeps each recipe under ten lines", () => {
    for (const title of ["browser.js", "node.mjs", "link.py"]) {
      const lines = recipeCode(title)
        .split("\n")
        .filter((line) => line.trim() !== "");
      expect(lines.length, title).toBeLessThan(MAX_RECIPE_LINES);
    }
  });

  it("decodes a payload made the way the Node recipe makes it", async () => {
    const payload = deflateRawSync(Buffer.from(JSON.stringify(RECIPE_SPEC), "utf8")).toString(
      "base64url",
    );
    expect(JSON.parse(await decodeSpecPayload(payload))).toEqual(RECIPE_SPEC);
  });

  it("decodes the committed payload from the Python recipe, padding included", async () => {
    expect(PYTHON_PAYLOAD.endsWith("=")).toBe(true);
    expect(JSON.parse(await decodeSpecPayload(PYTHON_PAYLOAD))).toEqual(RECIPE_SPEC);
  });

  it("decodes the link the browser recipe builds", async () => {
    const playgroundLink = new Function(
      `${recipeCode("browser.js")}\nreturn playgroundLink;`,
    )() as (spec: unknown) => Promise<string>;
    const link = await playgroundLink(RECIPE_SPEC);
    expect(link).toMatch(/^https:\/\/openchart\.steamfield\.io\/playground\/#spec=[A-Za-z0-9_-]+$/);
    expect(JSON.parse(await specTextOf(link))).toEqual(RECIPE_SPEC);
  });
});

describe("the page's example links", () => {
  const links = [...LINKS_PAGE.matchAll(EXAMPLE_LINK)].map((match) => match[0]);

  it("includes a #json= and a #spec= example", () => {
    const kinds = links.map((link) => readFragment(new URL(link).hash)?.kind);
    expect(kinds).toContain("json");
    expect(kinds).toContain("spec");
  });

  it.each(links.map((link) => [link.slice(0, 80), link]))(
    "opens a spec that checks clean: %s",
    async (_label, link) => {
      const checked = checkSpec(await specTextOf(link as string));
      expect(checked.problems).toEqual([]);
      expect(checked.spec).toBeDefined();
    },
  );
});
