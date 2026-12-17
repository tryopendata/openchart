<!--
  Chart component: Svelte 5 wrapper around the vanilla adapter.

  Mounts a chart instance on render, updates when spec/options change,
  and cleans up on unmount. All heavy lifting is done by the vanilla
  createChart() function.
-->
<script lang="ts">
import type {
  Annotation,
  AnnotationPlacementTool,
  ChartSpec,
  DarkMode,
  EditTransaction,
  ElementRef,
  LayerSpec,
  MarkEvent,
  MarkFocusEvent,
  ReaderChangeMeta,
  ThemeConfig,
} from '@opendata-ai/openchart-core';
import {
  type ChartInstance,
  type ChartReaderSelection,
  createChartReaderBinding,
  type InteractionMode,
  type MountOptions,
  type ReaderPresentationOptions,
  resolveInteractionMode,
  type SelectOptions,
} from '@opendata-ai/openchart-vanilla';
import { untrack } from 'svelte';
import { providedAppearance } from './binding/appearance.js';
import { type ChartMountSpec, chartFamily } from './binding/chart.js';
import { bindMount } from './binding/mount.svelte.js';

let {
  spec,
  reader,
  readerSelection,
  onreaderchange,
  theme,
  darkMode,
  renderer,
  sequence,
  onSequenceDiagnostic,
  onWarn,
  onDiagnostic,
  rowHover,
  autoResize,
  revision,
  onedit,
  onmarkclick,
  onmarkhover,
  onmarkfocus,
  onmarkleave,
  onlegendtoggle,
  onannotationclick,
  onhighlightchange,
  onreveal,
  onselect,
  ondeselect,
  onplacementtoolchange,
  interaction,
  selectionColor,
  selectedElement: selectedElementProp,
  highlight,
  class: className,
  style,
}: {
  reader?: false | ReaderPresentationOptions;
  readerSelection?: ChartReaderSelection;
  onreaderchange?: (selection: ChartReaderSelection, meta: ReaderChangeMeta) => void;
  spec: ChartSpec | LayerSpec;
  theme?: ThemeConfig;
  darkMode?: DarkMode;
  renderer?: 'auto' | 'svg' | 'canvas';
  /** Optional binding from chartSequence. Replace it to change the sequence. */
  sequence?: MountOptions['sequence'];
  /** Receives diagnostics from the active chart. */
  onSequenceDiagnostic?: MountOptions['onSequenceDiagnostic'];
  /** Receives compile warnings instead of the console; see the vanilla `MountOptions.onWarn`. */
  onWarn?: (message: string) => void;
  /** Receives structured theme and layout diagnostics in place of `onWarn`. */
  onDiagnostic?: MountOptions['onDiagnostic'];
  /** Quiet row inspection for simple horizontal bars. Changing it recreates the chart. */
  rowHover?: boolean;
  autoResize?: boolean;
  revision?: string | number;
  onedit?: (tx: EditTransaction) => void;
  onmarkclick?: (event: MarkEvent) => void;
  onmarkhover?: (event: MarkEvent) => void;
  onmarkfocus?: (event: MarkFocusEvent) => void;
  onmarkleave?: () => void;
  onlegendtoggle?: (series: string, visible: boolean) => void;
  onannotationclick?: (annotation: Annotation, event: MouseEvent, element: ElementRef) => void;
  onhighlightchange?: (values: string[]) => void;
  onreveal?: (guess: Array<{ x: string | number; y: number }>) => void;
  onselect?: (element: ElementRef) => void;
  ondeselect?: (element: ElementRef) => void;
  /** Reports engine changes to the armed placement tool. */
  onplacementtoolchange?: (tool: AnnotationPlacementTool | null) => void;
  /** Interaction mode; inferred from listeners when omitted. Changes switch modes in place. */
  interaction?: InteractionMode;
  /** Selection outline color. Changing it recreates the chart. */
  selectionColor?: string;
  selectedElement?: ElementRef;
  /** Controlled highlight. Null clears it once; undefined leaves the chart's own highlight. */
  highlight?: string[] | null;
  class?: string;
  style?: string;
} = $props();

let containerEl: HTMLDivElement;
const readerBinding = createChartReaderBinding();
const appearanceOf = providedAppearance();

const mode = $derived(
  resolveInteractionMode({
    interaction,
    onEdit: onedit,
    onSelect: onselect,
    onDeselect: ondeselect,
  }),
);
const hasEditListener = $derived(Boolean(onedit));

// Removing the companion prop removes the companion; it doesn't just stop controlling it.
let sequenceSeen = false;
function sequenceCue() {
  if (sequence) sequenceSeen = true;
  return sequence ?? (sequenceSeen ? null : undefined);
}

const mount = bindMount(
  (latest) =>
    chartFamily(latest, {
      host: () => containerEl,
      interaction: () => mode,
      selectedElement: () => selectedElementProp,
      beforeDestroy: () => readerBinding.detach(),
    }),
  () => ({
    spec,
    appearance: appearanceOf({ theme, darkMode }),
    structure: { renderer, selectionColor, rowHover, autoResize },
    revision,
    cues: { highlight, sequence: sequenceCue() },
    callbacks: {
      onMarkClick: onmarkclick,
      onMarkHover: onmarkhover,
      onMarkFocus: onmarkfocus,
      onMarkLeave: onmarkleave,
      onLegendToggle: onlegendtoggle,
      onAnnotationClick: onannotationclick,
      onHighlightChange: onhighlightchange,
      onReveal: onreveal,
      onPlacementToolChange: onplacementtoolchange,
      onEdit: onedit,
      onSelect: onselect,
      onDeselect: ondeselect,
      onSequenceDiagnostic,
      onWarn,
      onDiagnostic,
    },
  }),
  () => syncReader(),
);

/** Keep the reader on the live chart and the spec it accepted, never a rejected draft. */
function syncReader() {
  const chart = mount.instance;
  const accepted = mount.binding.accepted?.spec as ChartMountSpec | undefined;
  if (!chart || !accepted || !containerEl) return;
  readerBinding.sync(containerEl, chart, accepted, reader, readerSelection, (state, meta) =>
    untrack(() => onreaderchange)?.(state, meta),
  );
}

$effect(() => () => readerBinding.destroy());

$effect(() => {
  const currentMode = mode;
  untrack(() => {
    const chart = mount.instance;
    if (chart && chart.getInteraction() !== currentMode) chart.setInteraction(currentMode);
  });
});

$effect(() => {
  if (mode === 'edit' && !hasEditListener) {
    console.warn(
      "[openchart] interaction: 'edit' was set without an onEdit handler; edit gestures will run but their transactions have no sink.",
    );
  }
});

$effect(() => {
  reader;
  readerSelection;
  onreaderchange;
  untrack(() => syncReader());
});

let previousSelectedElement: ElementRef | undefined;

// Selection stays imperative: the chart keeps it through updates and restyles.
$effect(() => {
  mode;
  const selected = selectedElementProp;
  const chart = untrack(() => mount.instance);
  if (!chart) return;
  if (selected) chart.select(selected, { focus: false });
  else if (previousSelectedElement) chart.deselect();
  previousSelectedElement = selected;
});

// Imperative methods exposed via component exports
export function getSelectedElement(): ElementRef | null {
  return mount.instance?.getSelectedElement() ?? null;
}

export function select(ref: ElementRef, options?: SelectOptions): void {
  mount.instance?.select(ref, options);
}

export function deselect(): void {
  mount.instance?.deselect();
}

/** Re-read publisher CSS the chart can't observe, keeping explicit theme props. */
export function refreshTheme(): void {
  mount.instance?.refreshTheme();
}

/** The underlying vanilla chart instance (null until mounted). */
export function getInstance(): ChartInstance | null {
  return mount.instance;
}
</script>

<div
  bind:this={containerEl}
  class={className ? `oc-chart-root ${className}` : 'oc-chart-root'}
  {style}
></div>
