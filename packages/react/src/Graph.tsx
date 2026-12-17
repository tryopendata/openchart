/**
 * React Graph component: binds a vanilla graph to the render's props.
 *
 * The shared vanilla binding decides between update, restyle and recreation. Supports
 * forwardRef for imperative control via the useGraph() hook.
 */

import type { DarkMode, GraphSpec, ThemeConfig } from '@opendata-ai/openchart-core';
import type {
  GraphCamera,
  GraphInstance,
  GraphMountOptions,
  GraphTooltipFormatter,
} from '@opendata-ai/openchart-vanilla';
import { type CSSProperties, forwardRef, useImperativeHandle, useRef } from 'react';
import { useMountAppearance } from './binding/appearance';
import { diagnosticCallbacks } from './binding/diagnostics';
import { useBoundMount } from './binding/use-bound-mount';
import { graphFamily } from './families/graph';
import type { GraphHandle } from './hooks/useGraph';

/** Tooltip prop: `false` off, `true` default, or an object with a formatter. */
export type GraphTooltipProp = boolean | { formatter?: GraphTooltipFormatter };
/** Legend prop: `false` off, `true` default, or an object toggling interactivity/counts. */
export type GraphLegendProp = boolean | { interactive?: boolean; counts?: boolean };

export interface GraphProps {
  /** The graph spec to render. */
  spec: GraphSpec;
  /** Handle rejected spec updates in place. Without a handler React receives the error. */
  onInvalidSpec?: (error: Error) => void;
  /** Theme overrides. */
  theme?: ThemeConfig;
  /** Dark mode: "auto", "force", or "off". */
  darkMode?: DarkMode;
  /** Receives compile warnings instead of the console. */
  onWarn?: (message: string) => void;
  /** Receives structured warnings in place of `onWarn`. */
  onDiagnostic?: GraphMountOptions['onDiagnostic'];
  /** Callback when a node is clicked. */
  onNodeClick?: (node: Record<string, unknown>) => void;
  /** Callback when a node is double-clicked. */
  onNodeDoubleClick?: (node: Record<string, unknown>) => void;
  /** Callback when a node is hovered (null when hover ends). */
  onNodeHover?: (node: Record<string, unknown> | null) => void;
  /** Callback when an edge is hovered (null when hover ends). */
  onEdgeHover?: (edge: Record<string, unknown> | null) => void;
  /** Callback when selection changes. */
  onSelectionChange?: (nodeIds: string[]) => void;
  /** Fired when the user hovers a legend entry (null on leave). */
  onLegendHover?: (entry: { field: string; value: string } | null) => void;
  /** Fired when legend toggle state changes; `activeValues` is the active set (empty = all). */
  onLegendToggle?: (activeValues: string[]) => void;
  /** Fired whenever the highlight set changes (programmatic or legend), null when cleared. */
  onHighlightChange?: (nodeIds: string[] | null) => void;
  /** Camera change callback, rAF-coalesced (fires at most once per rendered frame). */
  onCameraChange?: (camera: GraphCamera) => void;
  /**
   * Show built-in tooltip on node/edge hover. Defaults to true. Pass an object
   * with a `formatter` to customize content.
   */
  tooltip?: GraphTooltipProp;
  /**
   * Show built-in legend. Defaults to true. Pass `false` if you render your own,
   * or an object to toggle interactivity/counts.
   */
  legend?: GraphLegendProp;
  /** Fit the graph to the viewport on the first tick. Default true. */
  fitOnLoad?: boolean;
  /** How much closer than the fit the opening camera sits: a multiplier on the fit (2 = twice as close), not an absolute zoom level. Default 1. Read once at mount; `zoomToFit()` still frames the whole graph. */
  initialZoom?: number;
  /** CSS class name for the wrapper div. */
  className?: string;
  /** Inline styles for the wrapper div. */
  style?: CSSProperties;
}

/**
 * React component that renders a force-directed graph from a GraphSpec.
 *
 * Uses the vanilla adapter internally. The spec is compiled and rendered
 * on a canvas inside a wrapper div. Spec changes trigger re-renders via the
 * vanilla adapter's update() method.
 *
 * Supports ref for imperative control via useGraph() hook:
 * ```tsx
 * const { ref, search, zoomToFit } = useGraph();
 * return <Graph ref={ref} spec={spec} />;
 * ```
 */
export const Graph = /* @__PURE__ */ forwardRef<GraphHandle, GraphProps>(function Graph(
  {
    spec,
    onInvalidSpec,
    theme,
    darkMode,
    onWarn,
    onDiagnostic,
    tooltip,
    legend,
    fitOnLoad,
    initialZoom,
    className,
    style,
    ...handlers
  },
  ref,
) {
  const appearance = useMountAppearance(theme, darkMode);
  const zoom = useRef(initialZoom);
  zoom.current = initialZoom;
  const mount = useBoundMount(
    (container) => graphFamily(container, () => zoom.current),
    {
      spec,
      appearance,
      // Only the on/off decision is structural; the formatter rides the callbacks.
      structure: {
        tooltip: tooltip !== false,
        legend: legend ?? true,
        fitOnLoad,
      },
      callbacks: {
        ...handlers,
        ...diagnosticCallbacks({ onWarn, onDiagnostic }),
        tooltipFormatter: typeof tooltip === 'object' ? tooltip.formatter : undefined,
      },
    },
    { onInvalidSpec },
  );

  // Every method forwards to the live instance, so the handle follows a recreation.
  useImperativeHandle(ref, () => {
    const graph = mount.instance;
    return {
      search: (query) => graph()?.search(query),
      clearSearch: () => graph()?.clearSearch(),
      getSearchMatches: () => graph()?.getSearchMatches() ?? [],
      zoomToFit: (opts) => graph()?.zoomToFit(opts),
      zoomToNode: (nodeId, opts) => graph()?.zoomToNode(nodeId, opts),
      flyTo: (target, opts) => graph()?.flyTo(target, opts),
      centerAt: (x, y, opts) => graph()?.centerAt(x, y, opts),
      getCamera: () => graph()?.getCamera() ?? { x: 0, y: 0, k: 1 },
      selectNode: (nodeId, opts) => graph()?.selectNode(nodeId, opts),
      getSelectedNodes: () => graph()?.getSelectedNodes() ?? [],
      highlight: (target, opts) => graph()?.highlight(target, opts),
      clearHighlight: () => graph()?.clearHighlight(),
      getHighlight: () => graph()?.getHighlight() ?? null,
      getLegend: () => graph()?.getLegend() ?? null,
      setActiveCategories: (values: string[]) => graph()?.setActiveCategories(values),
      getActiveCategories: () => graph()?.getActiveCategories() ?? [],
      // Through the binding, so a later restyle or recreation keeps the imperative spec.
      update: (next: GraphSpec) => mount.replaceSpec(next),
      get instance(): GraphInstance | null {
        return graph();
      },
    };
  }, [mount]);

  return (
    <div
      ref={mount.containerRef}
      className={className ? `oc-graph-root ${className}` : 'oc-graph-root'}
      style={style}
    />
  );
});
