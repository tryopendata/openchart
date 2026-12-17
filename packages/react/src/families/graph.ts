/**
 * The graph family for the shared binding. Dimensions come from the spec, so a 2D to 3D
 * change is checked like any structural replacement before the old renderer goes.
 */
import type { GraphSpec } from '@opendata-ai/openchart-core';
import { compileGraph } from '@opendata-ai/openchart-engine';
import {
  createGraph,
  type GraphCamera,
  type GraphInstance,
  type GraphMountOptions,
  type GraphTooltipFormatter,
  type MountFamily,
} from '@opendata-ai/openchart-vanilla';
import { PREFLIGHT } from '../binding/preflight';

/** Creation-only options. Changing one recreates the graph without replaying its entrance. */
export interface GraphStructure {
  tooltip: boolean;
  legend: GraphMountOptions['legend'];
  fitOnLoad?: boolean;
  /** Whether structured warnings have a listener; the mount fixes its sinks at creation. */
  diagnostics: boolean;
}

/** Callbacks the binding keeps current, including the tooltip formatter. */
export type GraphCallbacks = {
  onWarn: (message: string) => void;
  onDiagnostic?: GraphMountOptions['onDiagnostic'];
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

/** The renderer dimension a draft asks for, read without trusting its shape. */
export function graphDimensions(spec: GraphSpec): unknown {
  if (!spec || typeof spec !== 'object') return undefined;
  return Object.getOwnPropertyDescriptor(spec, 'dimensions')?.value ?? 2;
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
      const structure = m.structure ?? { tooltip: true, legend: true, diagnostics: false };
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
        onWarn: m.callback('onWarn'),
        onDiagnostic: structure.diagnostics ? m.callback('onDiagnostic') : undefined,
      });
    },
  };
}
