/**
 * The attribute on a mock dashboard's outer element, holding its id. A module
 * of its own because scripts/dashboards.ts, which every page loads, needs only
 * this name: importing it from attrs.ts would bundle that whole object into
 * the page script, since the lazy dashboard runtime imports it from there.
 */
export const DASHBOARD_ROOT = "data-dashboard";
