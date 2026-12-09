/**
 * Browser tests for the spec playground at /playground/, run on the desktop and
 * mobile projects: first visit, typing, problems, deep links (#spec=, #json=,
 * ?src=), the draft and restore notice, templates, toolbar actions and axe. They
 * find things only by the DOM contract in plans/playground.md (the data-playground-*
 * hooks, the toolbar data-action buttons and the editor's label). Links are built
 * with Node's zlib in src/pages/fixtures/playground/_links.ts, not with site code.
 * Waits are on state; the page's 250 ms check and 500 ms URL rewrite are never slept.
 */
import { expect, type Locator, type Page } from "@playwright/test";
import {
  bulkySpecText,
  jsonLink,
  lineSpecText,
  PLAYGROUND,
  specLink,
} from "../src/pages/fixtures/playground/_links";
import { pageViolations } from "./axe";
import { test } from "./test";

const editor = (page: Page) => page.locator("#playground-editor");
const stage = (page: Page) => page.locator("[data-playground-stage]");
const problems = (page: Page) => page.locator("[data-playground-problems]");
const problem = (page: Page, code: string) =>
  problems(page).locator(`[data-problem-code="${code}"]`);
const action = (page: Page, name: string) => page.locator(`button[data-action="${name}"]`);
const templateButtons = (page: Page) => page.locator("button[data-template]");
const renderedChart = (page: Page) => stage(page).locator("svg").first();

/** The `#spec=` fragment the page has written to the address bar, once it has. */
async function waitForSpecFragment(page: Page) {
  await expect(page).toHaveURL(/\/playground\/#spec=[A-Za-z0-9_-]+$/);
}

/** Types `text` into the editor and waits until the page has rewritten the address bar for it. */
async function typeAndWaitForLink(page: Page, text: string) {
  const before = page.url();
  await editor(page).fill(text);
  await expect.poll(() => page.url()).not.toBe(before);
  await waitForSpecFragment(page);
}

test("a first visit shows the line template rendered, with its JSON in the editor", async ({
  page,
}) => {
  await page.goto(PLAYGROUND);
  await expect(renderedChart(page)).toBeVisible();
  await expect(editor(page)).toHaveValue(/"(mark|type)":\s*"line"/);
  await expect(editor(page)).toHaveAccessibleName("Spec JSON");
  // Errors only: compile warnings depend on the stage width (the line template's
  // reference label warns at phone widths) and are advice, not a broken render.
  await expect(
    problems(page).locator('[data-problem-code]:not([data-problem-code="WARNING"])'),
  ).toHaveCount(0);
});

test("typing a valid spec renders it", async ({ page }) => {
  await page.goto(PLAYGROUND);
  await editor(page).fill(lineSpecText("Typed into the playground"));
  await expect(stage(page)).toContainText("Typed into the playground");
  await expect(renderedChart(page)).toBeVisible();
  await expect(stage(page)).not.toHaveAttribute("data-stale", /.*/);
});

test("a missing column shows DATA_FIELD_MISSING with a suggestion and dims the old render", async ({
  page,
}) => {
  await page.goto(PLAYGROUND);
  await editor(page).fill(lineSpecText("Before the typo"));
  await expect(stage(page)).toContainText("Before the typo");
  await editor(page).fill(lineSpecText("Before the typo", "valeu"));

  const missing = problem(page, "DATA_FIELD_MISSING");
  await expect(missing).toBeVisible();
  await expect(missing).toContainText("value");
  await expect(stage(page)).toHaveAttribute("data-stale", /.*/);
  // The last good render stays under the dimming.
  await expect(stage(page)).toContainText("Before the typo");
  await expect(renderedChart(page)).toBeVisible();

  await editor(page).fill(lineSpecText("After the fix"));
  await expect(stage(page)).toContainText("After the fix");
  await expect(stage(page)).not.toHaveAttribute("data-stale", /.*/);
  await expect(problem(page, "DATA_FIELD_MISSING")).toHaveCount(0);
});

test("clicking a problem selects its range in the editor", async ({ page }) => {
  await page.goto(PLAYGROUND);
  await editor(page).fill(lineSpecText("Select me", "valeu"));
  const missing = problem(page, "DATA_FIELD_MISSING");
  await expect(missing).toBeVisible();
  await missing.click();
  await expect
    .poll(() =>
      editor(page).evaluate((el: HTMLTextAreaElement) =>
        el.value.slice(el.selectionStart, el.selectionEnd),
      ),
    )
    .toContain("valeu");
});

test("a #spec= link renders its spec", async ({ page }) => {
  await page.goto(specLink(lineSpecText("From a spec link")));
  await expect(stage(page)).toContainText("From a spec link");
  await expect(editor(page)).toHaveValue(lineSpecText("From a spec link"));
});

test("a #json= link renders its spec, and non-ASCII text survives", async ({ page }) => {
  const text = lineSpecText("From a json link, café ☕");
  await page.goto(jsonLink(text));
  await expect(stage(page)).toContainText("From a json link, café ☕");
  await expect(editor(page)).toHaveValue(text);
});

test("after an edit the address bar reopens to the same text in a fresh browser context", async ({
  page,
  browser,
}) => {
  const text = lineSpecText("Shared by address bar");
  await page.goto(PLAYGROUND);
  await typeAndWaitForLink(page, text);

  const stranger = await browser.newContext();
  try {
    await stranger.route("https://api.github.com/**", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        headers: { "access-control-allow-origin": "*" },
        body: JSON.stringify({ stargazers_count: 0 }),
      }),
    );
    const other = await stranger.newPage();
    await other.goto(page.url());
    await expect(editor(other)).toHaveValue(text);
    await expect(stage(other)).toContainText("Shared by address bar");
  } finally {
    await stranger.close();
  }
});

test("a reload without a link restores the saved draft", async ({ page }) => {
  const text = lineSpecText("My saved draft");
  await page.goto(PLAYGROUND);
  await typeAndWaitForLink(page, text);

  await page.goto(PLAYGROUND);
  await expect(editor(page)).toHaveValue(text);
  await expect(stage(page)).toContainText("My saved draft");
});

test("a link over a different draft shows the restore notice, and Restore brings the draft back", async ({
  page,
  context,
}) => {
  const draft = lineSpecText("My own draft");
  const shared = lineSpecText("Someone else's chart");
  await page.goto(PLAYGROUND);
  await typeAndWaitForLink(page, draft);

  const opened = await context.newPage();
  await opened.goto(specLink(shared));
  await expect(editor(opened)).toHaveValue(shared);
  const notice = opened.locator("[data-playground-notice]");
  await expect(notice).toBeVisible();

  await notice.getByRole("button", { name: "Restore" }).click();
  await expect(editor(opened)).toHaveValue(draft);
  await expect(stage(opened)).toContainText("My own draft");
  await expect(notice).toBeHidden();
});

test("Dismiss closes the restore notice and keeps the shared spec", async ({ page, context }) => {
  const shared = lineSpecText("Shared and kept");
  await page.goto(PLAYGROUND);
  await typeAndWaitForLink(page, lineSpecText("A different draft"));

  const opened = await context.newPage();
  await opened.goto(specLink(shared));
  const notice = opened.locator("[data-playground-notice]");
  await expect(notice).toBeVisible();
  await notice.getByRole("button", { name: "Dismiss" }).click();
  await expect(notice).toBeHidden();
  await expect(editor(opened)).toHaveValue(shared);
});

test("clearing the editor offers the templates, and picking one renders it and focuses the editor", async ({
  page,
}) => {
  await page.goto(PLAYGROUND);
  await expect(renderedChart(page)).toBeVisible();
  await editor(page).fill("");
  await expect(templateButtons(page).first()).toBeVisible();
  const offered = await templateButtons(page).count();
  expect(offered).toBeGreaterThanOrEqual(6);
  expect(offered).toBeLessThanOrEqual(8);

  await templateButtons(page).first().click();
  await expect(templateButtons(page)).toHaveCount(0);
  await expect(editor(page)).not.toHaveValue("");
  const picked = await editor(page).inputValue();
  expect(() => JSON.parse(picked)).not.toThrow();
  await expect(editor(page)).toBeFocused();
  await expect(stage(page).locator("svg, canvas, table, .oc-root").first()).toBeVisible();
  await expect(problems(page).locator("[data-problem-code]")).toHaveCount(0);
});

test("the Templates menu offers the same templates while the editor holds a spec", async ({
  page,
}) => {
  await page.goto(PLAYGROUND);
  await editor(page).fill("");
  await expect(templateButtons(page).first()).toBeVisible();
  const ids = await templateButtons(page).evaluateAll((nodes) =>
    nodes.map((node) => node.getAttribute("data-template")),
  );

  await editor(page).fill(lineSpecText("Not empty"));
  await expect(stage(page)).toContainText("Not empty");
  await expect(templateButtons(page)).toHaveCount(0);
  await action(page, "templates").click();
  await expect(templateButtons(page).first()).toBeVisible();
  expect(
    await templateButtons(page).evaluateAll((nodes) =>
      nodes.map((node) => node.getAttribute("data-template")),
    ),
  ).toEqual(ids);
});

test("Format pretty-prints valid JSON with two spaces", async ({ page }) => {
  const object = JSON.parse(lineSpecText("Compact"));
  await page.goto(PLAYGROUND);
  await editor(page).fill(JSON.stringify(object));
  await expect(stage(page)).toContainText("Compact");
  await action(page, "format").click();
  await expect(editor(page)).toHaveValue(JSON.stringify(object, null, 2));
});

test("Copy link puts a #spec= URL for the current text on the clipboard", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto(PLAYGROUND);
  await typeAndWaitForLink(page, lineSpecText("Copied link"));
  await action(page, "copy-link").click();
  await expect
    .poll(() => page.evaluate(() => navigator.clipboard.readText()))
    .toMatch(/\/playground\/#spec=[A-Za-z0-9_-]+$/);
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(page.url());
});

test("a spec too large for a link shows the too-large note and clears the fragment", async ({
  page,
}) => {
  await page.goto(PLAYGROUND);
  await typeAndWaitForLink(page, lineSpecText("Small enough"));

  await editor(page).fill(bulkySpecText());
  await expect.poll(() => new URL(page.url()).hash).toBe("");
  await expect(page.locator("[data-playground-share-status]")).toContainText(/too (large|big)/i);
  // The spec still renders; only the link is given up.
  await expect(renderedChart(page)).toBeVisible();
});

test("invalid JSON shows the syntax problem", async ({ page }) => {
  await page.goto(PLAYGROUND);
  await editor(page).fill('{"mark": "line", ');
  await expect(problem(page, "JSON_SYNTAX").first()).toBeVisible();
});

test("the library version is shown", async ({ page }) => {
  await page.goto(PLAYGROUND);
  await expect(page.locator("[data-playground-version]")).toHaveText(/\d+\.\d+\.\d+/);
});

test("the dark toggle changes how the stage is drawn", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto(PLAYGROUND);
  await expect(renderedChart(page)).toBeVisible();
  await expect(stage(page)).toHaveAttribute("data-dark", "false");
  await action(page, "dark").click();
  await expect(stage(page)).toHaveAttribute("data-dark", "true");
  await expect(renderedChart(page)).toBeVisible();
});

test("?src= to a same-origin fixture renders it and says where it was loaded from", async ({
  page,
}) => {
  await page.clock.install();
  await page.goto(`${PLAYGROUND}?src=/fixtures/playground/line.json&theme=site`);
  await expect(stage(page)).toContainText("Fixture source line");
  await expect(editor(page)).toHaveValue(/Fixture source line/);
  const source = page.locator("[data-playground-source]");
  await expect(source).toContainText("Loaded from");
  await expect(source).toContainText("127.0.0.1");

  // Untouched, the link stays as it came, so a reload fetches the source again.
  await page.clock.runFor(2_000);
  expect(new URL(page.url()).searchParams.get("src")).toBe("/fixtures/playground/line.json");
  expect(new URL(page.url()).hash).toBe("");

  // The first edit makes the spec the reader's: the address carries it and drops only src.
  await editor(page).fill(
    (await editor(page).inputValue()).replace("Fixture source line", "Edited"),
  );
  await page.clock.runFor(2_000);
  // The rewrite awaits a real compression stream after the debounce, so wait for the hash.
  await expect.poll(() => new URL(page.url()).hash).toMatch(/^#spec=/);
  const edited = new URL(page.url());
  expect(edited.searchParams.has("src")).toBe(false);
  expect(edited.searchParams.get("theme")).toBe("site");
  expect(edited.hash).toMatch(/^#spec=[A-Za-z0-9_-]+$/);
});

test("?src= with an http URL is refused without a request, and the page still opens", async ({
  page,
}) => {
  const requests: string[] = [];
  page.on("request", (request) => requests.push(request.url()));
  await page.goto(`${PLAYGROUND}?src=${encodeURIComponent("http://example.com/spec.json")}`);
  await expect(problem(page, "SOURCE_FETCH")).toBeVisible();
  await expect(renderedChart(page)).toBeVisible();
  expect(requests.filter((url) => url.startsWith("http://example.com"))).toEqual([]);
});

test("a ?src= response over 5 MB is refused", async ({ page }) => {
  // Match the path only: a glob would also match the page URL, whose query names this file.
  await page.route(
    (url) => url.pathname === "/fixtures/playground/big.json",
    (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: Buffer.alloc(6 * 1024 * 1024, "x"),
      }),
  );
  await page.goto(`${PLAYGROUND}?src=/fixtures/playground/big.json`);
  await expect(problem(page, "SOURCE_FETCH")).toBeVisible();
  await expect(editor(page)).not.toHaveValue(/xxxxxxxx/);
});

/** The page's editor and stage, so axe sees the controls where a reader would. */
async function expectNoViolations(page: Page, where: Locator) {
  await expect(where).toBeVisible();
  expect(await pageViolations(page)).toEqual([]);
}

test("the empty-templates state passes axe", async ({ page }) => {
  await page.goto(PLAYGROUND);
  await expect(renderedChart(page)).toBeVisible();
  await editor(page).fill("");
  await expectNoViolations(page, templateButtons(page).first());
});

test("a rendered state with a problem passes axe", async ({ page }) => {
  await page.goto(PLAYGROUND);
  await editor(page).fill(lineSpecText("Rendered", "valeu"));
  await expectNoViolations(page, problem(page, "DATA_FIELD_MISSING"));
  await editor(page).fill(lineSpecText("Rendered"));
  await expectNoViolations(page, renderedChart(page));
});
