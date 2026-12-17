/**
 * Vue Graph component: a thin wrapper around the vanilla graph mount.
 *
 * The shared mount binding decides whether a prop change updates, restyles or recreates the
 * graph; a theme change restyles in place, keeping physics, camera and selection. A change
 * of `dimensions` swaps the renderer, so it recreates the graph once the new spec passes
 * the graph compiler.
 *
 * Exposes imperative methods via expose for use with useGraph().
 */

import type { CompileOptions, DarkMode, GraphSpec, ThemeConfig } from '@opendata-ai/openchart-core';
import { MAX_3D_NODES } from '@opendata-ai/openchart-engine';
import {
  createGraph,
  type GraphCamera,
  type GraphInstance,
  type GraphTooltipFormatter,
  type MountFamily,
} from '@opendata-ai/openchart-vanilla';
import { type CSSProperties, defineComponent, h, type PropType, ref } from 'vue';
import { useMountAppearance } from './binding/appearance';
import {
  type DiagnosticCallbacks,
  diagnosticCallbacks,
  diagnosticSinks,
} from './binding/diagnostics';
import { preflightGraph } from './binding/preflight';
import { mountTarget, useMountBinding } from './binding/use-mount-binding';

/** Tooltip prop: `false` off, `true` default, or an object with a formatter. */
export type GraphTooltipProp = boolean | { formatter?: GraphTooltipFormatter };
/** Legend prop: `false` off, `true` default, or an object toggling interactivity/counts. */
export type GraphLegendProp = boolean | { interactive?: boolean; counts?: boolean };

export interface GraphProps {
  spec: GraphSpec;
  theme?: ThemeConfig;
  darkMode?: DarkMode;
  tooltip?: GraphTooltipProp;
  legend?: GraphLegendProp;
  fitOnLoad?: boolean;
  /** How much closer than the fit the opening camera sits: a multiplier on the fit (2 = twice as close), not an absolute zoom level. Default 1. Read once at mount; `zoomToFit()` still frames the whole graph. */
  initialZoom?: number;
  /** Receives compile warnings instead of the console. */
  onWarn?: (message: string) => void;
  /** Receives structured theme and compile diagnostics in place of `onWarn`. */
  onDiagnostic?: CompileOptions['onDiagnostic'];
  class?: string;
  style?: string | CSSProperties;
}

/** True when the tooltip is on (only the on/off decision gates recreation). */
function tooltipOn(tooltip: GraphTooltipProp | undefined): boolean {
  return tooltip !== false;
}

/** The legend options a graph reads at creation, as plain data. */
function legendShape(legend: GraphLegendProp | undefined) {
  if (legend === false) return false;
  if (legend === true || legend === undefined) return true;
  return { interactive: legend.interactive, counts: legend.counts };
}

/** Creation-only options. A change recreates the graph. */
interface GraphStructure {
  tooltip: boolean;
  legend: ReturnType<typeof legendShape>;
}

const DEFAULT_STRUCTURE: GraphStructure = { tooltip: true, legend: true };

/**
 * The renderer dimension of a possibly invalid draft. Never throws on a malformed spec.
 * `dimensions: 3` above `MAX_3D_NODES` renders in 2D, as the graph compiler decides, so
 * crossing the limit either way swaps the renderer. Any other value passes through for
 * the preflight to judge.
 */
function graphDimensions(spec: GraphSpec): unknown {
  const { dimensions, nodes } = spec as { dimensions?: unknown; nodes?: unknown };
  if (dimensions !== 3) return dimensions ?? 2;
  return Array.isArray(nodes) && nodes.length > MAX_3D_NODES ? 2 : 3;
}

export const Graph = /* @__PURE__ */ defineComponent({
  name: 'Graph',
  props: {
    spec: {
      type: Object as PropType<GraphSpec>,
      required: true,
    },
    theme: {
      type: Object as PropType<ThemeConfig>,
      default: undefined,
    },
    darkMode: {
      type: String as PropType<DarkMode>,
      default: undefined,
    },
    tooltip: {
      type: [Boolean, Object] as PropType<GraphTooltipProp>,
      default: undefined,
    },
    legend: {
      type: [Boolean, Object] as PropType<GraphLegendProp>,
      default: undefined,
    },
    fitOnLoad: {
      type: Boolean,
      default: undefined,
    },
    initialZoom: {
      type: Number,
      default: undefined,
    },
    onWarn: { type: Function as PropType<(message: string) => void>, default: undefined },
    onDiagnostic: {
      type: Function as PropType<CompileOptions['onDiagnostic']>,
      default: undefined,
    },
    class: {
      type: String,
      default: undefined,
    },
    style: {
      type: [String, Object] as PropType<string | CSSProperties>,
      default: undefined,
    },
  },
  emits: {
    'node-click': (_node: Record<string, unknown>) => true,
    'node-double-click': (_node: Record<string, unknown>) => true,
    'node-hover': (_node: Record<string, unknown> | null) => true,
    'edge-hover': (_edge: Record<string, unknown> | null) => true,
    'selection-change': (_nodeIds: string[]) => true,
    'legend-hover': (_entry: { field: string; value: string } | null) => true,
    'legend-toggle': (_activeValues: string[]) => true,
    'highlight-change': (_nodeIds: string[] | null) => true,
    'camera-change': (_camera: GraphCamera) => true,
  },
  setup(props, { emit, expose }) {
    const containerRef = ref<HTMLDivElement | null>(null);
    const appearance = useMountAppearance(() => props);

    // Stable tooltip formatter wrapper. Vue props are reactive, so reading
    // `props.tooltip` at CALL time always sees the latest formatter — no stale
    // closure, no recreation when the formatter changes. When the tooltip is on
    // we always hand the vanilla layer this wrapper (falling back to defaults),
    // so a formatter can be added or swapped per-render without a remount.
    const stableTooltipFormatter: GraphTooltipFormatter = (item, defaults) => {
      const t = props.tooltip;
      const fn = t && typeof t === 'object' ? t.formatter : undefined;
      return fn ? fn(item, defaults) : defaults;
    };

    const family: MountFamily<
      GraphInstance,
      GraphSpec,
      object,
      GraphStructure,
      DiagnosticCallbacks
    > = {
      validate: preflightGraph,
      // 2D and 3D are different renderers, chosen once at creation.
      structureOf: graphDimensions,
      create(creation) {
        const { tooltip } = creation.structure ?? DEFAULT_STRUCTURE;
        return createGraph(mountTarget(containerRef), creation.spec, {
          ...creation.appearance,
          ...diagnosticSinks(creation.callback),
          tooltip: tooltip ? { formatter: stableTooltipFormatter } : false,
          legend: props.legend,
          fitOnLoad: props.fitOnLoad,
          initialZoom: props.initialZoom,
          onNodeClick: (node) => emit('node-click', node),
          onNodeDoubleClick: (node) => emit('node-double-click', node),
          onNodeHover: (node) => emit('node-hover', node),
          onEdgeHover: (edge) => emit('edge-hover', edge),
          onSelectionChange: (nodeIds) => emit('selection-change', nodeIds),
          onLegendHover: (entry) => emit('legend-hover', entry),
          onLegendToggle: (activeValues) => emit('legend-toggle', activeValues),
          onHighlightChange: (nodeIds) => emit('highlight-change', nodeIds),
          onCameraChange: (camera) => emit('camera-change', camera),
          autoResize: true,
          suppressEntrance: creation.suppressEntrance,
        });
      },
    };

    const { instance: live, binding } = useMountBinding(family, {
      container: containerRef,
      deep: true,
      read: () => ({
        spec: props.spec,
        appearance: appearance(),
        structure: {
          tooltip: tooltipOn(props.tooltip),
          legend: legendShape(props.legend),
        },
        callbacks: diagnosticCallbacks(props),
      }),
    });
    const instance = () => live.value;

    // Expose imperative methods for useGraph() composable. Every method forwards
    // opts to the underlying instance so consumers get the full vanilla API.
    expose({
      search(query: string) {
        instance()?.search(query);
      },
      clearSearch() {
        instance()?.clearSearch();
      },
      getSearchMatches(): string[] {
        return instance()?.getSearchMatches() ?? [];
      },
      zoomToFit(opts?: Parameters<GraphInstance['zoomToFit']>[0]) {
        instance()?.zoomToFit(opts);
      },
      zoomToNode(nodeId: string, opts?: Parameters<GraphInstance['zoomToNode']>[1]) {
        instance()?.zoomToNode(nodeId, opts);
      },
      flyTo(
        target: Parameters<GraphInstance['flyTo']>[0],
        opts?: Parameters<GraphInstance['flyTo']>[1],
      ) {
        instance()?.flyTo(target, opts);
      },
      centerAt(x: number, y: number, opts?: Parameters<GraphInstance['centerAt']>[2]) {
        instance()?.centerAt(x, y, opts);
      },
      getCamera() {
        return instance()?.getCamera() ?? { x: 0, y: 0, k: 1 };
      },
      selectNode(nodeId: string, opts?: Parameters<GraphInstance['selectNode']>[1]) {
        instance()?.selectNode(nodeId, opts);
      },
      getSelectedNodes(): string[] {
        return instance()?.getSelectedNodes() ?? [];
      },
      highlight(
        target: Parameters<GraphInstance['highlight']>[0],
        opts?: Parameters<GraphInstance['highlight']>[1],
      ) {
        instance()?.highlight(target, opts);
      },
      clearHighlight() {
        instance()?.clearHighlight();
      },
      getHighlight() {
        return instance()?.getHighlight() ?? null;
      },
      getLegend() {
        return instance()?.getLegend() ?? null;
      },
      setActiveCategories(values: string[]) {
        instance()?.setActiveCategories(values);
      },
      getActiveCategories(): string[] {
        return instance()?.getActiveCategories() ?? [];
      },
      update(spec: GraphSpec) {
        try {
          binding.replaceSpec(spec);
        } finally {
          live.value = binding.instance;
        }
      },
      /** Resample publisher CSS without changing explicit appearance. */
      refreshTheme() {
        instance()?.refreshTheme();
      },
      get instance() {
        return instance() ?? null;
      },
    });

    const rootClass = () => {
      const base = 'oc-graph-root';
      return props.class ? `${base} ${props.class}` : base;
    };

    return () =>
      h('div', {
        ref: containerRef,
        class: rootClass(),
        style: props.style,
      });
  },
});
