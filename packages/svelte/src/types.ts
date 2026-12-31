/**
 * Exported prop types for Svelte components.
 *
 * These mirror the inline types used in each component's $props() destructuring
 * and provide named exports for downstream typing.
 */

import type {
  Annotation,
  AnnotationPlacementTool,
  BarListSpec,
  ChartInput,
  DarkMode,
  EditTransaction,
  ElementRef,
  GeoMapSpec,
  GraphSpec,
  LayerInput,
  MarkEvent,
  MarkFocusEvent,
  ReaderChangeMeta,
  SankeySpec,
  SortState,
  TableSpec,
  ThemeConfig,
  TileMapSpec,
  VizInput,
} from '@opendata-ai/openchart-core';
import type {
  ChartReaderSelection,
  InteractionMode,
  MountOptions,
  ReaderPresentationOptions,
} from '@opendata-ai/openchart-vanilla';
import type { Snippet } from 'svelte';

export interface ChartProps {
  reader?: false | ReaderPresentationOptions;
  readerSelection?: ChartReaderSelection;
  onreaderchange?: (selection: ChartReaderSelection, meta: ReaderChangeMeta) => void;
  /** Render a chart or a layered figure. */
  spec: ChartInput | LayerInput;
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
  /** Whether a click selects the mark's series (the default) or that one mark. Changing it recreates the chart. */
  markSelection?: 'series' | 'mark';
  selectedElement?: ElementRef;
  /** Controlled highlight. Null clears it once; undefined leaves the chart's own highlight. */
  highlight?: readonly string[] | null;
  class?: string;
  style?: string;
}

export interface DataTableProps {
  spec: TableSpec;
  theme?: ThemeConfig;
  darkMode?: DarkMode;
  onrowclick?: (row: Record<string, unknown>) => void;
  onsortchange?: (sort: SortState | null) => void;
  onsearchchange?: (query: string) => void;
  onpagechange?: (page: number) => void;
  sort?: SortState | null;
  search?: string;
  page?: number;
  /** Receives compile warnings instead of the console. */
  onWarn?: MountOptions['onWarn'];
  /** Receives structured theme diagnostics in place of `onWarn`. */
  onDiagnostic?: MountOptions['onDiagnostic'];
  class?: string;
  style?: string;
}

export interface GraphProps {
  spec: GraphSpec;
  theme?: ThemeConfig;
  darkMode?: DarkMode;
  onnodeclick?: (node: Record<string, unknown>) => void;
  onnodedoubleclick?: (node: Record<string, unknown>) => void;
  onselectionchange?: (nodeIds: string[]) => void;
  /** Receives compile warnings instead of the console. */
  onWarn?: MountOptions['onWarn'];
  /** Receives structured theme diagnostics in place of `onWarn`. */
  onDiagnostic?: MountOptions['onDiagnostic'];
  class?: string;
  style?: string;
}

export interface SankeyProps {
  spec: SankeySpec;
  theme?: ThemeConfig;
  darkMode?: DarkMode;
  onnodeclick?: (node: Record<string, unknown>) => void;
  onlinkclick?: (link: Record<string, unknown>) => void;
  onnodehover?: (node: Record<string, unknown> | null) => void;
  onlinkhover?: (link: Record<string, unknown> | null) => void;
  /** Receives compile warnings instead of the console. */
  onWarn?: MountOptions['onWarn'];
  /** Receives structured theme diagnostics in place of `onWarn`. */
  onDiagnostic?: MountOptions['onDiagnostic'];
  class?: string;
  style?: string;
}

export interface GeoMapFeatureEvent {
  id: string | number;
  name?: string;
  data: Record<string, unknown> | null;
}

export interface GeoMapProps {
  spec: GeoMapSpec;
  theme?: ThemeConfig;
  darkMode?: DarkMode;
  onmarkclick?: (event: GeoMapFeatureEvent) => void;
  onmarkhover?: (event: GeoMapFeatureEvent) => void;
  /** Receives compile warnings instead of the console. */
  onWarn?: MountOptions['onWarn'];
  /** Receives structured theme diagnostics in place of `onWarn`. */
  onDiagnostic?: MountOptions['onDiagnostic'];
  class?: string;
  style?: string;
}

export interface TileMapProps {
  spec: TileMapSpec;
  theme?: ThemeConfig;
  darkMode?: DarkMode;
  ontileclick?: (tile: {
    stateCode: string;
    stateName: string;
    value: number | null;
    data: Record<string, unknown>;
  }) => void;
  ontilehover?: (
    tile: {
      stateCode: string;
      stateName: string;
      value: number | null;
      data: Record<string, unknown>;
    } | null,
  ) => void;
  /** Receives compile warnings instead of the console. */
  onWarn?: MountOptions['onWarn'];
  /** Receives structured theme diagnostics in place of `onWarn`. */
  onDiagnostic?: MountOptions['onDiagnostic'];
  class?: string;
  style?: string;
}

export interface BarListProps {
  spec: BarListSpec;
  theme?: ThemeConfig;
  darkMode?: DarkMode;
  onrowclick?: (row: { label: string; value: number; data: Record<string, unknown> }) => void;
  onrowhover?: (
    row: {
      label: string;
      value: number;
      data: Record<string, unknown>;
    } | null,
  ) => void;
  /** Receives compile warnings instead of the console. */
  onWarn?: MountOptions['onWarn'];
  /** Receives structured theme diagnostics in place of `onWarn`. */
  onDiagnostic?: MountOptions['onDiagnostic'];
  class?: string;
  style?: string;
}

export interface VisualizationProps {
  spec: VizInput;
  /** Chart only. Attach a companion from the vanilla sequence entry. */
  sequence?: MountOptions['sequence'];
  onSequenceDiagnostic?: MountOptions['onSequenceDiagnostic'];
  theme?: ThemeConfig;
  darkMode?: DarkMode;
  /** Receives compile warnings instead of the console. */
  onWarn?: MountOptions['onWarn'];
  /** Receives structured theme diagnostics in place of `onWarn`. */
  onDiagnostic?: MountOptions['onDiagnostic'];
  class?: string;
  style?: string;
}

export interface VizThemeProviderProps {
  theme: ThemeConfig | undefined;
  darkMode?: DarkMode;
  children: Snippet;
}
