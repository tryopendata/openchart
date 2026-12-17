/**
 * Vue Chart component: thin wrapper around the vanilla adapter.
 *
 * Mounts a chart instance on render, updates when spec changes,
 * and cleans up on unmount. All heavy lifting is done by the vanilla
 * createChart() function.
 */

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
import {
  type CSSProperties,
  defineComponent,
  h,
  inject,
  onMounted,
  onUnmounted,
  type PropType,
  ref,
  toRaw,
  watch,
} from 'vue';
import { VizDarkModeKey, VizThemeKey } from './context';

export interface ChartProps {
  reader?: false | ReaderPresentationOptions;
  readerSelection?: ChartReaderSelection;
  /** The chart spec. Graph specs render through `<Graph />` or `<Visualization />`. */
  spec: ChartSpec | LayerSpec;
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
  /** Quiet row inspection for simple horizontal bars. */
  rowHover?: boolean;
  autoResize?: boolean;
  revision?: string | number;
  /** Interaction mode; inferred from listeners when omitted. Changes switch modes in place. */
  interaction?: InteractionMode;
  /** Selection outline color. Changing it recreates the chart. */
  selectionColor?: string;
  /** Reports engine changes to the armed placement tool. */
  onPlacementToolChange?: (tool: AnnotationPlacementTool | null) => void;
  onEdit?: (tx: EditTransaction) => void;
  onSelect?: (element: ElementRef) => void;
  onDeselect?: (element: ElementRef) => void;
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
      type: Object as PropType<ChartSpec | LayerSpec>,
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
      type: [Array, null] as unknown as PropType<string[] | null>,
      default: undefined,
    },
    interaction: {
      type: String as PropType<InteractionMode>,
      default: undefined,
    },
    selectionColor: { type: String, default: undefined },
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
    let instance: ChartInstance | null = null;
    const readerBinding = createChartReaderBinding();
    function syncReader() {
      if (containerRef.value && instance)
        readerBinding.sync(
          containerRef.value,
          instance,
          props.spec,
          props.reader,
          props.readerSelection,
          (state, meta) => emit('reader-change', state, meta),
        );
    }

    // Inject theme/darkMode from provider as fallbacks
    const contextTheme = inject(VizThemeKey, undefined);
    const contextDarkMode = inject(VizDarkModeKey, undefined);

    function resolveTheme(): ThemeConfig | undefined {
      return mergeThemeConfig(contextTheme?.value, props.theme);
    }

    function resolveDarkMode(): DarkMode | undefined {
      return props.darkMode ?? contextDarkMode?.value;
    }

    // Stable per component and read at call time, so a new function never remounts the chart.
    function onWarn(message: string) {
      if (props.onWarn) props.onWarn(message);
      else console.warn(message);
    }

    let committedSpec = '';
    let committedRevision: string | number | undefined;
    let committedSequence: MountOptions['sequence'];
    function mountChart() {
      const container = containerRef.value;
      if (!container) return;

      const options: MountOptions = {
        theme: resolveTheme(),
        darkMode: resolveDarkMode(),
        renderer: props.renderer,
        sequence: toRaw(props.sequence),
        get onSequenceDiagnostic() {
          return props.onSequenceDiagnostic;
        },
        onWarn,
        selectionColor: props.selectionColor,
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
        onSelect: (element: ElementRef) => props.onSelect?.(element),
        onDeselect: (element: ElementRef) => props.onDeselect?.(element),
        onPlacementToolChange: (tool) => emit('placement-tool-change', tool),
        interaction: resolveInteractionMode(props),
        ...(props.selectedElement ? { selectedElement: props.selectedElement } : {}),
        rowHover: props.rowHover,
        autoResize: props.autoResize,
        revision: props.revision,
        onEdit: (tx: EditTransaction) => props.onEdit?.(tx),
      };

      instance = createChart(container, props.spec, options);
      committedSpec = JSON.stringify(props.spec);
      committedRevision = props.revision;
      committedSequence = options.sequence;
      syncReader();
      if (props.highlight !== undefined) {
        instance.setHighlight(props.highlight ?? null);
      }
    }

    function destroyChart() {
      readerBinding.detach();
      instance?.destroy();
      instance = null;
    }

    // Expose imperative methods for parent ref access
    expose({
      getSelectedElement(): ElementRef | null {
        return instance?.getSelectedElement() ?? null;
      },
      select(elementRef: ElementRef, options?: SelectOptions): void {
        instance?.select(elementRef, options);
      },
      deselect(): void {
        instance?.deselect();
      },
      get instance() {
        return instance;
      },
    });

    onMounted(() => {
      mountChart();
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

    onUnmounted(() => {
      destroyChart();
    });

    // A structural change mounts the new base and companion together. Otherwise
    // send both to vanilla as one candidate, including a simultaneous revision.
    watch(
      [
        () => JSON.stringify(props.spec),
        () => props.revision,
        () => toRaw(props.sequence),
        () =>
          JSON.stringify([props.rowHover, props.autoResize, props.renderer, props.selectionColor]),
        () => props.spec,
      ],
      ([key, revision, sequence, config], [, , , previousConfig]) => {
        if (!instance) return;
        if (config !== previousConfig) {
          destroyChart();
          mountChart();
          return;
        }
        if (
          key === committedSpec &&
          revision === committedRevision &&
          sequence === committedSequence
        )
          return;
        instance.update(props.spec, {
          highlight: props.highlight,
          sequence: sequence ?? (sequence !== committedSequence ? null : undefined),
          ...(props.selectedElement !== undefined
            ? { selectedElement: props.selectedElement }
            : {}),
          revision,
        });
        committedSpec = key;
        committedRevision = revision;
        committedSequence = sequence;
        syncReader();
      },
    );

    watch(
      () => resolveInteractionMode(props),
      (mode) => {
        if (instance && instance.getInteraction() !== mode) instance.setInteraction(mode);
      },
    );

    // Reapply controlled selection after a mode switch; keep uncontrolled selection.
    watch(
      [() => props.selectedElement, () => resolveInteractionMode(props)],
      ([newVal], [oldVal]) => {
        if (!instance) return;
        if (newVal) {
          instance.select(newVal, { focus: false });
        } else if (oldVal) {
          instance.deselect();
        }
      },
    );

    // Watch highlight prop changes
    watch(
      () => props.highlight,
      (newVal) => {
        if (!instance) return;
        instance.setHighlight(newVal ?? null);
      },
    );

    watch([() => props.reader, () => props.readerSelection], () => syncReader(), { deep: false });

    watch(
      // Structural, so an inline theme object that is re-created each render does not re-apply.
      [() => JSON.stringify(resolveTheme()), () => resolveDarkMode()],
      () => instance?.setTheme({ theme: resolveTheme(), darkMode: resolveDarkMode() }),
    );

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
