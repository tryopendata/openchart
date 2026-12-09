/**
 * Browser tests for how the playground page wires its steps together when
 * something goes wrong or changes underneath it: a check step that throws,
 * storage that can't move the old draft aside, the site theme flipping, and a
 * mount failure whose issue link gains the spec after an async encode. Faults
 * come from browser globals (localStorage, ResizeObserver, CompressionStream)
 * patched in an init script, never from site code.
 */
import { expect, type Page } from "@playwright/test";
import { lineSpecText, PLAYGROUND, specLink } from "../src/pages/fixtures/playground/_links";
import { editorInput as editor, expectEditorText, fillEditor } from "./playground-editor";
import { test } from "./test";

const DRAFT_KEY = "openchart:playground:draft";
const PREVIOUS_KEY = "openchart:playground:previous";

const stage = (page: Page) => page.locator("[data-playground-stage]");
const problem = (page: Page, code: string) =>
  page.locator(`[data-playground-problems] [data-problem-code="${code}"]`);
const renderedChart = (page: Page) => stage(page).locator("svg").first();
const storedDraft = (page: Page) => page.evaluate((key) => localStorage.getItem(key), DRAFT_KEY);

/** Makes every write of the draft throw an error that isn't a full quota, which the draft store passes on. */
async function breakDraftWrites(page: Page) {
  await page.addInitScript((key) => {
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (name: string, value: string) {
      if (name === key) throw new Error("storage is broken");
      return setItem.call(this, name, value);
    };
  }, DRAFT_KEY);
}

test("a check step that throws lists the failure and leaves the editor usable", async ({
  page,
}) => {
  await breakDraftWrites(page);
  await page.goto(PLAYGROUND);

  await expect(problem(page, "CHECK_FAILED")).toContainText(
    "Checking this spec failed: storage is broken",
  );
  await expect(editor(page)).toBeEditable();
  await expect(editor(page)).not.toHaveAttribute("aria-busy", /.*/);
  await fillEditor(page, lineSpecText("Still checked"));
  await expect(problem(page, "CHECK_FAILED")).toBeVisible();
});

test("a shared link opens and renders when saving it as the draft throws", async ({ page }) => {
  await breakDraftWrites(page);
  await page.goto(specLink(lineSpecText("Shared over broken storage")));

  await expect(stage(page)).toContainText("Shared over broken storage");
  await expect(editor(page)).toBeEditable();
});

test("a shared link that can't move the old draft aside leaves the draft alone until the reader edits", async ({
  page,
}) => {
  await page.addInitScript(
    ({ draftKey, previousKey, draft }) => {
      if (!sessionStorage.getItem("seeded")) {
        localStorage.setItem(draftKey, draft);
        sessionStorage.setItem("seeded", "1");
      }
      const setItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function (name: string, value: string) {
        if (name === previousKey) throw new DOMException("full", "QuotaExceededError");
        return setItem.call(this, name, value);
      };
    },
    { draftKey: DRAFT_KEY, previousKey: PREVIOUS_KEY, draft: lineSpecText("My own draft") },
  );
  await page.goto(specLink(lineSpecText("Shared over a full storage")));
  await expect(stage(page)).toContainText("Shared over a full storage");
  // The check after load has run (the chart is up), and the draft is still the reader's.
  expect(await storedDraft(page)).toBe(lineSpecText("My own draft"));

  await fillEditor(page, lineSpecText("Edited by the reader"));
  await expect.poll(() => storedDraft(page)).toBe(lineSpecText("Edited by the reader"));
});

test("the stage follows the site theme until the reader picks with Dark", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto(specLink(lineSpecText("Following the site")));
  await expect(renderedChart(page)).toBeVisible();
  await expect(stage(page)).toHaveAttribute("data-dark", "false");
  const setSiteTheme = (theme: "dark" | "light") =>
    page.evaluate((next) => {
      document.documentElement.classList.remove("dark", "light");
      document.documentElement.classList.add(next);
    }, theme);

  await setSiteTheme("dark");
  await expect(stage(page)).toHaveAttribute("data-dark", "true");
  await setSiteTheme("light");
  await expect(stage(page)).toHaveAttribute("data-dark", "false");

  await page.locator('button[data-action="dark"]').click();
  await expect(stage(page)).toHaveAttribute("data-dark", "true");
  await setSiteTheme("dark");
  await setSiteTheme("light");
  await expect(stage(page)).toHaveAttribute("data-dark", "true");
  await expect(page.locator('button[data-action="dark"]')).toHaveAttribute("aria-pressed", "true");
});

/**
 * Patches the page so mounts in the stage can be made to fail (ResizeObserver
 * refuses stage elements while `__breakMount` is set) and so encodes can be held
 * (CompressionStream output waits on `__encodeGate` while it is set).
 */
async function installFaults(page: Page) {
  await page.addInitScript(() => {
    const faults = window as unknown as {
      __breakMount: boolean;
      __encodeGate: Promise<void> | undefined;
    };
    faults.__breakMount = false;
    const observe = ResizeObserver.prototype.observe;
    ResizeObserver.prototype.observe = function (target, options) {
      if (faults.__breakMount && target.closest("[data-playground-stage]")) {
        throw new Error("observer refused the stage");
      }
      return observe.call(this, target, options);
    };
    const RealCompression = CompressionStream;
    window.CompressionStream = class extends RealCompression {
      constructor(format: CompressionFormat) {
        super(format);
        const gate = faults.__encodeGate;
        if (!gate) return;
        const held = super.readable.pipeThrough(
          new TransformStream({
            async flush() {
              await gate;
            },
          }),
        );
        Object.defineProperty(this, "readable", { value: held });
      }
    };
  });
}

const breakMounts = (page: Page) =>
  page.evaluate(() => {
    (window as unknown as { __breakMount: boolean }).__breakMount = true;
  });

test("a mount failure's Report link gains the spec once it is encoded", async ({ page }) => {
  await installFaults(page);
  await page.goto(specLink(lineSpecText("Mounted first")));
  await expect(renderedChart(page)).toBeVisible();
  await breakMounts(page);

  await fillEditor(page, lineSpecText("Fails to mount"));
  const report = problem(page, "MOUNT_FAILED").getByRole("link", { name: "Report this" });
  await expect(report).toBeVisible();
  await expect(report).toHaveAttribute(
    "href",
    /^https:\/\/github\.com\/tryopendata\/openchart\/issues\/new\?/,
  );
  await expect
    .poll(async () => decodeURIComponent((await report.getAttribute("href")) ?? ""))
    .toContain("/playground/#spec=");
  await expect(report).toHaveAttribute(
    "href",
    /^https:\/\/github\.com\/tryopendata\/openchart\/issues\/new\?/,
  );
});

test("a Report link encoded for text the reader has since changed is dropped", async ({ page }) => {
  await installFaults(page);
  await page.goto(specLink(lineSpecText("Mounted first")));
  await expect(renderedChart(page)).toBeVisible();
  await breakMounts(page);
  await page.evaluate(() => {
    const faults = window as unknown as { __encodeGate: Promise<void>; __release: () => void };
    faults.__encodeGate = new Promise((resolve) => {
      faults.__release = resolve;
    });
  });

  await fillEditor(page, lineSpecText("Fails to mount"));
  await expect(problem(page, "MOUNT_FAILED")).toBeVisible();
  await fillEditor(page, "{");
  await expect(problem(page, "JSON_SYNTAX")).toBeVisible();
  const before = page.url();
  await page.evaluate(() => (window as unknown as { __release: () => void }).__release());

  // The share link for "{" is encoded after the report's, so once it lands both are done.
  await expect.poll(() => page.url()).not.toBe(before);
  await expect(problem(page, "JSON_SYNTAX")).toBeVisible();
  await expect(problem(page, "MOUNT_FAILED")).toHaveCount(0);
});

test("the source note names where a ?src= spec came from without its query, and is masked", async ({
  page,
}) => {
  await page.goto(`${PLAYGROUND}?src=/fixtures/playground/line.json%3Ftoken%3Dabc`);
  await expect(stage(page)).toContainText("Fixture source line");
  const note = page.locator("[data-playground-source]");
  const origin = new URL(page.url()).origin;
  await expect(note).toHaveAttribute("title", `${origin}/fixtures/playground/line.json`);
  await expect(note).toHaveAttribute("data-ph-mask", "");
});

test("Format pretty-prints a spec that starts with a byte order mark", async ({ page }) => {
  const compact = JSON.stringify(JSON.parse(lineSpecText("With a mark")));
  await page.goto(PLAYGROUND);
  await fillEditor(page, `﻿${compact}`);
  await expect(stage(page)).toContainText("With a mark");
  await page.locator('button[data-action="format"]').click();
  await expectEditorText(page, lineSpecText("With a mark"));
});
