/**
 * React Chart component: thin wrapper around the vanilla adapter.
 *
 * Mounts a chart instance on render, updates when spec changes,
 * and cleans up on unmount. All heavy lifting is done by the vanilla
 * createChart() function.
 */
// biome-ignore-all lint/correctness/useHookAtTopLevel: Biome doesn't recognize overloaded function declarations as React components; hooks are correctly at the top level of ChartInner

import type {
  AnnotationPlacementTool,
  ChartEventHandlers,
  ChartSpec,
  DarkMode,
  DataRow,
  ElementRef,
  LayerSpec,
  ReaderChangeMeta,
  ThemeConfig,
} from '@opendata-ai/openchart-core';
import { mergeThemeConfig } from '@opendata-ai/openchart-core';
import {
  type ChartInstance,
  type ChartReaderProps,
  type ChartReaderSelection,
  createChart,
  createChartReaderBinding,
  type InteractionMode,
  type MountOptions,
  resolveInteractionMode,
  type SelectOptions,
} from '@opendata-ai/openchart-vanilla';
import {
  type CSSProperties,
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
} from 'react';
import { useVizDarkMode, useVizTheme } from './ThemeContext';
import { useSpecUpdate } from './use-spec-update';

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
  spec: ChartSpec<TData> | LayerSpec<TData>;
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
  /** Quiet row inspection for simple horizontal bars. */
  rowHover?: boolean;
  /** Observe container resizes. */
  autoResize?: boolean;
  /** The currently selected element (controlled). */
  selectedElement?: ElementRef;
  /** Highlight specific color-encoding values. Pass null to clear. */
  highlight?: string[] | null;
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
    theme: themeProp,
    darkMode,
    renderer,
    sequence,
    onSequenceDiagnostic,
    onWarn,
    rowHover,
    autoResize,
    revision,
    onEdit,
    onMarkClick,
    onMarkHover,
    onMarkFocus,
    onMarkLeave,
    onLegendToggle,
    onHighlightChange,
    onAnnotationClick,
    onSelect,
    onDeselect,
    onReveal,
    onPlacementToolChange,
    interaction,
    selectionColor,
    selectedElement: selectedElementProp,
    highlight,
    className,
    style,
  }: ChartProps,
  ref: React.Ref<ChartHandle>,
) {
  const mode = resolveInteractionMode({ interaction, onEdit, onSelect, onDeselect });
  const hasEditListener = Boolean(onEdit);
  const previousSelectedElement = useRef(selectedElementProp);
  const submit = useSpecUpdate(onInvalidSpec);
  const contextTheme = useVizTheme();
  const contextDarkMode = useVizDarkMode();
  const theme = useMemo(() => mergeThemeConfig(contextTheme, themeProp), [contextTheme, themeProp]);
  const resolvedDarkMode = darkMode ?? contextDarkMode;
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<ChartInstance | null>(null);
  const mountedAppearance = useRef({ theme, darkMode: resolvedDarkMode });
  const sequenceRef = useRef(sequence);
  const specRef = useRef<string>('');
  const readerBinding = useRef<ReturnType<typeof createChartReaderBinding> | null>(null);
  readerBinding.current ??= createChartReaderBinding();
  const readerConfig = useRef({ reader, readerSelection, onReaderChange });
  readerConfig.current = { reader, readerSelection, onReaderChange };
  const syncReader = () => {
    if (containerRef.current && chartRef.current) {
      const config = readerConfig.current;
      readerBinding.current!.sync(
        containerRef.current,
        chartRef.current,
        spec,
        config.reader,
        config.readerSelection,
        config.onReaderChange as
          | ((selection: ChartReaderSelection, meta: ReaderChangeMeta) => void)
          | undefined,
      );
    }
  };
  const revisionRef = useRef(revision);
  // Read through a ref so a new function identity never recreates the chart.
  // The wrapper is stable per component, so vanilla dedupes warnings per mount.
  const onWarnRef = useRef(onWarn);
  onWarnRef.current = onWarn;
  const stableOnWarn = useCallback((message: string) => {
    if (onWarnRef.current) onWarnRef.current(message);
    else console.warn(message);
  }, []);

  // Store event handlers in refs so they don't trigger chart recreation.
  // Inline arrow functions create new references every render, which would
  // destroy and recreate the entire chart instance without this pattern.
  const handlersRef = useRef<{
    onSequenceDiagnostic?: ChartProps['onSequenceDiagnostic'];
    onMarkClick?: ChartProps['onMarkClick'];
    onMarkHover?: ChartProps['onMarkHover'];
    onMarkFocus?: ChartProps['onMarkFocus'];
    onMarkLeave?: ChartProps['onMarkLeave'];
    onLegendToggle?: ChartProps['onLegendToggle'];
    onHighlightChange?: ChartProps['onHighlightChange'];
    onAnnotationClick?: ChartProps['onAnnotationClick'];
    onEdit?: ChartProps['onEdit'];
    onSelect?: ChartProps['onSelect'];
    onDeselect?: ChartProps['onDeselect'];
    onReveal?: ChartProps['onReveal'];
    onPlacementToolChange?: ChartProps['onPlacementToolChange'];
  }>({});
  handlersRef.current = {
    onSequenceDiagnostic,
    onEdit,
    onMarkClick,
    onMarkHover,
    onMarkFocus,
    onMarkLeave,
    onLegendToggle,
    onHighlightChange,
    onAnnotationClick,
    onSelect,
    onDeselect,
    onReveal,
    onPlacementToolChange,
  };

  // Stable callback wrappers that read from refs
  const stableOnMarkClick = useCallback(
    (event: import('@opendata-ai/openchart-core').MarkEvent) =>
      handlersRef.current.onMarkClick?.(event),
    [],
  );
  const stableOnMarkHover = useCallback(
    (event: import('@opendata-ai/openchart-core').MarkEvent) =>
      handlersRef.current.onMarkHover?.(event),
    [],
  );
  const stableOnMarkFocus = useCallback(
    (event: import('@opendata-ai/openchart-core').MarkFocusEvent) =>
      handlersRef.current.onMarkFocus?.(event),
    [],
  );
  const stableOnMarkLeave = useCallback(() => handlersRef.current.onMarkLeave?.(), []);
  const stableOnLegendToggle = useCallback(
    (series: string, visible: boolean) => handlersRef.current.onLegendToggle?.(series, visible),
    [],
  );
  const stableOnHighlightChange = useCallback(
    (values: string[]) => handlersRef.current.onHighlightChange?.(values),
    [],
  );
  const stableOnAnnotationClick = useCallback(
    (
      annotation: import('@opendata-ai/openchart-core').Annotation,
      event: MouseEvent,
      element: ElementRef,
    ) => handlersRef.current.onAnnotationClick?.(annotation, event, element),
    [],
  );
  const stableOnEdit = useCallback(
    (tx: import('@opendata-ai/openchart-core').EditTransaction) => handlersRef.current.onEdit?.(tx),
    [],
  );
  const stableOnSelect = useCallback(
    (element: ElementRef) => handlersRef.current.onSelect?.(element),
    [],
  );
  const stableOnDeselect = useCallback(
    (element: ElementRef) => handlersRef.current.onDeselect?.(element),
    [],
  );
  const stableOnReveal = useCallback(
    (guess: Array<{ x: string | number; y: number }>) => handlersRef.current.onReveal?.(guess),
    [],
  );
  const stableOnPlacementToolChange = useCallback(
    (tool: AnnotationPlacementTool | null) => handlersRef.current.onPlacementToolChange?.(tool),
    [],
  );

  // Expose imperative handle for ref-based control
  useImperativeHandle(
    ref,
    () => ({
      getSelectedElement() {
        return chartRef.current?.getSelectedElement() ?? null;
      },
      select(elementRef: ElementRef, options?: SelectOptions) {
        chartRef.current?.select(elementRef, options);
      },
      deselect() {
        chartRef.current?.deselect();
      },
      get instance() {
        return chartRef.current;
      },
    }),
    [],
  );

  // Mount chart and recreate when structural options change.
  // Event handlers use stable refs so they don't trigger recreation.
  // biome-ignore lint/correctness/useExhaustiveDependencies: spec intentionally excluded - spec changes handled via update() in Effect 2
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const options: MountOptions = {
      theme,
      darkMode: resolvedDarkMode,
      renderer,
      sequence,
      get onSequenceDiagnostic() {
        return handlersRef.current.onSequenceDiagnostic;
      },
      onWarn: stableOnWarn,
      selectionColor,
      onMarkClick: stableOnMarkClick,
      onMarkHover: stableOnMarkHover,
      onMarkFocus: stableOnMarkFocus,
      onMarkLeave: stableOnMarkLeave,
      onLegendToggle: stableOnLegendToggle,
      onHighlightChange: stableOnHighlightChange,
      onAnnotationClick: stableOnAnnotationClick,
      onSelect: stableOnSelect,
      onDeselect: stableOnDeselect,
      onPlacementToolChange: stableOnPlacementToolChange,
      ...(handlersRef.current.onReveal ? { onReveal: stableOnReveal } : {}),
      interaction: mode,
      ...(selectedElementProp ? { selectedElement: selectedElementProp } : {}),
      rowHover,
      autoResize,
      revision,
      onEdit: stableOnEdit,
    };

    chartRef.current = createChart(container, spec, options);
    mountedAppearance.current = { theme, darkMode: resolvedDarkMode };
    specRef.current = JSON.stringify(spec);
    sequenceRef.current = sequence;
    revisionRef.current = revision;
    syncReader();

    return () => {
      readerBinding.current?.detach();
      chartRef.current?.destroy();
      chartRef.current = null;
    };
    // Event handlers use stable refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    renderer,
    stableOnWarn,
    selectionColor,
    stableOnAnnotationClick,
    stableOnEdit,
    stableOnPlacementToolChange,
    rowHover,
    autoResize,
    stableOnLegendToggle,
    stableOnHighlightChange,
    stableOnMarkClick,
    stableOnMarkHover,
    stableOnMarkFocus,
    stableOnMarkLeave,
    stableOnSelect,
    stableOnDeselect,
    stableOnReveal,
  ]);

  useEffect(() => {
    const previous = mountedAppearance.current;
    if (
      JSON.stringify(previous.theme) !== JSON.stringify(theme) ||
      previous.darkMode !== resolvedDarkMode
    ) {
      chartRef.current?.setTheme({ theme, darkMode: resolvedDarkMode });
      mountedAppearance.current = { theme, darkMode: resolvedDarkMode };
    }
  }, [theme, resolvedDarkMode]);

  useEffect(() => {
    const chart = chartRef.current;
    if (chart && chart.getInteraction() !== mode) chart.setInteraction(mode);
  }, [mode]);

  useEffect(() => {
    if (mode === 'edit' && !hasEditListener) {
      console.warn(
        "[openchart] interaction: 'edit' was set without an onEdit handler; edit gestures will run but their transactions have no sink.",
      );
    }
  }, [mode, hasEditListener]);

  // Stable callbacks and host changes update only the reader controller.
  // biome-ignore lint/correctness/useExhaustiveDependencies: sync reads the current stable instance and callback ref
  useEffect(() => {
    syncReader();
  }, [reader, readerSelection, onReaderChange]);

  // Submit the base and its companion in one update.
  // biome-ignore lint/correctness/useExhaustiveDependencies: sync reads current reader refs after the committed spec update
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;

    const specString = JSON.stringify(spec);
    const sequenceChanged = sequenceRef.current !== sequence;
    if (specString !== specRef.current || revisionRef.current !== revision || sequenceChanged) {
      if (
        !submit(() =>
          chart.update(spec, {
            highlight,
            ...(revision !== undefined || revisionRef.current !== revision ? { revision } : {}),
            sequence: sequence ?? (sequenceChanged ? null : undefined),
          }),
        )
      )
        return;
      specRef.current = specString;
      sequenceRef.current = sequence;
      revisionRef.current = revision;
      syncReader();
    }
  }, [spec, revision, sequence, submit]);

  // Handle selectedElement prop changes separately (like Vue/Svelte adapters)
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart || !chart.select) return;

    if (selectedElementProp) {
      if (mode !== 'read') chart.select(selectedElementProp, { focus: false });
    } else if (previousSelectedElement.current && chart.getSelectedElement?.()) {
      chart.deselect();
    }
    previousSelectedElement.current = selectedElementProp;
  }, [selectedElementProp, mode]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: mount options recreate the instance and its highlight.
  useEffect(() => {
    if (chartRef.current && highlight !== undefined) {
      chartRef.current.setHighlight(highlight);
    }
  }, [highlight, renderer, rowHover, autoResize, selectionColor]);

  return (
    <div
      ref={containerRef}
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
