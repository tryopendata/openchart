<!--
  Chart component: Svelte 5 wrapper around the vanilla adapter.

  Mounts a chart instance on render, updates when spec/options change,
  and cleans up on unmount. All heavy lifting is done by the vanilla
  createChart() function.
-->
<script lang="ts">
import type { ElementRef } from '@opendata-ai/openchart-core';
import {
  type ChartInstance,
  createChartReaderBinding,
  resolveInteractionMode,
  type SelectOptions,
} from '@opendata-ai/openchart-vanilla';
import { untrack } from 'svelte';
import { providedAppearance } from './binding/appearance.js';
import { chartFamily } from './binding/chart.js';
import { bindMount } from './binding/mount.svelte.js';
import type { ChartProps } from './types.js';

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
  markSelection,
  selectedElement: selectedElementProp,
  highlight,
  class: className,
  style,
}: ChartProps = $props();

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
    structure: {
      renderer,
      selectionColor,
      markSelection: markSelection ?? undefined,
      rowHover,
      autoResize,
    },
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
  const accepted = mount.binding.accepted?.spec;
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
