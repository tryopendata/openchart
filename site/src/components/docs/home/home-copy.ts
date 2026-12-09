/**
 * The docs home's own words and choices, apart from the page lists it derives
 * from the collections: each area's one-line summary, the question each
 * Visualizations section answers and the demo whose chart stands for it, each
 * Building blocks section's gloss, and the pages the lead spec's
 * blocks link to. Keyed by the ids in `docsAreas`, so a new area or section
 * fails the type check here until it has its line.
 */
import type { docsAreas, VisualizationSectionId } from "../../../config";
import type { AreaId } from "../../../lib/docs-types";

type SectionsOf<Area extends AreaId> = Extract<
  (typeof docsAreas)[number],
  { id: Area }
>["sections"][number]["id"];

/** One line under each area's heading, and in the row of areas under the lead figure. */
export const areaSummaries: Record<AreaId, string> = {
  guides: "Install it, wire it to your framework, or hand it to a coding agent.",
  visualizations: "Charts, maps and tables, filed by the question each one answers.",
  "building-blocks": "The parts of a spec that most charts share, from encodings to export.",
  reference: "Every field, prop, method and token, for when you know what you need.",
};

/** A Visualizations section on the docs home. */
export type VisualizationCell = {
  /** The reader's question the section's charts answer. */
  readonly question: string;
  /** The registered demo whose chart the cell shows as a tile specimen. */
  readonly demo: string;
  /** Keep the chart's key on the specimen, where color carries what it shows. */
  readonly keepKey?: boolean;
};

export const visualizationCells: Record<VisualizationSectionId, VisualizationCell> = {
  comparison: { question: "Which is bigger, and by how much?", demo: "comparison/bar-sorted" },
  "change-over-time": {
    question: "How did it move, and when?",
    demo: "change-over-time/line-series",
  },
  "part-to-whole": {
    question: "What is it made of?",
    demo: "gallery/energy-sources-donut",
    keepKey: true,
  },
  distribution: {
    question: "How are the values spread?",
    demo: "gallery/unemployment-beeswarm",
    keepKey: true,
  },
  correlation: { question: "Do two measures move together?", demo: "correlation/scatter-color" },
  flow: { question: "Where does it go?", demo: "flow/sankey-budget" },
  maps: { question: "Where is it?", demo: "gallery/unemployment-choropleth", keepKey: true },
  tables: { question: "What are the exact values?", demo: "tables/sparkline-columns" },
  composition: {
    question: "How do several views fit on one page?",
    demo: "composition/layer-dual-axis",
  },
};

/** What each Building blocks section covers, in a few words. */
export const blockGlosses: Record<SectionsOf<"building-blocks">, string> = {
  "the-spec": "Data, marks, encodings and scales.",
  framing: "Headline, source, labels and annotations.",
  style: "Color, themes, presets and dark mode.",
  behavior: "Motion, interaction and responsive layout.",
  output: "Accessibility, export and canvas.",
};

/** The lead spec's blocks: runs of its top-level keys, and the docs page id each links to. */
export const leadSpecBlocks: readonly { keys: readonly string[]; page: string }[] = [
  { keys: ["mark", "data"], page: "the-spec/anatomy" },
  { keys: ["encoding"], page: "the-spec/encoding" },
  { keys: ["chrome"], page: "framing/chrome" },
  { keys: ["annotations"], page: "framing/annotations" },
];

/** The demo the lead figure draws and prints. */
export const LEAD_DEMO = "docs-home/lead";
