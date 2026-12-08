/**
 * The playground's one-click templates: a few small registry demos, one per
 * kind, read at build time and embedded in the page.
 */
import { demoSpec, getDemo } from "../demos/registry";
import type { Template } from "../scripts/playground/types";

/**
 * Registry demo ids offered as templates, in display order. The first is the
 * line chart a first visit opens with. Each spec stays under 20 KB of JSON so
 * the page that embeds them stays light.
 */
export const TEMPLATE_IDS: readonly string[] = [
  "change-over-time/line-basic",
  "comparison/grouped-columns",
  "correlation/scatter-basic",
  "tables/basic",
  "maps/tile-basic",
  "flow/sankey-budget",
  "flow/graph-basic",
  "blog/state-population-race",
];

/**
 * The templates with their spec text.
 *
 * @throws {UnknownDemoError} When an id is not in the registry.
 */
export function playgroundTemplates(): Template[] {
  return TEMPLATE_IDS.map((id) => ({
    id,
    title: getDemo(id).title,
    text: JSON.stringify(demoSpec(id), null, 2),
  }));
}
