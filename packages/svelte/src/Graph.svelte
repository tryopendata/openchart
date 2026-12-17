<!--
  Graph component: Svelte 5 wrapper around the vanilla adapter.

  Mounts a graph instance on render, updates when spec changes,
  and cleans up on unmount. All heavy lifting is done by the vanilla
  createGraph() function.

  Exposes imperative methods via component exports for programmatic
  control (search, zoom, select, fly, highlight).
-->
<script lang="ts">
import type { DarkMode, GraphSpec, ThemeConfig } from '@opendata-ai/openchart-core';
import type {
  CameraFlightOptions,
  GraphCamera,
  GraphFlyTarget,
  GraphHighlightTarget,
  GraphLegendData,
  GraphMountOptions,
  GraphTooltipFormatter,
} from '@opendata-ai/openchart-vanilla';
import { untrack } from 'svelte';
import { providedAppearance } from './binding/appearance.js';
import { graphFamily, graphStructure, tooltipFormatterOf } from './binding/graph.js';
import { bindMount } from './binding/mount.svelte.js';

/** Tooltip prop: `false` off, `true` default, or an object with a formatter. */
type GraphTooltipProp = boolean | { formatter?: GraphTooltipFormatter };
/** Legend prop: `false` off, `true` default, or an object toggling interactivity/counts. */
type GraphLegendProp = boolean | { interactive?: boolean; counts?: boolean };

let {
  spec,
  theme,
  darkMode,
  tooltip,
  legend,
  fitOnLoad,
  initialZoom,
  onnodeclick,
  onnodedoubleclick,
  onnodehover,
  onedgehover,
  onselectionchange,
  onlegendhover,
  onlegendtoggle,
  onhighlightchange,
  oncamerachange,
  onWarn,
  onDiagnostic,
  class: className,
  style,
}: {
  spec: GraphSpec;
  theme?: ThemeConfig;
  darkMode?: DarkMode;
  tooltip?: GraphTooltipProp;
  legend?: GraphLegendProp;
  fitOnLoad?: boolean;
  /** How much closer than the fit the opening camera sits: a multiplier on the fit (2 = twice as close), not an absolute zoom level. Default 1. Read once at mount; `zoomToFit()` still frames the whole graph. */
  initialZoom?: number;
  onnodeclick?: (node: Record<string, unknown>) => void;
  onnodedoubleclick?: (node: Record<string, unknown>) => void;
  onnodehover?: (node: Record<string, unknown> | null) => void;
  onedgehover?: (edge: Record<string, unknown> | null) => void;
  onselectionchange?: (nodeIds: string[]) => void;
  onlegendhover?: (entry: { field: string; value: string } | null) => void;
  onlegendtoggle?: (activeValues: string[]) => void;
  onhighlightchange?: (nodeIds: string[] | null) => void;
  oncamerachange?: (camera: GraphCamera) => void;
  /** Receives compile warnings instead of the console. */
  onWarn?: GraphMountOptions['onWarn'];
  /** Receives structured theme diagnostics in place of `onWarn`. */
  onDiagnostic?: GraphMountOptions['onDiagnostic'];
  class?: string;
  style?: string;
} = $props();

let containerEl: HTMLDivElement;
const appearanceOf = providedAppearance();

// A theme change restyles the live graph, keeping its camera, simulation and selection.
// Turning the tooltip on or off, the legend shape, fitOnLoad and dimensions recreate it.
const mount = bindMount(
  (latest) =>
    graphFamily(
      latest,
      () => containerEl,
      () => untrack(() => initialZoom),
    ),
  () => ({
    spec,
    appearance: appearanceOf({ theme, darkMode }),
    structure: graphStructure({ tooltip, legend, fitOnLoad }),
    callbacks: {
      tooltipFormatter: tooltipFormatterOf(tooltip),
      onNodeClick: onnodeclick,
      onNodeDoubleClick: onnodedoubleclick,
      onNodeHover: onnodehover,
      onEdgeHover: onedgehover,
      onSelectionChange: onselectionchange,
      onLegendHover: onlegendhover,
      onLegendToggle: onlegendtoggle,
      onHighlightChange: onhighlightchange,
      onCameraChange: oncamerachange,
      onWarn,
      onDiagnostic,
    },
  }),
);
const instance = $derived(mount.instance);

/** Re-read publisher CSS the graph can't observe, keeping explicit theme props. */
export function refreshTheme(): void {
  instance?.refreshTheme();
}

// Imperative methods exposed via component exports. Each forwards opts to the
// underlying instance so consumers get the full vanilla API surface.
export function search(query: string): void {
  instance?.search(query);
}

export function clearSearch(): void {
  instance?.clearSearch();
}

export function getSearchMatches(): string[] {
  return instance?.getSearchMatches() ?? [];
}

export function zoomToFit(opts?: CameraFlightOptions & { padding?: number }): void {
  instance?.zoomToFit(opts);
}

export function zoomToNode(nodeId: string, opts?: CameraFlightOptions & { scale?: number }): void {
  instance?.zoomToNode(nodeId, opts);
}

export function flyTo(target: GraphFlyTarget, opts?: CameraFlightOptions): void {
  instance?.flyTo(target, opts);
}

export function centerAt(x: number, y: number, opts?: CameraFlightOptions): void {
  instance?.centerAt(x, y, opts);
}

export function getCamera(): GraphCamera {
  return instance?.getCamera() ?? { x: 0, y: 0, k: 1 };
}

export function selectNode(nodeId: string, opts?: { fly?: boolean } & CameraFlightOptions): void {
  instance?.selectNode(nodeId, opts);
}

export function getSelectedNodes(): string[] {
  return instance?.getSelectedNodes() ?? [];
}

export function highlight(target: GraphHighlightTarget, opts?: { dimOpacity?: number }): void {
  instance?.highlight(target, opts);
}

export function clearHighlight(): void {
  instance?.clearHighlight();
}

export function getHighlight(): string[] | null {
  return instance?.getHighlight() ?? null;
}

export function getLegend(): GraphLegendData | null {
  return instance?.getLegend() ?? null;
}

export function setActiveCategories(values: string[]): void {
  instance?.setActiveCategories(values);
}

export function getActiveCategories(): string[] {
  return instance?.getActiveCategories() ?? [];
}
export function update(nextSpec: GraphSpec): void {
  mount.replaceSpec(nextSpec);
}
</script>

<div
  bind:this={containerEl}
  class={className ? `oc-graph-root ${className}` : 'oc-graph-root'}
  {style}
></div>
