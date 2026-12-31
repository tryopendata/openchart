/** Public types for chart mounts: options, update options, and the instance API. */

import type {
  AnnotationPlacementTool,
  ChartEventHandlers,
  ChartInput,
  ChartLayout,
  CompileOptions,
  DarkMode,
  DataRow,
  ElementRef,
  LayerInput,
  SequenceDiagnostic,
  ThemeConfig,
} from '@opendata-ai/openchart-core';
import type { LossyExportOptions, SVGExportOptions } from './export';
import type { GIFExportOptions } from './export-gif';
import type { PlaybackController } from './playback/types';
import type { ChartSequenceController, SequenceBinding } from './sequence/bridge';
import type { TransitionHandle } from './transition';

/** Return the authored source rows without copying or choosing a layer's dataset. */
export function chartRows(data: ChartInput['data'] | undefined): DataRow[] {
  return Array.isArray(data) ? data : (data?.values ?? []);
}

/**
 * What a chart lets the reader do with its elements.
 *
 * - `'read'`: no selection or editing; arrow keys navigate data points.
 * - `'select'`: click/Tab selection with `onSelect`/`onDeselect`; arrow keys
 *   still navigate data. No drags, nudges, text editing, or delete.
 * - `'edit'`: selection plus every edit gesture, emitted through `onEdit`.
 *   Arrow keys nudge the selection instead of navigating data.
 */
export type InteractionMode = 'read' | 'select' | 'edit';

/**
 * Resolve the interaction mode a mount runs in. An explicit `interaction`
 * wins; otherwise `onEdit` implies `'edit'`, `onSelect`/`onDeselect` imply
 * `'select'`, and no callbacks means `'read'`.
 */
export function resolveInteractionMode(opts?: {
  interaction?: InteractionMode;
  onEdit?: unknown;
  onSelect?: unknown;
  onDeselect?: unknown;
}): InteractionMode {
  if (opts?.interaction) return opts.interaction;
  if (opts?.onEdit) return 'edit';
  if (opts?.onSelect || opts?.onDeselect) return 'select';
  return 'read';
}

export interface MountOptions extends ChartEventHandlers {
  /** Skip an entrance already shown by a prior instance of this figure. */
  suppressEntrance?: boolean;
  /** Optional playback binding created by chartSequence from the sequence subpath. */
  sequence?: SequenceBinding;
  /** Receives preparation errors and layout warnings, with their authored paths. */
  onSequenceDiagnostic?: (diagnostic: SequenceDiagnostic) => void;
  /** Outline color for the selected element in select and edit modes. Defaults to the theme's first categorical color. */
  selectionColor?: string;
  /**
   * What a click on a bar, point, slice or cell selects: its whole series (the default) or that
   * one mark. Lines and areas always select their series.
   */
  markSelection?: 'series' | 'mark';
  /** Quiet row inspection for simple horizontal bars. Runtime only; omitted by default. */
  rowHover?: boolean;
  /**
   * Interaction mode. When omitted it is inferred once from the callbacks:
   * `onEdit` -> `'edit'`, `onSelect`/`onDeselect` -> `'select'`, else `'read'`.
   * See {@link InteractionMode}.
   */
  interaction?: InteractionMode;
  /**
   * Receives compile warnings from the initial render, `update()`, resizes and font reloads.
   * When set, warnings go only here and not to the console.
   */
  onWarn?: CompileOptions['onWarn'];
  /** Receive structured warnings from compilation and publisher defaults. */
  onDiagnostic?: CompileOptions['onDiagnostic'];
  /** Receive subsequent committed layouts after a reflow or settled update. */
  onLayoutChange?: (layout: ChartLayout) => void;
  /** Theme overrides. */
  theme?: ThemeConfig;
  /** Dark mode setting: "auto" (system pref), "force", or "off". */
  darkMode?: DarkMode;
  /**
   * Rendering backend for point marks (mirrors vega-embed's `renderer`
   * option). `'auto'` (default) promotes dense scatters (>1,000 points) to a
   * canvas mark layer; `'svg'`/`'canvas'` force a backend. Ignored with a
   * console warning for non-point marks and faceted/layered/sparkline charts.
   */
  renderer?: 'auto' | 'svg' | 'canvas';
  /** Observe container resizing. Defaults to true. */
  autoResize?: boolean;
  /** Show the OpenChart watermark. Defaults to true. */
  watermark?: boolean;
  /** Initial selected element. */
  selectedElement?: ElementRef;
}

export interface UpdateOptions {
  /** Replace both appearance options atomically. Omit to keep them or pass {} to clear. */
  appearance?: Pick<MountOptions, 'theme' | 'darkMode'>;
  /** Apply a controlled series highlight in the same update. Null clears it.
   * Omitted or malformed values keep the incoming spec's highlight. */
  highlight?: readonly string[] | null;
  /** Omit to keep and revalidate the companion. Pass null to remove it. */
  sequence?: SequenceBinding | null;
  /** Source revision for subsequent edit transactions. */
  revision?: string | number;
  /** Override the selected element after update. When omitted, preserves current selection. */
  selectedElement?: ElementRef;
}

/** Options for programmatic element selection. */
export interface SelectOptions {
  /** Focus the SVG without scrolling. Defaults to true; only false opts out at runtime. */
  focus?: boolean;
}

/** Options for `chart.export()`: DPI, fonts and theme for every format, and quality for JPG and WebP. */
export interface ExportOptions extends LossyExportOptions {}

export interface ChartInstance {
  /** Controller of the accepted companion, or null on an ordinary chart. */
  readonly sequence: ChartSequenceController | null;
  /** Switches read, select or edit mode in place: no remount, no entrance replay, reader state kept. */
  setInteraction(mode: InteractionMode): void;
  /** The current interaction mode. */
  getInteraction(): InteractionMode;
  /** Arms an annotation tool in edit mode, or disarms with null. Ignored outside edit mode. */
  setPlacementTool(tool: AnnotationPlacementTool | null): void;
  /** The armed tool, or null. */
  getPlacementTool(): AnnotationPlacementTool | null;
  /** Recompile and render. A sequence rejected through onSequenceDiagnostic returns false. */
  update(spec: ChartInput | LayerInput, options?: UpdateOptions): undefined | false;
  /** Replace theme overrides and dark mode without replaying the entrance. */
  setTheme(options: Pick<MountOptions, 'theme' | 'darkMode'>): void;
  /** Resample publisher styles without changing explicit appearance options. */
  refreshTheme(): void;
  /**
   * Re-render with a new spec and start a MANUAL update transition the caller
   * drives via `handle.step(elapsedMs)`, with no rAF clock. Returns the handle,
   * or null when no transition applies (the render already swapped instantly).
   * For headless frame capture (e.g. GIF export of a spec-swap stepper).
   */
  beginManualUpdate(spec: ChartInput | LayerInput): TransitionHandle | null;
  /** Re-compile at current container dimensions. */
  resize(): void;
  /**
   * Plays the entrance animation again on the current chart, in any interaction mode. Keeps the selection, interaction mode and armed placement tool. Does nothing when the spec has no entrance (`animation: false` or none resolved) or is a playback spec. Under reduced motion it settles at once, as a first entrance does.
   *
   * Redraws the chart's SVG. Hosts holding the SVG element should re-query it after replay.
   */
  replayEntrance(): void;
  /** Whether a replacement can skip the initial entrance. Read before destroying. */
  hasEntered(): boolean;
  /** Geometry currently visible, sampled on demand for reader hit testing. */
  sampleLayout(): ChartLayout;
  /** Export the chart. */
  export(format: 'svg'): string;
  export(format: 'svg-with-fonts', options?: SVGExportOptions): Promise<string>;
  export(format: 'png', options?: ExportOptions): Promise<Blob>;
  export(format: 'jpg', options?: ExportOptions): Promise<Blob>;
  export(format: 'webp', options?: ExportOptions): Promise<Blob>;
  export(format: 'gif', options?: GIFExportOptions): Promise<Blob>;
  export(format: 'csv'): string;
  export(
    format: 'svg' | 'svg-with-fonts' | 'png' | 'jpg' | 'webp' | 'gif' | 'csv',
    options?: ExportOptions | GIFExportOptions,
  ): string | Promise<Blob> | Promise<string>;
  /** Remove all DOM elements and disconnect observers. */
  destroy(): void;
  /** The current compiled layout (for hooks / debugging). */
  readonly layout: ChartLayout;
  /** Playback controls for a spec with a time channel; null when the spec has none. */
  readonly playback: PlaybackController | null;
  /** Get the currently selected element, or null if none. */
  getSelectedElement(): ElementRef | null;
  /** Programmatically select an element. Silent no-op if element not found. */
  select(ref: ElementRef, options?: SelectOptions): void;
  /** Deselect the current element. */
  deselect(): void;
  /** Whether inline text editing (the annotation/chrome text overlay) is active. */
  readonly isTextEditing: boolean;
  /** Set highlight values on the color encoding and re-render. Pass null to clear. */
  setHighlight(values: readonly string[] | null): void;
  /**
   * Reset a "you draw it" (`youDrawIt`) drawing: clears the reader's guess and
   * returns to the drawing state. No-op when youDrawIt isn't enabled.
   */
  resetDrawing(): void;
  /**
   * Reveal a "you draw it" drawing programmatically (equivalent to the
   * skip-to-reveal button). No-op when youDrawIt isn't enabled.
   */
  revealDrawing(): void;
}
