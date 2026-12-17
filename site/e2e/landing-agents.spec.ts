/**
 * The agent session: it waits outside view, plays once to the finished chart,
 * yields to the reader's click or tap, and stays finished with reduced motion.
 * Its timers run on Playwright's clock.
 */
import { validateSpec } from "@opendata-ai/openchart-engine";
import { expect, type Page } from "@playwright/test";
import { agentSession } from "../src/landing/agents";
import { test } from "./test";

test.describe("agent session", () => {
  test.use({ hasTouch: true });
  const agents = (page: Page) => page.locator("#agents");
  const transcript = (page: Page) =>
    agents(page).getByRole("list", { name: "Agent session transcript" });
  const button = (page: Page) => agents(page).locator(".agent-play");
  const nextTop = (page: Page) =>
    page
      .locator("#story")
      .evaluate((section) => section.getBoundingClientRect().top + window.scrollY);

  async function open(page: Page) {
    await page.clock.install();
    await page.goto("/");
    await page.evaluate(() => document.fonts.ready);
    await page.clock.pauseAt(new Date(Date.now() + 1000));
  }

  async function enter(page: Page) {
    await agents(page)
      .locator(".agent-session")
      .evaluate((session) => {
        session.scrollIntoView({ block: "start", behavior: "instant" });
      });
    await expect(agents(page).locator("astro-island[ssr]")).toHaveCount(0);
    await page.clock.runFor(100);
    await expect(button(page)).toHaveText("Pause");
  }

  async function finished(page: Page) {
    const [firstError] = validateSpec(agentSession.firstSpec).errors;
    expect(firstError?.message, "agentSession.firstSpec fails validateSpec").toBeTruthy();
    expect(validateSpec(agentSession.fixedSpec).valid, "agentSession.fixedSpec passes").toBe(true);
    await expect(agents(page).getByText(firstError?.message ?? "", { exact: false })).toBeVisible();
    await expect(agents(page).getByText("Show the spec")).toBeVisible();
    await expect(agents(page).getByRole("region", { name: /as written$/ })).toBeHidden();
    await expect(
      agents(page).locator(".agent-chart-live svg:not(.demo-static)").first(),
    ).toBeAttached();
    await expect(agents(page).locator(".agent-session").getByRole("status")).toHaveText(
      "The session has finished and the chart is rendered.",
    );
    await expect(button(page)).toHaveText("Replay");
    await expect(transcript(page)).toHaveCSS("min-height", "0px");
  }

  test("waits outside view, holds the section below on start, and plays once to the finished chart", async ({
    page,
  }) => {
    await open(page);
    const finalTranscript = await transcript(page).textContent();
    await page.clock.runFor(60_000);
    await expect(transcript(page)).toHaveText(finalTranscript ?? "");
    await expect(agents(page).locator(".agent-chart-waiting")).toHaveCount(0);
    const before = await nextTop(page);
    await enter(page);
    await expect(agents(page).locator(".agent-chart-waiting")).toBeVisible();
    expect(Math.abs((await nextTop(page)) - before)).toBeLessThanOrEqual(1);

    await page.clock.runFor(1500);
    await button(page).click();
    await expect(button(page)).toHaveText("Play");
    const paused = await transcript(page).textContent();
    await page.clock.runFor(2000);
    await expect(transcript(page)).toHaveText(paused ?? "");
    await button(page).click();
    await expect(button(page)).toHaveText("Pause");
    await page.clock.runFor(60_000);
    await finished(page);
    await page
      .locator("#desk")
      .evaluate((section) => section.scrollIntoView({ behavior: "instant" }));
    await page.clock.runFor(100);
    await agents(page)
      .locator(".agent-session")
      .evaluate((session) => session.scrollIntoView({ behavior: "instant" }));
    await page.clock.runFor(2000);
    await finished(page);
  });

  test("the first transcript click finishes self-play and Replay runs the session again", async ({
    page,
  }) => {
    await open(page);
    await enter(page);
    await page.clock.runFor(1500);
    await transcript(page).click({ position: { x: 20, y: 20 }, force: true });
    await finished(page);
    await page.clock.runFor(2000);
    await finished(page);
    await button(page).click();
    await expect(button(page)).toHaveText("Pause");
    await expect(agents(page).locator(".agent-chart-waiting")).toBeVisible();
    await transcript(page).click({ position: { x: 20, y: 20 }, force: true });
    await expect(button(page)).toHaveText("Pause");
    await page.clock.runFor(60_000);
    await finished(page);
  });

  test("touching down leaves self-play running and completing the tap takes over", async ({
    page,
  }) => {
    await open(page);
    await enter(page);
    await page.clock.runFor(1500);
    const box = await transcript(page).boundingBox();
    if (!box) throw new Error("The agent transcript has no visible box.");
    const touch = await page.context().newCDPSession(page);
    await touch.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x: box.x + 20, y: box.y + 20 }],
    });
    await expect(button(page)).toHaveText("Pause");
    await expect(agents(page).locator(".agent-session").getByRole("status")).toBeEmpty();
    await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await finished(page);
    await touch.detach();
  });

  test("reduced motion keeps the finished transcript and live chart without starting", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await open(page);
    const finalTranscript = await transcript(page).textContent();
    const before = await nextTop(page);
    await agents(page)
      .locator(".agent-session")
      .evaluate((session) => session.scrollIntoView({ behavior: "instant" }));
    await expect(agents(page).locator("astro-island[ssr]")).toHaveCount(0);
    await page.clock.runFor(60_000);
    await expect(transcript(page)).toHaveText(finalTranscript ?? "");
    await expect(button(page)).toHaveCount(0);
    await expect(agents(page).locator(".agent-chart-waiting")).toHaveCount(0);
    await expect(
      agents(page).locator(".agent-chart-live svg:not(.demo-static)").first(),
    ).toBeAttached();
    expect(Math.abs((await nextTop(page)) - before)).toBeLessThanOrEqual(1);
  });
});
