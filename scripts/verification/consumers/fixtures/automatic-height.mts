/**
 * OpenStudio's automatic-height caller (packages/core/src/render-report/automatic-height.ts
 * in that repository, pinned to OpenChart 9.18.1), kept as written: it imports
 * facetMinHeight and legendGap from the engine root to size a width-only export.
 * The chart's spec-level theme is the one input, so the same caller can size it
 * at the default tick size and under a publisher theme.
 * Runs under Node's type stripping and type-checks as a NodeNext project.
 */
import type { ChartLayout, ThemeConfig } from '@opendata-ai/openchart-core';
import { compileChart, facetMinHeight, legendGap } from '@opendata-ai/openchart-engine';

const PLOT_HEIGHT = 400;

function nextHeight(layout: ChartLayout, width: number): number {
  const { chrome, metrics, facet } = layout;
  let reserved = chrome.topHeight + chrome.bottomHeight;
  for (const legend of layout.legends ?? [layout.legend]) {
    if (legend?.position !== 'top') continue;
    const occupiesSpace =
      legend.type === 'continuous' || legend.type === 'size'
        ? legend.bounds.height > 0
        : 'entries' in legend && legend.entries.length > 0;
    if (occupiesSpace) reserved += legend.bounds.height + legendGap(width);
  }
  if (facet)
    reserved += Math.max(0, facetMinHeight(facet.panels.length, facet.columns) - (PLOT_HEIGHT - reserved));
  if (chrome.grownHeight !== undefined) reserved += (chrome.noteBandHeight ?? 0) - chrome.grownHeight;
  return PLOT_HEIGHT + Math.max(0, reserved + (metrics?.height ?? 0));
}

function automaticHeight(width: number, compile: (height: number) => ChartLayout): number {
  const first = nextHeight(compile(PLOT_HEIGHT), width);
  return first === PLOT_HEIGHT ? first : nextHeight(compile(first), width);
}

const facetedSpec = {
  mark: 'bar',
  chrome: { title: 'Four panels in two columns' },
  data: ['A', 'B', 'C', 'D'].flatMap((panel) => [
    { panel, group: 'x', value: 3 },
    { panel, group: 'y', value: 5 },
  ]),
  encoding: {
    facet: { field: 'panel', type: 'nominal', columns: 2 },
    x: { field: 'group', type: 'nominal' },
    y: { field: 'value', type: 'quantitative' },
    color: { field: 'group', type: 'nominal' },
  },
};

export default function automaticHeightCaller(theme?: ThemeConfig) {
  const spec = theme ? { ...facetedSpec, theme } : facetedSpec;
  const compileAt = (height: number) => compileChart(spec, { width: 680, height });
  return {
    facetMinHeight: facetMinHeight(4, 2),
    legendGap: [legendGap(320), legendGap(680)],
    facetPanels: compileAt(PLOT_HEIGHT).facet?.panels.length,
    automaticHeight: automaticHeight(680, compileAt),
  };
}
