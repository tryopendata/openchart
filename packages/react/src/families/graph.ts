/**
 * The graph family for the shared binding. Dimensions come from the spec, so a 2D to 3D
 * change is checked like any structural replacement before the old renderer goes.
 */
import type { GraphSpec } from '@opendata-ai/openchart-core';
import { compileGraph, MAX_3D_NODES } from '@opendata-ai/openchart-engine';
import {
  createGraph,
  type GraphCamera,
  type GraphInstance,
  type GraphMountOptions,
  type GraphTooltipFormatter,
  type MountFamily,
} from '@opendata-ai/openchart-vanilla';
import { type DiagnosticCallbacks, diagnosticSinks } from '../binding/diagnostics';
import { PREFLIGHT } from '../binding/preflight';

/** Creation-only options. Changing one recreates the graph without replaying its entrance. */
export interface GraphStructure {
  tooltip: boolean;
  legend: GraphMountOptions['legend'];
  fitOnLoad?: boolean;
}

/** Callbacks the binding keeps current, including the tooltip formatter. */
export type GraphCallbacks = DiagnosticCallbacks & {
  onNodeClick?: (node: Record<string, unknown>) => void;
  onNodeDoubleClick?: (node: Record<string, unknown>) => void;
  onNodeHover?: (node: Record<string, unknown> | null) => void;
  onEdgeHover?: (edge: Record<string, unknown> | null) => void;
  onSelectionChange?: (nodeIds: string[]) => void;
  onLegendHover?: (entry: { field: string; value: string } | null) => void;
  onLegendToggle?: (activeValues: string[]) => void;
  onHighlightChange?: (nodeIds: string[] | null) => void;
  onCameraChange?: (camera: GraphCamera) => void;
  tooltipFormatter?: GraphTooltipFormatter;
};

const HANDLERS = [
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
 * Checks a graph draft with its typed compiler before a structural teardown.
 *
 * @throws The engine's `INVALID_SPEC` error for an unusable draft, null root included.
 */
export function preflightGraph(spec: GraphSpec): void {
  compileGraph(spec, PREFLIGHT);
}

/**
 * The renderer a draft gets, read without trusting its shape. `dimensions: 3` above
 * `MAX_3D_NODES` renders in 2D, as `compileGraph` decides, so crossing the limit either
 * way swaps the renderer. Any other value passes through for the preflight to judge.
 */
export function graphDimensions(spec: GraphSpec): unknown {
  if (!spec || typeof spec !== 'object') return undefined;
  const dimensions = Object.getOwnPropertyDescriptor(spec, 'dimensions')?.value;
  if (dimensions !== 3) return dimensions ?? 2;
  const nodes: unknown = Object.getOwnPropertyDescriptor(spec, 'nodes')?.value;
  return Array.isArray(nodes) && nodes.length > MAX_3D_NODES ? 2 : 3;
}

/** Creates the graph family for one container. `initialZoom` is read once per instance. */
export function graphFamily(
  container: HTMLElement,
  initialZoom: () => number | undefined,
): MountFamily<GraphInstance, GraphSpec, object, GraphStructure, GraphCallbacks> {
  return {
    validate: preflightGraph,
    structureOf: graphDimensions,
    create(m) {
      const structure = m.structure ?? { tooltip: true, legend: true };
      const format = m.callback('tooltipFormatter');
      const handlers = Object.fromEntries(HANDLERS.map((key) => [key, m.callback(key)]));
      return createGraph(container, m.spec, {
        ...handlers,
        ...m.appearance,
        // The formatter rides the stable wrapper, so supplying one later needs no recreation.
        tooltip: structure.tooltip
          ? { formatter: (item, defaults) => format(item, defaults) ?? defaults }
          : false,
        legend: structure.legend,
        fitOnLoad: structure.fitOnLoad,
        initialZoom: initialZoom(),
        autoResize: true,
        suppressEntrance: m.suppressEntrance,
        ...diagnosticSinks(m.callback),
      });
    },
  };
}
