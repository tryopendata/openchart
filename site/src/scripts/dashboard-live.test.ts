/**
 * The live mock dashboards: the build's markup for a real dashboard, run by the
 * page script with the real library in happy-dom. Only the browser APIs the
 * site doesn't own stand in: an IntersectionObserver whose view the test sets,
 * the interval clock, and the reduced-motion query.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createRandom } from "../dashboards/fixture";
import { getDashboard } from "../dashboards/registry";
import { DASHBOARD_ATTR } from "../lib/dashboard/attrs";
import { dashboardHtml } from "../lib/dashboard/markup";
import { type DashboardRun, startDashboards } from "./dashboard-live";

/** Stands in for IntersectionObserver: everything is in view unless a test takes it out. */
class Viewport {
  static observers: Viewport[] = [];
  static outOfView = new Set<Element>();
  private readonly targets = new Set<Element>();

  constructor(private readonly callback: IntersectionObserverCallback) {
    Viewport.observers.push(this);
  }

  observe(target: Element) {
    this.targets.add(target);
    queueMicrotask(() => this.report(target));
  }

  unobserve() {}
  disconnect() {
    this.targets.clear();
  }

  private report(target: Element) {
    const entry = { target, isIntersecting: !Viewport.outOfView.has(target) };
    this.callback([entry as unknown as IntersectionObserverEntry], this as never);
  }

  static show(target: Element, inView: boolean) {
    if (inView) Viewport.outOfView.delete(target);
    else Viewport.outOfView.add(target);
    for (const observer of Viewport.observers) {
      if (observer.targets.has(target)) observer.report(target);
    }
  }
}

const ID = "ops-board";
const def = getDashboard(ID);
let runs: DashboardRun[] = [];

/** The element `selector` finds within `scope`; throws when it is missing. */
function find<T extends Element = HTMLElement>(scope: ParentNode, selector: string): T {
  const element = scope.querySelector<T>(selector);
  if (!element) throw new Error(`Nothing matches ${selector}`);
  return element;
}

const root = () => find(document, `[${DASHBOARD_ATTR.root}="${ID}"]`);
const kpiValue = (tile: string) =>
  root().querySelector(`[${DASHBOARD_ATTR.tile}="${tile}"] [${DASHBOARD_ATTR.value}]`)?.textContent;
const toggle = () => find<HTMLButtonElement>(root(), `[${DASHBOARD_ATTR.toggle}]`);
const liveCharts = () => root().querySelectorAll(`[${DASHBOARD_ATTR.live}]`).length;
const chartBoxes = () => root().querySelectorAll(`[${DASHBOARD_ATTR.chart}]`).length;

/** The headline values after `steps` readings, from the dashboard's own definition. */
function expectedValues(steps: number) {
  const random = createRandom(def.seed);
  let state = def.initial();
  for (let step = 0; step < steps; step++) state = def.advance(state, random);
  return Object.fromEntries(
    def.tiles(state).flatMap((tile) => (tile.kind === "stat" ? [[tile.id, tile.value]] : [])),
  );
}

function reducedMotion(reduce: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: reduce && query.includes("reduce"),
    media: query,
    addEventListener() {},
    removeEventListener() {},
  }));
}

/** Puts the dashboard on the page, starts the page script and waits for every live chart. */
async function livePage() {
  document.body.innerHTML = dashboardHtml(def);
  runs = await startDashboards(document);
  await vi.waitFor(() => expect(liveCharts()).toBe(chartBoxes()), { timeout: 5_000 });
}

beforeAll(async () => {
  await import("./demo-mount");
});

beforeEach(() => {
  vi.stubGlobal("IntersectionObserver", Viewport);
  reducedMotion(false);
});

afterEach(() => {
  for (const run of runs) run.destroy();
  runs = [];
  vi.useRealTimers();
  vi.unstubAllGlobals();
  Viewport.observers = [];
  Viewport.outOfView.clear();
  document.body.innerHTML = "";
  document.documentElement.className = "";
});

describe("a live dashboard", () => {
  it("mounts a live chart over every static drawing and shows its Pause button", async () => {
    await livePage();
    expect(liveCharts()).toBeGreaterThan(0);
    expect(toggle().hidden).toBe(false);
    expect(toggle().getAttribute("aria-pressed")).toBe("false");
  });

  it("steps its KPI cards through the fixture stream on its interval", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    await livePage();
    vi.advanceTimersByTime(def.intervalMs * 3);
    const expected = expectedValues(3);
    expect(kpiValue("requests")).toBe(expected.requests);
    expect(kpiValue("p95")).toBe(expected.p95);
    const delta = root().querySelector(
      `[${DASHBOARD_ATTR.tile}="errors"] [${DASHBOARD_ATTR.delta}]`,
    );
    expect(["good", "bad", "flat"]).toContain(delta?.getAttribute("data-tone"));
  });

  it("updates each live chart with the new reading instead of remounting it", async () => {
    await livePage();
    const box = find(root(), `[${DASHBOARD_ATTR.tile}="queue"] [${DASHBOARD_ATTR.chart}]`);
    const live = box.querySelector(".demo-live");
    const pathBefore = box.querySelector(".demo-live .oc-mark-area path")?.getAttribute("d");
    runs[0]?.step();
    await vi.waitFor(() =>
      expect(box.querySelector(".demo-live .oc-mark-area path")?.getAttribute("d")).not.toBe(
        pathBefore,
      ),
    );
    expect(box.querySelector(".demo-live")).toBe(live);
  });

  it("stops while paused and picks up where it left off on resume", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    await livePage();
    toggle().click();
    expect(toggle().getAttribute("aria-pressed")).toBe("true");
    const paused = kpiValue("requests");
    vi.advanceTimersByTime(def.intervalMs * 5);
    expect(kpiValue("requests")).toBe(paused);
    toggle().click();
    vi.advanceTimersByTime(def.intervalMs);
    expect(kpiValue("requests")).toBe(expectedValues(1).requests);
  });

  it("stops while scrolled out of view", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    await livePage();
    Viewport.show(root(), false);
    const before = kpiValue("requests");
    vi.advanceTimersByTime(def.intervalMs * 5);
    expect(kpiValue("requests")).toBe(before);
    Viewport.show(root(), true);
    vi.advanceTimersByTime(def.intervalMs);
    expect(kpiValue("requests")).toBe(expectedValues(1).requests);
  });

  it("starts paused when the reader prefers reduced motion", async () => {
    reducedMotion(true);
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    await livePage();
    expect(toggle().getAttribute("aria-pressed")).toBe("true");
    const before = kpiValue("requests");
    vi.advanceTimersByTime(def.intervalMs * 3);
    expect(kpiValue("requests")).toBe(before);
  });

  it("remounts its charts in the new theme at the current reading", async () => {
    await livePage();
    runs[0]?.step();
    const stepped = kpiValue("requests");
    const box = find(root(), `[${DASHBOARD_ATTR.tile}="queue"] [${DASHBOARD_ATTR.chart}]`);
    const lightChart = box.querySelector(".demo-live");
    document.documentElement.classList.add("dark");
    await vi.waitFor(() => {
      expect(box.querySelector(".demo-live")).not.toBe(lightChart);
      expect(liveCharts()).toBe(chartBoxes());
    });
    expect(lightChart?.isConnected).toBe(false);
    expect(kpiValue("requests")).toBe(stepped);
  });

  it("leaves a page without a dashboard alone", async () => {
    document.body.innerHTML = "<p>No dashboards here.</p>";
    expect(await startDashboards(document)).toEqual([]);
  });

  it("reports a dashboard the build named but no module defines, and starts the rest", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    document.body.innerHTML = `<div ${DASHBOARD_ATTR.root}="gone"></div>${dashboardHtml(def)}`;
    runs = await startDashboards(document);
    expect(runs).toHaveLength(1);
    expect(error).toHaveBeenCalledWith(
      expect.stringContaining('Dashboard "gone"'),
      expect.any(Error),
    );
  });
});
