/**
 * The `json dashboard` fence: repo Markdown embeds a mock dashboard by naming
 * it, as `{ "dashboard": "saas-overview" }`. A Shiki transformer marks the
 * fence's `<pre>` (Shiki drops the info string before hast plugins run), and a
 * hast plugin replaces the block with the dashboard figure from markup.ts. On
 * GitHub the fence reads as a short JSON block naming the dashboard.
 */
import type { SatteriProcessorOptions } from "@astrojs/markdown-satteri";
import type { ShikiConfig } from "astro";
import { getDashboard } from "../../dashboards/registry";
import { dashboardHtml } from "./markup";

type HastPlugin = Extract<
  NonNullable<SatteriProcessorOptions["hastPlugins"]>[number],
  { name: string }
>;
type ShikiTransformer = NonNullable<ShikiConfig["transformers"]>[number];

/** Thrown when a `json dashboard` fence cannot become a dashboard. The message names the page. */
export class DashboardFenceError extends Error {}

/** On the `<pre>` of a dashboard fence. */
const MARK = "data-dashboard-fence";

/** Marks a json fence whose info string has the bare `dashboard` token. */
export const dashboardFenceMeta: ShikiTransformer = {
  name: "dashboard-fence-meta",
  pre(node) {
    const raw = (this.options.meta as { __raw?: string } | undefined)?.__raw ?? "";
    if (this.options.lang === "json" && /(^|\s)dashboard(\s|$)/.test(raw))
      node.properties[MARK] = "";
  },
};

/**
 * The dashboard id the fence body names.
 *
 * @throws {DashboardFenceError} When the body is not `{ "dashboard": "<id>" }`.
 */
export function fenceDashboardId(body: string, location: string): string {
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new DashboardFenceError(`Dashboard fence ${location} is not valid JSON: ${reason}`, {
      cause: error,
    });
  }
  const id = (parsed as { dashboard?: unknown } | null)?.dashboard;
  if (typeof id !== "string" || id === "") {
    throw new DashboardFenceError(
      `Dashboard fence ${location} must hold { "dashboard": "<id>" }, naming a module in src/dashboards/.`,
    );
  }
  return id;
}

/** Replaces each `json dashboard` code block with the dashboard figure. */
export function dashboardFence(): HastPlugin {
  return {
    name: "dashboard-fence",
    element: {
      filter: ["pre"],
      visit(node, ctx) {
        if (!(MARK in (node.properties as Record<string, unknown>))) return;
        const location = ctx.fileURL ? `in ${ctx.fileURL.pathname}` : "in a Markdown page";
        const id = fenceDashboardId(ctx.textContent(node).trim(), location);
        try {
          const html = dashboardHtml(getDashboard(id));
          return { type: "raw", value: html };
        } catch (error) {
          const reason = error instanceof Error ? error.message : String(error);
          throw new DashboardFenceError(`Dashboard fence ${location}: ${reason}`, {
            cause: error,
          });
        }
      },
    },
  } as HastPlugin;
}
