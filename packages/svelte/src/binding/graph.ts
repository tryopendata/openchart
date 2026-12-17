/**
 * The graph family for the mount binding, shared by `<Graph>` and `useGraph`.
 *
 * Graph dimensions are spec-derived structure: 2D and 3D are different renderers chosen at
 * creation, so a dimension change is checked and then recreates. The tooltip formatter is
 * a callback, so swapping it never recreates; only turning the tooltip on or off does.
 */

import type { GraphSpec } from '@opendata-ai/openchart-core';
import { compileGraph, MAX_3D_NODES } from '@opendata-ai/openchart-engine';
import {
  createGraph,
  type GraphInstance,
  type GraphMountOptions,
  type GraphTooltipFormatter,
  type MountFamily,
} from '@opendata-ai/openchart-vanilla';
import { type DiagnosticHandlers, diagnosticSinks } from './diagnostics.js';
import { PREFLIGHT_OPTIONS } from './preflight.js';

/** Options a graph reads only at creation; changing one recreates it. */
export interface GraphStructure {
  tooltip: boolean;
  legend: NonNullable<GraphMountOptions['legend']>;
  fitOnLoad?: boolean;
  autoResize?: boolean;
}

/** Every callback a graph mount forwards, read at call time. */
export type GraphCallbacks = DiagnosticHandlers & {
  tooltipFormatter?: GraphTooltipFormatter;
  onNodeClick?: GraphMountOptions['onNodeClick'];
  onNodeDoubleClick?: GraphMountOptions['onNodeDoubleClick'];
  onNodeHover?: GraphMountOptions['onNodeHover'];
  onEdgeHover?: GraphMountOptions['onEdgeHover'];
  onSelectionChange?: GraphMountOptions['onSelectionChange'];
  onLegendHover?: GraphMountOptions['onLegendHover'];
  onLegendToggle?: GraphMountOptions['onLegendToggle'];
  onHighlightChange?: GraphMountOptions['onHighlightChange'];
  onCameraChange?: GraphMountOptions['onCameraChange'];
};

/** The tooltip and legend props as `<Graph>` and `useGraph` accept them. */
export interface GraphDisplayOptions {
  tooltip?: GraphMountOptions['tooltip'];
  legend?: GraphMountOptions['legend'];
  fitOnLoad?: boolean;
  autoResize?: boolean;
}

const CALLBACK_KEYS = [
  'onNodeClick',
  'onNodeDoubleClick',
  'onNodeHover',
  'onEdgeHover',
  'onSelectionChange',
  'onLegendHover',
  'onLegendToggle',
  'onHighlightChange',
  'onCameraChange',
] as const;

/**
 * Checks a graph draft with the graph compiler before a structural replacement.
 *
 * @throws The compiler's `Invalid spec:` error for an unusable draft.
 */
export function preflightGraph(spec: unknown): void {
  compileGraph(spec, PREFLIGHT_OPTIONS);
}

/**
 * Reads the renderer dimensions from a draft that may not be a valid spec. `dimensions: 3`
 * above `MAX_3D_NODES` renders in 2D, as the graph compiler decides, so crossing the limit
 * either way swaps the renderer. Any other value passes through for the preflight to judge.
 */
export function graphDimensions(spec: unknown): unknown {
  if (!spec || typeof spec !== 'object') return undefined;
  const { dimensions, nodes } = spec as { dimensions?: unknown; nodes?: unknown };
  if (dimensions !== 3) return dimensions ?? 2;
  return Array.isArray(nodes) && nodes.length > MAX_3D_NODES ? 2 : 3;
}

/** The creation-only part of the display options, compared by content. */
export function graphStructure(options: GraphDisplayOptions): GraphStructure {
  const { tooltip, legend, fitOnLoad, autoResize } = options;
  return { tooltip: tooltip !== false, legend: legend ?? true, fitOnLoad, autoResize };
}

/** The tooltip formatter inside a tooltip prop, if any. */
export function tooltipFormatterOf(tooltip: GraphMountOptions['tooltip']) {
  return tooltip && typeof tooltip === 'object' ? tooltip.formatter : undefined;
}

/**
 * Builds the graph family. A recreation that changes dimensions plays the new renderer's
 * entrance; any other recreation skips an entrance the old graph already played.
 *
 * @param initialZoom - Read once per creation, like the vanilla option.
 */
export function graphFamily(
  latest: () => Partial<GraphCallbacks>,
  host: () => HTMLElement,
  initialZoom: () => number | undefined,
): MountFamily<GraphInstance, GraphSpec, object, GraphStructure, GraphCallbacks> {
  let createdDimensions: unknown;
  const formatter: GraphTooltipFormatter = (item, defaults) => {
    const format = latest().tooltipFormatter;
    return format ? format(item, defaults) : defaults;
  };
  return {
    validate: preflightGraph,
    structureOf: graphDimensions,
    create(m) {
      const dimensions = graphDimensions(m.spec);
      const sameRenderer = createdDimensions === undefined || createdDimensions === dimensions;
      const handlers = Object.fromEntries(CALLBACK_KEYS.map((key) => [key, m.callback(key)]));
      const graph = createGraph(host(), m.spec, {
        ...m.appearance,
        ...handlers,
        ...diagnosticSinks(latest),
        tooltip: m.structure?.tooltip ? { formatter } : false,
        legend: m.structure?.legend,
        fitOnLoad: m.structure?.fitOnLoad,
        autoResize: m.structure?.autoResize ?? true,
        initialZoom: initialZoom(),
        suppressEntrance: m.suppressEntrance && sameRenderer,
      });
      createdDimensions = dimensions;
      return graph;
    },
  };
}
