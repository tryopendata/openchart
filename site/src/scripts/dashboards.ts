/**
 * The entry for mock dashboards: on a page that shows one, loads the
 * dashboard runtime (dashboard-live.ts) and starts it. Every other page pays
 * only this check. It rides in BaseLayout's page script rather than a script
 * of DocsLayout's own: a second entry that reaches demo-mount makes the bundler
 * split the modules they share into extra chunks the landing page then loads.
 */
import { DASHBOARD_ROOT } from "../lib/dashboard/root-attr";

if (document.querySelector(`[${DASHBOARD_ROOT}]`)) {
  // Kept short: every page carries this code. A dashboard that can't start keeps its static first state.
  import("./dashboard-live")
    .then((live) => live.startDashboards(document))
    .catch((error: unknown) => console.error("Dashboards failed to start.", error));
}
