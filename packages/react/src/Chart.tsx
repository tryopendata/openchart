/**
 * React Chart component: binds a vanilla chart to the render's props.
 *
 * The shared vanilla binding decides between update, restyle and recreation; this file
 * keeps React's refs, reader and selection sync, and the imperative handle.
 */
// biome-ignore-all lint/correctness/useHookAtTopLevel: Biome doesn't recognize overloaded function declarations as React components; hooks are correctly at the top level of ChartInner

import type {
  ChartEventHandlers,
  ChartInput,
  CompileOptions,
  DarkMode,
  DataRow,
  ElementRef,
  LayerInput,
  ReaderChangeMeta,
  ThemeConfig,
} from '@opendata-ai/openchart-core';
import {
  type ChartInstance,
  type ChartReaderProps,
  type ChartReaderSelection,
  createChartReaderBinding,
  type InteractionMode,
  type MountOptions,
  resolveInteractionMode,
  type SelectOptions,
} from '@opendata-ai/openchart-vanilla';
import { type CSSProperties, forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { useMountAppearance } from './binding/appearance';
import { useBoundMount } from './binding/use-bound-mount';
import { type ChartCallbacks, chartFamily } from './families/chart';

export interface ChartHandle {
  /** Get the currently selected element, or null if none. */
  getSelectedElement(): ElementRef | null;
  /** Programmatically select an element. */
  select(ref: ElementRef, options?: SelectOptions): void;
  /** Deselect the current element. */
  deselect(): void;
  /** The underlying chart instance (null until mounted). */
  readonly instance: ChartInstance | null;
}

export interface ChartBaseProps<TData extends DataRow = DataRow> extends ChartEventHandlers {
  /** The chart spec to render. Graph specs render through `<Graph />` or `<Visualization />`. */
  spec: ChartInput<TData> | LayerInput<TData>;
  /** Handle rejected spec updates in place. Without a handler React receives the error. */
  onInvalidSpec?: (error: Error) => void;
  /**
   * Interaction mode: `'read'`, `'select'`, or `'edit'`. When omitted it is
   * inferred from the callbacks (`onEdit` -> edit, `onSelect`/`onDeselect` ->
   * select, otherwise read). Changes switch modes in place.
   */
  interaction?: InteractionMode;
  /** Selection outline color. Changing it recreates the chart. */
  selectionColor?: string;
  /** Whether a click selects the mark's series (the default) or that one mark. Changing it recreates the chart. */
  markSelection?: MountOptions['markSelection'];
  /** Theme overrides. */
  theme?: ThemeConfig;
  /** Dark mode: "auto", "force", or "off". */
  darkMode?: DarkMode;
  /**
   * Rendering backend for point marks (mirrors vega-embed's `renderer`
   * option). `'auto'` (default) promotes dense scatters to canvas.
   */
  renderer?: 'auto' | 'svg' | 'canvas';
  /** Optional binding from chartSequence. Replace it to change the sequence. */
  sequence?: MountOptions['sequence'];
  /** Receives diagnostics from the active chart. */
  onSequenceDiagnostic?: MountOptions['onSequenceDiagnostic'];
  /** Receives compile warnings instead of the console; see the vanilla `MountOptions.onWarn`. */
  onWarn?: (message: string) => void;
  /** Receives structured warnings in place of `onWarn`; see the vanilla `MountOptions.onDiagnostic`. */
  onDiagnostic?: CompileOptions['onDiagnostic'];
  /** Quiet row inspection for simple horizontal bars. */
  rowHover?: boolean;
  /** Observe container resizes. */
  autoResize?: boolean;
  /** The currently selected element (controlled). */
  selectedElement?: ElementRef;
  /** Highlight specific color-encoding values. Pass null to clear. */
  highlight?: readonly string[] | null;
  /** CSS class name for the wrapper div. */
  className?: string;
  /** Inline styles for the wrapper div. */
  style?: CSSProperties;
}

export type ChartProps<TData extends DataRow = DataRow> = ChartBaseProps<TData> & ChartReaderProps;
export type SliceChartProps<TData extends DataRow = DataRow> = ChartBaseProps<TData> &
  Extract<ChartReaderProps, { reader: { mode: 'slices' } }>;
export type ObservationChartProps<TData extends DataRow = DataRow> = ChartBaseProps<TData> &
  Exclude<ChartReaderProps, { reader: { mode: 'slices' } }>;

/**
 * React component that renders a visualization from a spec.
 *
 * Uses the vanilla adapter internally. The spec is compiled and rendered
 * as SVG inside a wrapper div. Spec changes trigger re-renders via the
 * vanilla adapter's update() method.
 *
 * Pass a typed data row as the generic to get field autocomplete:
 * ```tsx
 * type SalesRow = { date: string; revenue: number };
 * <Chart<SalesRow> spec={{ mark: 'line', data: rows, encoding: { x: { field: 'date', ... } } }} />
 * ```
 */
// forwardRef doesn't support generics natively in TypeScript, so we use the
// inner function + cast pattern to preserve the generic on the public API.
function ChartInner<TData extends DataRow = DataRow>(
  props: ChartProps<TData> & React.RefAttributes<ChartHandle>,
  ref: React.Ref<ChartHandle>,
): React.ReactElement | null;
function ChartInner(
  props: ChartProps & { ref?: React.Ref<ChartHandle> },
  ref: React.Ref<ChartHandle>,
): React.ReactElement | null;
function ChartInner(
  {
    spec,
    onInvalidSpec,
    reader,
    readerSelection,
    onReaderChange,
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
    interaction,
    selectionColor,
    markSelection,
    selectedElement,
    highlight,
    className,
    style,
    ...handlers
  }: ChartProps,
  ref: React.Ref<ChartHandle>,
) {
  const { onEdit, onSelect, onDeselect } = handlers;
  const mode = resolveInteractionMode({ interaction, onEdit, onSelect, onDeselect });
  const previousSelectedElement = useRef(selectedElement);
  const appearance = useMountAppearance(theme, darkMode);
  const readerBinding = useRef<ReturnType<typeof createChartReaderBinding> | null>(null);
  readerBinding.current ??= createChartReaderBinding();
  // Read by the family at creation and per compile, so these never recreate the chart.
  const current = useRef({ mode, selectedElement, onDiagnostic, onSequenceDiagnostic });
  current.current = { mode, selectedElement, onDiagnostic, onSequenceDiagnostic };
  const readerConfig = useRef({ reader, readerSelection, onReaderChange });
  readerConfig.current = { reader, readerSelection, onReaderChange };

  const callbacks: ChartCallbacks = {
    ...(handlers as Omit<ChartEventHandlers, 'revision'>),
    onWarn: onWarn ?? console.warn,
    onDiagnostic,
    onSequenceDiagnostic,
  };
  const mount = useBoundMount(
    (container) =>
      chartFamily(container, {
        creation: () => ({
          interaction: current.current.mode,
          selectedElement: current.current.selectedElement,
        }),
        listens: (key) => Boolean(current.current[key]),
        release: () => readerBinding.current?.detach(),
      }),
    {
      spec,
      appearance,
      structure: {
        renderer,
        rowHover,
        autoResize,
        selectionColor,
        markSelection: markSelection ?? undefined,
      },
      revision,
      cues: { highlight, sequence: sequence ?? null },
      callbacks,
    },
    { onInvalidSpec, onSync: () => syncReader() },
  );

  /** Reader state follows the accepted spec, never a rejected draft. */
  function syncReader() {
    const container = mount.containerRef.current;
    const chart = mount.instance();
    const accepted = mount.acceptedSpec();
    if (!container || !chart || !accepted) return;
    const config = readerConfig.current;
    readerBinding.current!.sync(
      container,
      chart,
      accepted,
      config.reader,
      config.readerSelection,
      config.onReaderChange as
        | ((selection: ChartReaderSelection, meta: ReaderChangeMeta) => void)
        | undefined,
    );
  }

  useImperativeHandle(
    ref,
    () => ({
      getSelectedElement() {
        return mount.instance()?.getSelectedElement() ?? null;
      },
      select(elementRef: ElementRef, options?: SelectOptions) {
        mount.instance()?.select(elementRef, options);
      },
      deselect() {
        mount.instance()?.deselect();
      },
      get instance() {
        return mount.instance();
      },
    }),
    [mount.instance],
  );

  useEffect(() => {
    const chart = mount.instance();
    if (chart && chart.getInteraction() !== mode) chart.setInteraction(mode);
  }, [mode, mount.instance]);

  useEffect(() => {
    if (mode === 'edit' && !onEdit) {
      console.warn(
        "[openchart] interaction: 'edit' was set without an onEdit handler; edit gestures will run but their transactions have no sink.",
      );
    }
  }, [mode, onEdit]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: sync reads the live instance and the current reader refs
  useEffect(() => {
    syncReader();
  }, [reader, readerSelection, onReaderChange]);

  // Controlled selection is a reader interaction: select in place, without moving focus.
  useEffect(() => {
    const chart = mount.instance();
    if (!chart) return;
    if (selectedElement) {
      if (mode !== 'read') chart.select(selectedElement, { focus: false });
    } else if (previousSelectedElement.current && chart.getSelectedElement()) {
      chart.deselect();
    }
    previousSelectedElement.current = selectedElement;
  }, [selectedElement, mode, mount.instance]);

  return (
    <div
      ref={mount.containerRef}
      className={className ? `oc-chart-root ${className}` : 'oc-chart-root'}
      style={style}
    />
  );
}

/**
 * Generic Chart component with field autocomplete support.
 *
 * Pass your data row type to get compile-time field validation:
 * ```tsx
 * type SalesRow = { date: string; revenue: number; region: string };
 * <Chart<SalesRow> spec={{ mark: 'line', data: rows, encoding: { x: { field: 'date', type: 'temporal' } } }} />
 * ```
 *
 * Without a type parameter, behaves identically to before — no migration needed.
 */
export const Chart = /* @__PURE__ */ (() => {
  const component = forwardRef(ChartInner);
  component.displayName = 'Chart';
  return component;
})() as {
  <TData extends DataRow = DataRow>(
    props: SliceChartProps<TData> & { ref?: React.Ref<ChartHandle> },
  ): React.ReactElement | null;
  <TData extends DataRow = DataRow>(
    props: ObservationChartProps<TData> & { ref?: React.Ref<ChartHandle> },
  ): React.ReactElement | null;
};
