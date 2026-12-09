/**
 * Runs the mock dashboards the build wrote (lib/dashboard/markup.ts). Each
 * dashboard mounts its live charts as it nears the viewport, then steps its
 * fixture stream every `intervalMs` while it is on screen, the tab is visible
 * and the reader hasn't paused it: the new state's tiles replace the KPI text
 * and go to each chart's `update`, so the library's update transitions play.
 * Under reduced motion a dashboard starts paused. A theme change remounts the
 * charts at the current state. dashboards.ts loads this module only on a page
 * with a dashboard.
 */
import { createRandom } from "../dashboards/fixture";
import { getDashboard } from "../dashboards/registry";
import type { DashboardDef, DashboardTile } from "../dashboards/types";
import { DASHBOARD_ATTR } from "../lib/dashboard/attrs";
import type { DemoMount } from "./demo-mount";

type DemoMounter = typeof import("./demo-mount");

/** Mount the charts this far ahead of the viewport, as demos.ts does for figures. */
const LEAD_PX = 400;

/** One tile's elements and its live chart. */
type TilePart = {
  tile: HTMLElement;
  chart: HTMLElement;
  value: HTMLElement | null;
  delta: HTMLElement | null;
  live: DemoMount | null;
};

/** The spec a tile's chart draws. */
const chartSpec = (tile: DashboardTile) => (tile.kind === "stat" ? tile.spark : tile.spec);

const isDark = (doc: Document) => doc.documentElement.classList.contains("dark");

/** A running dashboard, for tests and teardown. */
export type DashboardRun = {
  /** Adds the next fixture reading and redraws every tile. */
  step(): void;
  /** True while the fixture stream is paused by the reader (or reduced motion). */
  paused(): boolean;
  destroy(): void;
};

/** Finds each tile's elements in the dashboard, in the dashboard's tile order. */
function tileParts(root: HTMLElement, tiles: readonly DashboardTile[]): TilePart[] {
  return tiles.map((tile) => {
    const element = root.querySelector<HTMLElement>(`[${DASHBOARD_ATTR.tile}="${tile.id}"]`);
    const chart = element?.querySelector<HTMLElement>(`[${DASHBOARD_ATTR.chart}]`);
    if (!element || !chart) {
      throw new Error(
        `Dashboard "${root.getAttribute(DASHBOARD_ATTR.root)}" has no tile "${tile.id}" in its markup.`,
      );
    }
    return {
      tile: element,
      chart,
      value: element.querySelector(`[${DASHBOARD_ATTR.value}]`),
      delta: element.querySelector(`[${DASHBOARD_ATTR.delta}]`),
      live: null,
    };
  });
}

/** Writes a KPI card's new value and delta chip. */
function writeStat(part: TilePart, tile: DashboardTile): void {
  if (tile.kind !== "stat") return;
  if (part.value) part.value.textContent = tile.value;
  if (part.delta) {
    part.delta.textContent = tile.delta.text;
    part.delta.setAttribute("data-tone", tile.delta.tone);
  }
}

/**
 * Starts one dashboard: wires its Pause button, mounts its charts when it
 * nears the viewport and steps it while it is on screen.
 *
 * @throws {UnknownDashboardError} When the markup names a dashboard no module defines.
 */
export function startDashboard(root: HTMLElement, mounter: DemoMounter): DashboardRun {
  const doc = root.ownerDocument;
  const view = doc.defaultView;
  const def: DashboardDef<unknown> = getDashboard(root.getAttribute(DASHBOARD_ATTR.root) ?? "");
  const random = createRandom(def.seed);
  let state = def.initial();
  let tiles = def.tiles(state);
  const parts = tileParts(root, tiles);
  const toggle = root.querySelector<HTMLButtonElement>(`[${DASHBOARD_ATTR.toggle}]`);
  const reduce = view?.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  let paused = reduce;
  let onScreen = false;
  let mounted = false;
  let timer: ReturnType<typeof setInterval> | undefined;

  function mountCharts(entrance: boolean) {
    parts.forEach((part, index) => {
      const tile = tiles[index];
      if (!tile) return;
      try {
        part.live = mounter.mountDemo(part.chart, chartSpec(tile), { dark: isDark(doc), entrance });
        part.chart.setAttribute(DASHBOARD_ATTR.live, "");
      } catch (error) {
        // The tile keeps its static drawing; the rest of the dashboard runs on.
        console.error(`Dashboard "${def.id}": tile "${tile.id}" could not mount.`, error);
      }
    });
    mounted = true;
  }

  function unmountCharts() {
    for (const part of parts) {
      part.live?.destroy();
      part.live = null;
      part.chart.removeAttribute(DASHBOARD_ATTR.live);
    }
    mounted = false;
  }

  function step() {
    state = def.advance(state, random);
    tiles = def.tiles(state);
    parts.forEach((part, index) => {
      const tile = tiles[index];
      if (!tile) return;
      writeStat(part, tile);
      part.live?.update?.(chartSpec(tile));
    });
  }

  /** Runs the stream only while the reader can see it move. */
  function schedule() {
    const run = mounted && onScreen && !paused && doc.visibilityState === "visible";
    if (run && timer === undefined) timer = setInterval(step, def.intervalMs);
    if (!run && timer !== undefined) {
      clearInterval(timer);
      timer = undefined;
    }
  }

  if (toggle) {
    toggle.setAttribute("aria-pressed", String(paused));
    toggle.hidden = false;
    toggle.addEventListener("click", () => {
      paused = !paused;
      toggle.setAttribute("aria-pressed", String(paused));
      schedule();
    });
  }

  const near = new IntersectionObserver(
    (entries) => {
      if (!entries.some((entry) => entry.isIntersecting) || mounted) return;
      mountCharts(true);
      schedule();
    },
    { rootMargin: `${LEAD_PX}px 0px` },
  );
  const seen = new IntersectionObserver((entries) => {
    onScreen = entries.some((entry) => entry.isIntersecting);
    schedule();
  });
  near.observe(root);
  seen.observe(root);
  doc.addEventListener("visibilitychange", schedule);

  const theme = new MutationObserver(() => {
    if (!mounted) return;
    unmountCharts();
    mountCharts(false);
  });
  theme.observe(doc.documentElement, { attributes: true, attributeFilter: ["class"] });

  return {
    step,
    paused: () => paused,
    destroy() {
      near.disconnect();
      seen.disconnect();
      theme.disconnect();
      doc.removeEventListener("visibilitychange", schedule);
      if (timer !== undefined) clearInterval(timer);
      unmountCharts();
    },
  };
}

/** Starts every dashboard on the page; one that fails is reported and left static. */
export async function startDashboards(doc: Document): Promise<DashboardRun[]> {
  const roots = [...doc.querySelectorAll<HTMLElement>(`[${DASHBOARD_ATTR.root}]`)];
  if (roots.length === 0) return [];
  const mounter = await import("./demo-mount");
  return roots.flatMap((root) => {
    try {
      return [startDashboard(root, mounter)];
    } catch (error) {
      console.error(
        `Dashboard "${root.getAttribute(DASHBOARD_ATTR.root)}" could not start.`,
        error,
      );
      return [];
    }
  });
}
