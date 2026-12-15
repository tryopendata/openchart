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
import { mergeThemeConfig } from '@opendata-ai/openchart-core';
import {
  type ChartInstance,
  type ChartReaderSelection,
  createChart,
  createChartReaderBinding,
  type InteractionMode,
  type MountOptions,
  type ReaderPresentationOptions,
  resolveInteractionMode,
  type SelectOptions,
} from '@opendata-ai/openchart-vanilla';
import { onMount, untrack } from 'svelte';
import { getVizDarkMode, getVizTheme } from './context.js';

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
  /** Quiet row inspection for simple horizontal bars. */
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
  highlight?: string[] | null;
  class?: string;
  style?: string;
} = $props();

let containerEl: HTMLDivElement;
let instance = $state.raw<ChartInstance | null>(null);
const readerBinding = createChartReaderBinding();
function syncReader() {
  if (instance && containerEl)
    readerBinding.sync(containerEl, instance, spec, reader, readerSelection, (state, meta) =>
      untrack(() => onreaderchange)?.(state, meta),
    );
}

const ctxTheme = getVizTheme();
const ctxDarkMode = getVizDarkMode();

onMount(() => {
  return () => {
    readerBinding.detach();
    instance?.destroy();
    instance = null;
  };
});

// Stable callback wrappers that read current handler props without
// creating reactive dependencies. This prevents callback prop changes
// from triggering a full chart destroy/recreate cycle.
const stableHandlers: MountOptions = {
  onMarkClick: (event: MarkEvent) => untrack(() => onmarkclick)?.(event),
  onMarkHover: (event: MarkEvent) => untrack(() => onmarkhover)?.(event),
  onMarkFocus: (event: MarkFocusEvent) => untrack(() => onmarkfocus)?.(event),
  onMarkLeave: () => untrack(() => onmarkleave)?.(),
  onLegendToggle: (series: string, visible: boolean) =>
    untrack(() => onlegendtoggle)?.(series, visible),
  onAnnotationClick: (annotation: Annotation, event: MouseEvent, element: ElementRef) =>
    untrack(() => onannotationclick)?.(annotation, event, element),
  onHighlightChange: (values: string[]) => untrack(() => onhighlightchange)?.(values),
  onReveal: (guess: Array<{ x: string | number; y: number }>) => untrack(() => onreveal)?.(guess),
  onPlacementToolChange: (tool) => untrack(() => onplacementtoolchange)?.(tool),
};

// Stable wrappers stay wired so listeners added later receive events too.
const stableOnSelect = (element: ElementRef) => untrack(() => onselect)?.(element);
const stableOnDeselect = (element: ElementRef) => untrack(() => ondeselect)?.(element);

const mode = $derived(
  resolveInteractionMode({
    interaction,
    onEdit: onedit,
    onSelect: onselect,
    onDeselect: ondeselect,
  }),
);
const stableOnEdit = (tx: EditTransaction) => untrack(() => onedit)?.(tx);
const hasEditListener = $derived(Boolean(onedit));

let prevSpec = '';
let prevSequence: MountOptions['sequence'];
let mountedConfig = '';
let prevRevision: string | number | undefined;
let previousSelectedElement: ElementRef | undefined;
let mountedAppearance = '';

// Stable per component; reads the prop at call time so a new function never remounts the chart.
const stableOnWarn = (message: string) => {
  if (onWarn) onWarn(message);
  else console.warn(message);
};

// Effect 1: Mount/recreate chart when mount options change.
// Reads spec via untrack() so spec changes don't trigger full recreate.
$effect(() => {
  const resolvedTheme = untrack(() => mergeThemeConfig(ctxTheme?.(), theme));
  const resolvedDarkMode = untrack(() => darkMode ?? ctxDarkMode?.());
  const resolvedRenderer = renderer;
  // Read spec without tracking - spec changes handled in Effect 2
  const currentSpec = untrack(() => spec);

  const config = JSON.stringify([resolvedRenderer, selectionColor, rowHover, autoResize]);
  if (instance && config === mountedConfig) return;
  mountedConfig = config;
  mountedAppearance = JSON.stringify([resolvedTheme, resolvedDarkMode]);
  readerBinding.detach();
  instance?.destroy();

  const currentSelectedElement = untrack(() => selectedElementProp);

  const options: MountOptions = {
    theme: resolvedTheme,
    darkMode: resolvedDarkMode,
    renderer: resolvedRenderer,
    sequence: untrack(() => sequence),
    get onSequenceDiagnostic() {
      return untrack(() => onSequenceDiagnostic);
    },
    onWarn: stableOnWarn,
    selectionColor,
    rowHover,
    autoResize,
    revision: untrack(() => revision),
    onEdit: stableOnEdit,
    ...stableHandlers,
    interaction: untrack(() => mode),
    onSelect: stableOnSelect,
    onDeselect: stableOnDeselect,
    ...(currentSelectedElement ? { selectedElement: currentSelectedElement } : {}),
  };

  instance = untrack(() => createChart(containerEl, currentSpec, options));
  untrack(() => syncReader());
  prevSpec = JSON.stringify(currentSpec);
  prevRevision = options.revision;
  prevSequence = options.sequence;
});

$effect(() => {
  const resolvedTheme = mergeThemeConfig(ctxTheme?.(), theme);
  const resolvedDarkMode = darkMode ?? ctxDarkMode?.();
  const appearance = JSON.stringify([resolvedTheme, resolvedDarkMode]);
  if (appearance !== mountedAppearance) {
    mountedAppearance = appearance;
    untrack(() => instance?.setTheme({ theme: resolvedTheme, darkMode: resolvedDarkMode }));
  }
});

$effect(() => {
  const currentMode = mode;
  untrack(() => {
    if (instance && instance.getInteraction() !== currentMode) instance.setInteraction(currentMode);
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

// Effect 2: Update chart when spec changes (no destroy/recreate).
$effect(() => {
  const currentSpec = spec;
  const currentRevision = revision;
  const currentSequence = sequence;
  if (!instance) return;

  const specString = JSON.stringify(currentSpec);
  const sequenceChanged = currentSequence !== prevSequence;
  if (specString !== prevSpec || currentRevision !== prevRevision || sequenceChanged) {
    prevSequence = currentSequence;
    prevSpec = specString;
    prevRevision = currentRevision;
    untrack(() => {
      instance?.update(currentSpec, {
        sequence: currentSequence ?? (sequenceChanged ? null : undefined),
        ...(selectedElementProp !== undefined ? { selectedElement: selectedElementProp } : {}),
        revision: currentRevision,
      });
      if (highlight !== undefined && (sequenceChanged || instance?.sequence))
        instance?.setHighlight(highlight);
      syncReader();
    });
  }
});

// Effect 3: Watch selectedElement prop changes.
$effect(() => {
  mode;
  const sel = selectedElementProp;
  // Read instance without tracking to avoid coupling to Effect 1
  const inst = untrack(() => instance);
  if (!inst) return;

  if (sel) {
    inst.select(sel, { focus: false });
  } else if (previousSelectedElement) {
    inst.deselect();
  }
  previousSelectedElement = sel;
});

// Effect 4: Watch highlight prop changes.
$effect(() => {
  const h = highlight;
  if (h === undefined) return;
  instance?.setHighlight(h);
});

// Imperative methods exposed via component exports
export function getSelectedElement(): ElementRef | null {
  return instance?.getSelectedElement() ?? null;
}

export function select(ref: ElementRef, options?: SelectOptions): void {
  instance?.select(ref, options);
}

export function deselect(): void {
  instance?.deselect();
}

/** The underlying vanilla chart instance (null until mounted). */
export function getInstance(): ChartInstance | null {
  return instance;
}
</script>

<div
  bind:this={containerEl}
  class={className ? `oc-chart-root ${className}` : 'oc-chart-root'}
  {style}
></div>
