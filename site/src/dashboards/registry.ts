/**
 * Finds the mock dashboards: every `*.dashboard.ts` module beside this one that
 * exports `dashboard`. Nothing lists them by hand. The glob is eager: the
 * Markdown fence reads it while the build renders content, when lazy module
 * loading is no longer available. The page script imports this module with
 * `import()` only on a page that shows a dashboard.
 */
import type { DashboardDef } from "./types";

/** Thrown when a fence or page names a dashboard no module defines. */
export class UnknownDashboardError extends Error {}

/** Thrown when a dashboard module's `id` differs from its file name, or it exports no `dashboard`. */
export class DashboardModuleError extends Error {}

// Only the `dashboard` export: importing whole modules eagerly would build
// namespace objects and pull a helper into the runtime chunk every page loads.
const dashboards = import.meta.glob<DashboardDef<unknown> | undefined>("./*.dashboard.ts", {
  eager: true,
  import: "dashboard",
});

const idOf = (path: string) => path.replace(/^\.\//, "").replace(/\.dashboard\.ts$/, "");

/** Every dashboard id, from the module file names. */
export const dashboardIds: readonly string[] = Object.keys(dashboards).map(idOf).sort();

/**
 * One dashboard by id.
 *
 * @throws {UnknownDashboardError} When no module is named for the id.
 * @throws {DashboardModuleError} When the module exports no `dashboard`, or one with another id.
 */
export function getDashboard(id: string): DashboardDef<unknown> {
  const path = `./${id}.dashboard.ts`;
  if (!(path in dashboards)) {
    throw new UnknownDashboardError(
      `No dashboard "${id}". Known dashboards: ${dashboardIds.join(", ")}. Add src/dashboards/${id}.dashboard.ts exporting \`dashboard\`.`,
    );
  }
  const dashboard = dashboards[path];
  if (!dashboard) {
    throw new DashboardModuleError(`src/dashboards/${id}.dashboard.ts exports no \`dashboard\`.`);
  }
  if (dashboard.id !== id) {
    throw new DashboardModuleError(
      `src/dashboards/${id}.dashboard.ts defines the dashboard "${dashboard.id}"; rename the file or the id so they match.`,
    );
  }
  return dashboard;
}
