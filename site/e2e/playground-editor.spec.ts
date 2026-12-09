/**
 * Browser tests for the playground's CodeMirror editor: inline diagnostics,
 * the Format and Check shortcuts, selection and scrolling from the problems
 * list, the textarea fallback when the CodeMirror chunk can't load, the chunk
 * staying out of the page's up-front assets, the page CSP and axe with
 * CodeMirror live. The rest of the page suite runs against whichever editor
 * is live through e2e/playground-editor.ts.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { gzipSync } from "node:zlib";
import { expect, type Page } from "@playwright/test";
import { jsonLink, lineSpecText, PLAYGROUND } from "../src/pages/fixtures/playground/_links";
import { pageViolations } from "./axe";
import { editorInput, editorSelection, editorText, fillEditor } from "./playground-editor";
import { test } from "./test";

const problems = (page: Page) => page.locator("[data-playground-problems]");
const problem = (page: Page, code: string) =>
  problems(page).locator(`[data-problem-code="${code}"]`);
const renderedChart = (page: Page) => page.locator("[data-playground-stage] svg").first();

/** The page's up-front script and style budget, gzipped (the phase's 170 KB). */
const UP_FRONT_BUDGET_BYTES = 170_000;

/** Opens the playground and waits until CodeMirror has replaced the textarea and the page is wired. */
async function openWithCodeMirror(page: Page, url = PLAYGROUND): Promise<void> {
  await page.goto(url);
  await expect(page.locator(".cm-editor #playground-editor")).toBeVisible();
  await expect(editorInput(page)).toBeEditable();
}

/** A valid line spec whose y field, at the very end of a long text, is `yField`. */
function longSpecText(yField: string): string {
  const data = Array.from({ length: 300 }, (_, row) => ({
    year: `${1700 + row}-01-01`,
    value: row % 17,
  }));
  return JSON.stringify(
    {
      mark: "line",
      data,
      encoding: {
        x: { field: "year", type: "temporal" },
        y: { field: yField, type: "quantitative" },
      },
    },
    null,
    2,
  );
}

test("a problem with a range shows inline with its message and suggestion, and clears once fixed", async ({
  page,
}) => {
  await openWithCodeMirror(page);
  await fillEditor(page, lineSpecText("Inline", "valeu"));
  const listed = problem(page, "DATA_FIELD_MISSING");
  await expect(listed).toBeVisible();
  const message = await listed.locator(".playground-problem-message").textContent();
  const suggestion = await listed.locator(".playground-problem-suggestion").textContent();

  const underline = page.locator(".cm-lintRange-error");
  await expect(underline).toHaveText(`"valeu"`);
  await expect(page.locator(".cm-gutter-lint .cm-lint-marker-error")).toHaveCount(1);
  await underline.hover();
  const tooltip = page.locator(".cm-tooltip-lint");
  await expect(tooltip).toContainText(message ?? "no message listed");
  await expect(tooltip).toContainText(suggestion ?? "no suggestion listed");

  await fillEditor(page, lineSpecText("Inline"));
  await expect(renderedChart(page)).toBeVisible();
  await expect(page.locator(".cm-lintRange")).toHaveCount(0);
  await expect(page.locator(".cm-lint-marker")).toHaveCount(0);
});

test("Cmd/Ctrl+S formats the text and keeps the browser's save from running", async ({ page }) => {
  await page.addInitScript(() => {
    window.addEventListener(
      "keydown",
      (event) => {
        if (event.key.toLowerCase() === "s")
          (window as unknown as { __save: Event }).__save = event;
      },
      { capture: true },
    );
  });
  await openWithCodeMirror(page);
  const compact = JSON.stringify(JSON.parse(lineSpecText("Formatted by shortcut")));
  await fillEditor(page, compact);

  await editorInput(page).press("ControlOrMeta+s");

  await expect.poll(() => editorText(page)).toBe(lineSpecText("Formatted by shortcut"));
  expect(
    await page.evaluate(() => (window as unknown as { __save: Event }).__save.defaultPrevented),
  ).toBe(true);
});

test("Cmd/Ctrl+Enter checks at once, without waiting for typing to stop or adding a line", async ({
  page,
}) => {
  await page.clock.install();
  await openWithCodeMirror(page);
  await expect(renderedChart(page)).toBeVisible();
  // Frozen time: the 250 ms check after typing can't run on its own now.
  await page.clock.pauseAt(Date.now() + 60_000);
  const typo = lineSpecText("Checked by shortcut", "valeu");
  await fillEditor(page, typo);
  await expect(problem(page, "DATA_FIELD_MISSING")).toHaveCount(0);

  await editorInput(page).press("ControlOrMeta+Enter");

  await expect(problem(page, "DATA_FIELD_MISSING")).toBeVisible();
  expect(await editorText(page)).toBe(typo);
});

test("clicking a problem far down the text selects it and scrolls it into the editor", async ({
  page,
}) => {
  await openWithCodeMirror(page);
  await fillEditor(page, longSpecText("valeu"));
  const scroller = page.locator(".cm-scroller");
  await scroller.evaluate((element) => element.scrollTo(0, 0));

  await problem(page, "DATA_FIELD_MISSING").click();

  await expect.poll(() => editorSelection(page)).toBe(`"valeu"`);
  // CodeMirror scrolls in its measure cycle, which can take more than one frame to settle.
  await expect.poll(() => lineInsideScroller(page, '"valeu"')).toBe(true);
});

/** Whether the rendered line holding `text` lies wholly inside the editor's scroll area. */
async function lineInsideScroller(page: Page, text: string): Promise<boolean> {
  return page.locator(".cm-scroller").evaluate((scroller, wanted) => {
    const line = [...scroller.querySelectorAll(".cm-line")].find((node) =>
      node.textContent?.includes(wanted),
    );
    if (!line) return false;
    const lineBox = line.getBoundingClientRect();
    const scrollerBox = scroller.getBoundingClientRect();
    return lineBox.top >= scrollerBox.top && lineBox.bottom <= scrollerBox.bottom;
  }, text);
}

test("with the CodeMirror chunk blocked, the textarea edits, renders and lists problems", async ({
  page,
}) => {
  await page.route(/\/editor-codemirror\.[^/]*\.js$/, (route) => route.abort());
  const loadFailure = page.waitForEvent("console", (message) =>
    message.text().includes("The code editor failed to load"),
  );
  await page.goto(PLAYGROUND);
  await loadFailure;

  await expect(page.locator("textarea#playground-editor")).toBeEditable();
  await expect(page.locator(".cm-editor")).toHaveCount(0);
  await fillEditor(page, lineSpecText("Typed into the fallback"));
  await expect(page.locator("[data-playground-stage]")).toContainText("Typed into the fallback");
  await fillEditor(page, lineSpecText("Typed into the fallback", "valeu"));
  await expect(problem(page, "DATA_FIELD_MISSING")).toBeVisible();
});

test("Undo right after opening a shared link keeps the shared spec", async ({ page }) => {
  const shared = lineSpecText("Shared by link");
  await openWithCodeMirror(page, jsonLink(shared));
  await expect(renderedChart(page)).toBeVisible();
  await editorInput(page).focus();
  await page.keyboard.press("ControlOrMeta+z");
  await page.keyboard.press("ControlOrMeta+Enter");
  expect(await editorText(page)).toBe(shared);
  await expect(page.locator("[data-playground-stage]")).toContainText("Shared by link");
});

/** Escape, then Tab, moves focus out of the editor and leaves its text as it was. */
async function expectEscapeThenTabLeaves(page: Page): Promise<void> {
  const before = await editorText(page);
  await editorInput(page).focus();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Tab");
  await expect(editorInput(page)).not.toBeFocused();
  expect(await editorText(page)).toBe(before);
}

test("Escape, then Tab, leaves CodeMirror without typing a tab", async ({ page }) => {
  await openWithCodeMirror(page);
  await expectEscapeThenTabLeaves(page);
});

test("Escape, then Tab, leaves the fallback textarea without typing a tab", async ({ page }) => {
  await page.route(/\/editor-codemirror\.[^/]*\.js$/, (route) => route.abort());
  const loadFailure = page.waitForEvent("console", (message) =>
    message.text().includes("The code editor failed to load"),
  );
  await page.goto(PLAYGROUND);
  await loadFailure;
  await expect(page.locator("textarea#playground-editor")).toBeEditable();
  await expectEscapeThenTabLeaves(page);
});

/** The relative chunks a built script imports statically; `import(` (a lazy chunk) never matches. */
const STATIC_IMPORT = /\b(?:from|import)\s*"(\.{1,2}\/[^"]+\.js)"/g;

/** The page's up-front scripts, styles and modulepreloads with everything they import statically. */
async function upFrontAssets(page: Page): Promise<Map<string, string>> {
  const html = await (await page.request.get(PLAYGROUND)).text();
  const queue = [
    ...html.matchAll(/<script\b[^>]*\bsrc="(\/[^"]+)"/g),
    ...html.matchAll(/<link\b[^>]*\brel="(?:stylesheet|modulepreload)"[^>]*\bhref="(\/[^"]+)"/g),
  ].map((match) => match[1] ?? "");
  const assets = new Map<string, string>([["inline", inlineCode(html)]]);
  while (queue.length > 0) {
    const path = queue.pop() ?? "";
    if (assets.has(path)) continue;
    const body = await (await page.request.get(path)).text();
    assets.set(path, body);
    if (!path.endsWith(".js")) continue;
    for (const [, specifier] of body.matchAll(STATIC_IMPORT)) {
      queue.push(new URL(specifier ?? "", `https://dist.invalid${path}`).pathname);
    }
  }
  return assets;
}

/** Inline scripts that aren't JSON data, and inline styles: the code the HTML itself carries. */
function inlineCode(html: string): string {
  const scripts = html.matchAll(
    /<script\b(?![^>]*\bsrc=)(?![^>]*application\/json)[^>]*>([\s\S]*?)<\/script>/g,
  );
  const styles = html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/g);
  return [...scripts, ...styles].map((match) => match[1] ?? "").join("\n");
}

test("the CodeMirror chunk loads lazily, and the page's up-front assets stay under budget", async ({
  page,
}) => {
  const assets = await upFrontAssets(page);

  const carryingCodeMirror = [...assets]
    .filter(([, body]) => body.includes("cm-content"))
    .map(([path]) => path);
  expect(carryingCodeMirror).toEqual([]);
  const gzipped = [...assets.values()].reduce(
    (total, body) => total + gzipSync(body).byteLength,
    0,
  );
  expect(gzipped).toBeLessThan(UP_FRONT_BUDGET_BYTES);
});

/** The Content-Security-Policy of the `/playground/*` block in dist/_headers. */
function playgroundCsp(): string {
  const lines = readFileSync(resolve("dist/_headers"), "utf8").split("\n");
  const start = lines.findIndex((line) => line.trim() === "/playground/*");
  for (const line of lines.slice(start + 1)) {
    const match = line.match(/^\s+Content-Security-Policy:\s*(.+)$/i);
    if (match?.[1]) return match[1].trim();
  }
  throw new Error('dist/_headers has no "/playground/*" Content-Security-Policy; build first.');
}

test("CodeMirror runs under the page's CSP with no violation", async ({ page }) => {
  const csp = playgroundCsp();
  await page.addInitScript(() => {
    const seen: string[] = [];
    (window as unknown as { __violations: string[] }).__violations = seen;
    document.addEventListener("securitypolicyviolation", (event) => {
      seen.push(`${event.violatedDirective} blocked ${event.blockedURI}`);
    });
  });
  await page.route(
    (url) => url.pathname === PLAYGROUND,
    async (route) => {
      if (route.request().resourceType() !== "document") return route.continue();
      const response = await route.fetch();
      return route.fulfill({
        response,
        headers: { ...response.headers(), "content-security-policy": csp },
      });
    },
  );
  await openWithCodeMirror(page, jsonLink(lineSpecText("Under the policy", "valeu")));
  await expect(page.locator(".cm-lintRange-error")).toHaveText(`"valeu"`);
  await expect(page.locator(".cm-gutters")).toHaveCSS("border-right-style", "solid");

  expect(
    await page.evaluate(() => (window as unknown as { __violations: string[] }).__violations),
  ).toEqual([]);
});

test("axe passes with CodeMirror live and a diagnostic shown", async ({ page }) => {
  await openWithCodeMirror(page);
  await fillEditor(page, lineSpecText("Accessible", "valeu"));
  await expect(page.locator(".cm-lintRange-error")).toBeVisible();

  expect(await pageViolations(page)).toEqual([]);
});
