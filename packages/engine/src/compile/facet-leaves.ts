/** The marks one faceted figure draws in each panel, from a single chart or several layers. */
import type {
  ChartLayout,
  FacetPanelLayout,
  Mark,
  ResolvedAnimation,
  ResolvedTheme,
} from '@opendata-ai/openchart-core';
import { assignAnimationIndices } from '../charts/post-process';
import type { NormalizedChartSpec } from '../compiler/types';
import type { ResolvedScales } from '../layout/scales';
import { computeTooltipDescriptors } from '../tooltips/compute';
import { applyFillPatterns } from './fill-patterns';
import type { InternalCompileOptions } from './internal-options';
import { appendLayerMarks } from './layer-marks';

/** One mark layer of a faceted figure. The first leaf also owns the axes and annotations. */
export interface FacetLeaf {
  /** The complete chart without its facet channel, including rows hidden from drawing. */
  chartSpec: NormalizedChartSpec;
  theme: ResolvedTheme;
  /** Carries the leaf's own warning scope. */
  options: InternalCompileOptions;
  /** The figure's color mapping, when panels share it. */
  colorScale?: ResolvedScales['color'];
  /** The rows and pinned scale domains this leaf draws in one panel. */
  panelSpec: (key: string) => NormalizedChartSpec;
}

/** Every leaf of a faceted layer, in authored order. */
export interface FacetLayer {
  leaves: FacetLeaf[];
  /** Panel keys in the order they first appear across the leaves' visible rows. */
  keys: string[];
  /** Authored leaf indexes from bottom to top. */
  paintOrder: number[];
}

/**
 * Build the panel lists and the figure list from the same marks, so a reader reaches exactly
 * what the panels draw. `drawn` holds each panel's marks by authored leaf. A single chart keeps
 * its own mark keys.
 */
export function assemblePanels(
  leaves: FacetLeaf[],
  paintOrder: number[],
  panels: FacetPanelLayout[],
  drawn: Mark[][][],
  animation: ResolvedAnimation | undefined,
): Pick<ChartLayout, 'marks' | 'tooltipDescriptors'> {
  // Patterns and entrance order cover every panel at once, so a series looks the same in each.
  for (const [index, { chartSpec, theme }] of leaves.entries()) {
    const marks = drawn.flatMap((panel) => panel[index]);
    applyFillPatterns(marks, chartSpec.markDef, theme);
    assignAnimationIndices(marks, animation);
  }
  const figure: Mark[] = [];
  const tooltipDescriptors: ChartLayout['tooltipDescriptors'] = new Map();
  for (const [position, panel] of panels.entries()) {
    const start = figure.length;
    for (const index of paintOrder) {
      const { chartSpec, theme } = leaves[index];
      const marks = drawn[position][index];
      const tooltips = computeTooltipDescriptors(chartSpec, marks, theme.locale);
      const source = { marks, tooltipDescriptors: tooltips };
      const layer = leaves.length > 1 ? index : undefined;
      appendLayerMarks(source, layer, figure, tooltipDescriptors, panel.key);
    }
    panel.marks = figure.slice(start);
  }
  return { marks: figure, tooltipDescriptors };
}
