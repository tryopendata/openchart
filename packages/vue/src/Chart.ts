/**
 * Vue Chart component: a thin wrapper around the vanilla chart mount.
 *
 * The shared mount binding decides whether a prop change updates, restyles or recreates the
 * chart. This component keeps Vue concerns: events, the reader, interaction mode and
 * controlled selection.
 */

import type {
  Annotation,
  AnnotationPlacementTool,
  ChartEventHandlers,
  ChartInput,
  DarkMode,
  EditTransaction,
  ElementRef,
  LayerInput,
  MarkEvent,
  MarkFocusEvent,
  ReaderChangeMeta,
  ThemeConfig,
} from '@opendata-ai/openchart-core';
import {
  type ChartReaderSelection,
  createChartReaderBinding,
  type InteractionMode,
  type MountOptions,
  type ReaderPresentationOptions,
  resolveInteractionMode,
  type SelectOptions,
} from '@opendata-ai/openchart-vanilla';
import {
  type CSSProperties,
  defineComponent,
  h,
  onMounted,
  type PropType,
  ref,
  toRaw,
  watch,
} from 'vue';
import { useMountAppearance } from './binding/appearance';
import { chartFamily } from './binding/chart-family';
import { diagnosticCallbacks, listensForDiagnostics } from './binding/diagnostics';
import { useMountBinding } from './binding/use-mount-binding';

export interface ChartProps extends ChartEventHandlers {
  reader?: false | ReaderPresentationOptions;
  readerSelection?: ChartReaderSelection;
  onReaderChange?: (selection: ChartReaderSelection, meta: ReaderChangeMeta) => void;
  /** The chart spec. Graph specs render through `<Graph />` or `<Visualization />`. */
  spec: ChartInput | LayerInput;
  theme?: ThemeConfig;
  darkMode?: DarkMode;
  /** Rendering backend for point marks; see the vanilla `MountOptions.renderer`. */
  renderer?: 'auto' | 'svg' | 'canvas';
  /** Optional binding from chartSequence. Replace it to change the sequence. */
  sequence?: MountOptions['sequence'];
  /** Receives diagnostics from the active chart. */
  onSequenceDiagnostic?: MountOptions['onSequenceDiagnostic'];
  /** Receives compile warnings instead of the console; see the vanilla `MountOptions.onWarn`. */
  onWarn?: (message: string) => void;
  /** Receives structured theme and compile diagnostics in place of `onWarn`. */
  onDiagnostic?: MountOptions['onDiagnostic'];
  /** Quiet row inspection for simple horizontal bars. */
  rowHover?: boolean;
  autoResize?: boolean;
  /** Interaction mode; inferred from listeners when omitted. Changes switch modes in place. */
  interaction?: InteractionMode;
  /** Controlled series highlight. Undefined leaves it to the spec and the reader; null clears it once. */
  highlight?: readonly string[] | null;
  /** Controlled selected element. */
  selectedElement?: ElementRef;
  /** Selection outline color. Changing it recreates the chart. */
  selectionColor?: string;
  /** Whether a click selects the mark's series (the default) or that one mark. Changing it recreates the chart. */
  markSelection?: MountOptions['markSelection'];
  class?: string;
  style?: string | CSSProperties;
}

export const Chart = /* @__PURE__ */ defineComponent({
  name: 'Chart',
  props: {
    reader: {
      type: [Boolean, Object] as PropType<false | ReaderPresentationOptions>,
      default: undefined,
    },
    readerSelection: { type: Object as PropType<ChartReaderSelection>, default: undefined },
    spec: {
      type: Object as PropType<ChartInput | LayerInput>,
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
    renderer: {
      type: String as PropType<'auto' | 'svg' | 'canvas'>,
      default: undefined,
    },
    sequence: { type: Object as PropType<MountOptions['sequence']>, default: undefined },
    onSequenceDiagnostic: {
      type: Function as PropType<MountOptions['onSequenceDiagnostic']>,
      default: undefined,
    },
    onWarn: {
      type: Function as PropType<(message: string) => void>,
      default: undefined,
    },
    onDiagnostic: {
      type: Function as PropType<MountOptions['onDiagnostic']>,
      default: undefined,
    },
    // Vue derives hyphenated listener keys from emits. Expose their camel case
    // names too so h(Chart, { onMarkClick: ... }) contextually types its callbacks.
    onReaderChange: Function as PropType<ChartProps['onReaderChange']>,
    onMarkClick: Function as PropType<ChartProps['onMarkClick']>,
    onMarkHover: Function as PropType<ChartProps['onMarkHover']>,
    onMarkFocus: Function as PropType<ChartProps['onMarkFocus']>,
    onMarkLeave: Function as PropType<ChartProps['onMarkLeave']>,
    onLegendToggle: Function as PropType<ChartProps['onLegendToggle']>,
    onAnnotationClick: Function as PropType<ChartProps['onAnnotationClick']>,
    onHighlightChange: Function as PropType<ChartProps['onHighlightChange']>,
    onPlacementToolChange: Function as PropType<ChartProps['onPlacementToolChange']>,
    // Declared listener props make presence reactive. Vue excludes declared
    // emits listeners from update checks, which would leave the inferred
    // interaction mode stale when a parent adds or removes a listener.
    // `@edit`, `@select`, and `@deselect` bind to these props.
    onEdit: {
      type: Function as PropType<(tx: EditTransaction) => void>,
      default: undefined,
    },
    onSelect: {
      type: Function as PropType<(element: ElementRef) => void>,
      default: undefined,
    },
    onDeselect: {
      type: Function as PropType<(element: ElementRef) => void>,
      default: undefined,
    },
    rowHover: { type: Boolean, default: undefined },
    autoResize: { type: Boolean, default: undefined },
    revision: { type: [String, Number] as PropType<string | number>, default: undefined },
    class: {
      type: String,
      default: undefined,
    },
    style: {
      type: [String, Object] as PropType<string | CSSProperties>,
      default: undefined,
    },
    selectedElement: {
      type: Object as PropType<ElementRef>,
      default: undefined,
    },
    highlight: {
      type: [Array, null] as unknown as PropType<readonly string[] | null>,
      default: undefined,
    },
    interaction: {
      type: String as PropType<InteractionMode>,
      default: undefined,
    },
    selectionColor: { type: String, default: undefined },
    markSelection: { type: String as PropType<MountOptions['markSelection']>, default: undefined },
  },
  emits: {
    'reader-change': (_selection: ChartReaderSelection, _meta: ReaderChangeMeta) => true,
    'mark-click': (_event: MarkEvent) => true,
    'mark-hover': (_event: MarkEvent) => true,
    'mark-focus': (_event: MarkFocusEvent) => true,
    'mark-leave': () => true,
    'legend-toggle': (_series: string, _visible: boolean) => true,
    'annotation-click': (_annotation: Annotation, _event: MouseEvent, _element: ElementRef) => true,
    'highlight-change': (_values: string[]) => true,
    reveal: (_guess: Array<{ x: string | number; y: number }>) => true,
    'placement-tool-change': (_tool: AnnotationPlacementTool | null) => true,
  },
  setup(props, { emit, expose }) {
    const containerRef = ref<HTMLDivElement | null>(null);
    const readerBinding = createChartReaderBinding();
    const appearance = useMountAppearance(() => props);

    const family = chartFamily(containerRef, {
      listensForDiagnostics: () => listensForDiagnostics(props),
      listensForSequence: () => Boolean(props.onSequenceDiagnostic),
      options: (creation) => ({
        onMarkClick: (event: MarkEvent) => emit('mark-click', event),
        onMarkHover: (event: MarkEvent) => emit('mark-hover', event),
        onMarkFocus: (event: MarkFocusEvent) => emit('mark-focus', event),
        onMarkLeave: () => emit('mark-leave'),
        onLegendToggle: (series: string, visible: boolean) =>
          emit('legend-toggle', series, visible),
        onAnnotationClick: (annotation: Annotation, event: MouseEvent, element: ElementRef) =>
          emit('annotation-click', annotation, event, element),
        onHighlightChange: (values: string[]) => emit('highlight-change', values),
        onReveal: (guess) => emit('reveal', guess),
        onPlacementToolChange: (tool) => emit('placement-tool-change', tool),
        onSelect: creation.callback('onSelect'),
        onDeselect: creation.callback('onDeselect'),
        onEdit: creation.callback('onEdit'),
        interaction: resolveInteractionMode(props),
        ...(props.selectedElement ? { selectedElement: props.selectedElement } : {}),
      }),
    });

    const { binding, instance } = useMountBinding(family, {
      container: containerRef,
      deep: true,
      read: () => ({
        spec: props.spec,
        appearance: appearance(),
        structure: {
          renderer: props.renderer,
          selectionColor: props.selectionColor,
          markSelection: props.markSelection ?? undefined,
          rowHover: props.rowHover,
          autoResize: props.autoResize,
        },
        revision: props.revision,
        // A removed companion is an explicit clear; undefined would only release control.
        cues: { highlight: props.highlight, sequence: toRaw(props.sequence) ?? null },
        callbacks: {
          ...diagnosticCallbacks(props),
          onSequenceDiagnostic: props.onSequenceDiagnostic,
          onSelect: props.onSelect,
          onDeselect: props.onDeselect,
          onEdit: props.onEdit,
        },
      }),
      afterSync(chart, action) {
        // An update keeps the reader's selection unless the host controls it.
        if (chart && action === 'update' && props.selectedElement)
          chart.select(props.selectedElement, { focus: false });
        syncReader();
      },
      beforeDispose: () => readerBinding.detach(),
    });

    function syncReader() {
      const chart = instance.value;
      const accepted = binding.accepted;
      if (containerRef.value && chart && accepted)
        readerBinding.sync(
          containerRef.value,
          chart,
          accepted.spec,
          props.reader,
          props.readerSelection,
          (state, meta) => emit('reader-change', state, meta),
        );
    }

    // Expose imperative methods for parent ref access
    expose({
      getSelectedElement(): ElementRef | null {
        return instance.value?.getSelectedElement() ?? null;
      },
      select(elementRef: ElementRef, options?: SelectOptions): void {
        instance.value?.select(elementRef, options);
      },
      deselect(): void {
        instance.value?.deselect();
      },
      /** Resample publisher CSS without changing explicit appearance. */
      refreshTheme(): void {
        instance.value?.refreshTheme();
      },
      get instance() {
        return instance.value ?? null;
      },
    });

    onMounted(() => {
      watch(
        [() => resolveInteractionMode(props), () => Boolean(props.onEdit)],
        ([mode, hasEditListener]) => {
          if (mode === 'edit' && !hasEditListener) {
            console.warn(
              "[openchart] interaction: 'edit' was set without an onEdit handler; edit gestures will run but their transactions have no sink.",
            );
          }
        },
        { immediate: true },
      );
    });

    watch(
      () => resolveInteractionMode(props),
      (mode) => {
        const chart = instance.value;
        if (chart && chart.getInteraction() !== mode) chart.setInteraction(mode);
      },
    );

    // Reapply controlled selection after a mode switch; keep uncontrolled selection.
    watch(
      [() => props.selectedElement, () => resolveInteractionMode(props)],
      ([newVal], [oldVal]) => {
        const chart = instance.value;
        if (!chart) return;
        if (newVal) {
          chart.select(newVal, { focus: false });
        } else if (oldVal) {
          chart.deselect();
        }
      },
    );

    watch([() => props.reader, () => props.readerSelection], () => syncReader(), { deep: false });

    const rootClass = () => {
      const base = 'oc-chart-root';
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
