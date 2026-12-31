/** Fixture-specific exceptions and the reasons they apply to v8 migration comparisons. */
import type { GEOMETRY_CATEGORIES } from './parity-signature';

export type Category = (typeof GEOMETRY_CATEGORIES)[number];
/** Plot shrink from a taller reserved note band moves everything below the chrome. */
const NOTE_BAND: Category[] = ['area', 'chrome', 'axes', 'marks', 'annotations', 'notes'];
const NUMBERING = 'D14 source-order note numbering (RFC section 4 "Numbering (v9, D14)")';
const WRAPPED =
  'D14 wrapped rich-text notes: the subtitle gets its own note line, and the reserved ' +
  'note band (8.11 stabilization) grows, shrinking the plot (RFC section 4 "Note content")';
const PLAN_HEIGHT =
  'v9 layout plan sizes y ticks against the final plot height (v8 left the subtract-mode ' +
  'note band out and picked ticks for a taller plot: 8 ticks 16px apart at 130px) ' +
  '(RFC section 7: layout is not promised pixel-identical)';
const CURVE_TAIL =
  'curve connectors are shaped to the data point and shortened along their end tangent, ' +
  'so the tail aims at the marker (v8 shortened along the chord)';
const PLACEMENT =
  'D14 placement order and connector-crossing scoring (RFC section 4 "Placement order ' +
  'and scoring (v9, D14)")';

/**
 * Specs whose geometry moves under v9 because of a D14 heuristic (RFC section 2
 * D14; section 9 phase 5 "D14 retunes"), with the categories allowed to move.
 * Keyed by fixture name; applies to both widths.
 */
export const GEOMETRY_ALLOWLIST: Record<string, { d14: string; categories: Category[] }> = {
  '../gallery/charts-scatter-distribution.stories.tsx.bubbleSpec': {
    d14: NUMBERING,
    categories: ['notes'],
  },
  '../gallery/charts-scatter-distribution.stories.tsx.colorScatterSpec': {
    d14: NUMBERING,
    categories: ['notes'],
  },
  // v9 also emits display lines for one-line notes (wrapped notes).
  '../gallery/charts-scatter-distribution.stories.tsx.trendScatterSpec': {
    d14: `${NUMBERING}; ${WRAPPED}`,
    categories: ['notes'],
  },
  '../gallery/features-annotations.stories.tsx.textAnnotationSpec': {
    d14: WRAPPED,
    categories: NOTE_BAND,
  },
  '../gallery/features-annotations.stories.tsx.ledeSpec': { d14: WRAPPED, categories: NOTE_BAND },
  // At 1280 the new candidate scoring also demotes "Straight, no arrow" to a note.
  '../gallery/features-annotations.stories.tsx.connectorsSpec': {
    d14: `${WRAPPED}; ${PLACEMENT}`,
    categories: NOTE_BAND,
  },
  '../gallery/features-annotations.stories.tsx.thinningSpec': {
    d14: `${NUMBERING}; ${PLACEMENT}`,
    categories: ['annotations', 'notes'],
  },
  '../gallery/features-annotations.stories.tsx.richTextSpec': {
    d14: CURVE_TAIL,
    categories: ['annotations'],
  },
  '../gallery/showcase.stories.tsx.scatterSpec': {
    d14: CURVE_TAIL,
    categories: ['annotations'],
  },
  '../testing/fixtures-lines.stories.tsx.lineSpec': {
    d14: PLAN_HEIGHT,
    categories: ['axes'],
  },
  '../testing/fixtures-bars.stories.tsx.tempSpec': {
    d14: PLACEMENT,
    categories: ['annotations'],
  },
};

const RETIRED_LABELS =
  'RFC 8.1 "End-of-line labels": v9 retires per-mark line-end labels and migration ' +
  'rewrites them to a label-only endpoint column, which has no per-label font settings ' +
  'and reserves its own column beside the plot';
const STACKED_BAND_LABELS =
  'Stacked areas label their bands at the last x by default (v8 used a legend); the ' +
  'label column takes room beside the plot. endpointLabels: false restores the legend';

const SANKEY_ON_FLOW =
  'v9 sankey phone layout (CHANGELOG Unreleased): when outside label gutters would leave ' +
  'the flow under half the width, labels move onto the flow with a halo, the nodes take ' +
  'the full width, and each value sits on its own line (so interior values v8 dropped ' +
  'for want of room now show, and a column too crowded for value lines drops them)';

/**
 * The allowlist entry for a sankey whose labels move onto the flow at 390px:
 * every node label gains a halo, the listed marks gain or lose their value, and labels and
 * marks move. 1280px is unaffected and still has to match v8 exactly.
 */
function sankeyOnFlow(markCount: number, marksChangingValue: number[]) {
  return {
    reason: SANKEY_ON_FLOW,
    style: [
      ...Array.from({ length: markCount }, (_, i) => `marks.${i}.label.halo`),
      ...marksChangingValue.map((i) => `marks.${i}.valueLabel`),
    ],
    geometry: ['labels', 'marks'] as Category[],
  };
}

/**
 * Specs whose STYLE differs from v8 because a documented migration rewrite has
 * no style-preserving v9 equivalent. Keyed by fixture name; applies to both
 * widths. `style` lists flattened style path prefixes that may differ (exact
 * path or a `prefix.` descendant); `geometry` lists categories that may move.
 * Every listed prefix and category must differ at some width.
 */
export const STYLE_ALLOWLIST: Record<
  string,
  { reason: string; style: string[]; geometry: Category[] }
> = {
  '../gallery/features-data-encoding.stories.tsx.dashEncodingSpec': {
    reason: RETIRED_LABELS,
    style: ['endpointLabels', 'marks.0.label', 'marks.1.label', 'marks.2.label'],
    geometry: ['area', 'axes', 'marks', 'labels', 'endpointLabels'],
  },
  '../gallery/features-data-encoding.stories.tsx.rowFacetSpec': {
    reason:
      'Facet panels share one color scale: v8 rebuilt it per panel, so the all-Red 2024-25 panel drew its bars in the first (blue) range color.',
    style: [
      'marks.4.fill',
      'marks.5.fill',
      'marks.6.fill',
      'marks.7.fill',
      'marks.facet[2024-25].0.fill',
      'marks.facet[2024-25].1.fill',
      'marks.facet[2024-25].2.fill',
      'marks.facet[2024-25].3.fill',
    ],
    geometry: [],
  },
  '../gallery/dashboards.layouts.tsx.funnelSankeySpec': sankeyOnFlow(9, [1, 2, 3, 4, 5, 6]),
  '../gallery/sankey-tilemaps.stories.tsx.userJourneySpec': sankeyOnFlow(9, [1, 2, 3, 4, 5, 6]),
  '../gallery/sankey-tilemaps.stories.tsx.budgetSpec': sankeyOnFlow(10, []),
  '../gallery/sankey-tilemaps.stories.tsx.energyFlowSpec': sankeyOnFlow(14, [6, 7, 8]),
  // Too crowded for value lines at 390px: every edge value drops (v8 already dropped 6 to 8).
  '../gallery/sankey-tilemaps.stories.tsx.linkStyleSpec': sankeyOnFlow(
    14,
    [0, 1, 2, 3, 4, 5, 9, 10, 11, 12, 13],
  ),
  '../gallery/showcase.stories.tsx.sankeySpec': sankeyOnFlow(14, [6, 7, 8]),
  '../testing/fixtures-misc.stories.tsx.energyFlowSpec': sankeyOnFlow(14, [6, 7, 8]),
  '../testing/fixtures-misc.stories.tsx.compactSpec': sankeyOnFlow(14, [6, 7, 8]),
  '../gallery/charts-line-area.stories.tsx.stackedAreaSpec': {
    reason: STACKED_BAND_LABELS,
    style: ['endpointLabels'],
    geometry: ['area', 'axes', 'endpointLabels', 'marks'],
  },
  '../gallery/showcase.stories.tsx.stackedAreaSpec': {
    reason: STACKED_BAND_LABELS,
    style: ['endpointLabels', 'legends'],
    geometry: ['annotations', 'area', 'axes', 'endpointLabels', 'legend', 'marks'],
  },
  '../testing/fixtures-lines.stories.tsx.multiSeriesAreaOverlapSpec': {
    reason:
      'Overlapping areas with 3+ series and no highlight draw lines only: the per-series ' +
      'gradient fills that muddied each other are gone (markDef.fillOpacity restores a fill)',
    style: [0, 1, 2, 3].flatMap((i) => [`marks.${i}.fill`, `marks.${i}.fillOpacity`]),
    geometry: [],
  },
};
/**
 * Style paths allowed to differ in every fixture, each with its reason. Endpoint
 * markers are centered on the line's last point (where hover dots, the
 * crosshair and annotation anchors sit) instead of offset by their radius, so
 * their fill must be opaque to cover the line end.
 */
export const CORPUS_STYLE_CHANGES: Array<{
  pattern: RegExp;
  reason: string;
  /** Allow only values v8 left unset. */
  added?: boolean;
}> = [
  {
    pattern: /^marks\..+\.series$/,
    reason: 'every mark a color field groups names its series, not only bars, slices and trends',
    added: true,
  },
  {
    pattern: /^endpointLabels\.(entries|leading)\.\d+\.marker\.fill$/,
    reason: 'endpoint markers center on the data point with an opaque knockout fill',
  },
];
