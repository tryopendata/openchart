/**
 * Vue GeoMap component: a thin wrapper around the vanilla geo map mount.
 *
 * The shared mount binding decides whether a prop change updates, restyles or recreates the
 * map. A theme or dark mode change restyles in place, keeping the camera, focus and a
 * waiting entrance. The reader follows the spec the map accepted.
 */

import type {
  CompileOptions,
  DarkMode,
  GeoMapSpec,
  GeoReaderSelection,
  ReaderChangeMeta,
  ThemeConfig,
} from '@opendata-ai/openchart-core';
import {
  type Camera,
  createGeoMap,
  createGeoReaderBinding,
  type GeoMapCameraChangeMeta,
  type GeoMapInstance,
  type GeoMapMarkEvent,
  type GeoMapMountOptions,
  type GeoReaderOptions,
  type MountFamily,
} from '@opendata-ai/openchart-vanilla';
import { type CSSProperties, defineComponent, h, type PropType, ref, watch } from 'vue';
import { useMountAppearance } from './binding/appearance';
import {
  type DiagnosticCallbacks,
  diagnosticCallbacks,
  diagnosticSinks,
  listensForDiagnostics,
} from './binding/diagnostics';
import { preflightGeoMap } from './binding/preflight';
import { mountTarget, useMountBinding } from './binding/use-mount-binding';

export interface GeoMapProps {
  reader?: false | GeoReaderOptions;
  readerSelection?: GeoReaderSelection;
  labelInventory?: GeoMapMountOptions['labelInventory'];
  spec: GeoMapSpec;
  theme?: ThemeConfig;
  darkMode?: DarkMode;
  /** Receives compile warnings instead of the console. */
  onWarn?: (message: string) => void;
  /** Receives structured theme and compile diagnostics in place of `onWarn`. */
  onDiagnostic?: CompileOptions['onDiagnostic'];
  class?: string;
  style?: string | CSSProperties;
}

export const GeoMap = /* @__PURE__ */ defineComponent({
  name: 'GeoMap',
  props: {
    reader: { type: [Boolean, Object] as PropType<false | GeoReaderOptions>, default: undefined },
    readerSelection: { type: Object as PropType<GeoReaderSelection>, default: undefined },
    labelInventory: {
      type: [Boolean, Object] as PropType<GeoMapMountOptions['labelInventory']>,
      default: undefined,
    },
    spec: {
      type: Object as PropType<GeoMapSpec>,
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
    onWarn: { type: Function as PropType<(message: string) => void>, default: undefined },
    onDiagnostic: {
      type: Function as PropType<CompileOptions['onDiagnostic']>,
      default: undefined,
    },
    class: {
      type: String,
      default: undefined,
    },
    style: {
      type: [String, Object] as PropType<string | CSSProperties>,
      default: undefined,
    },
  },
  emits: {
    'reader-change': (_selection: GeoReaderSelection, _meta: ReaderChangeMeta) => true,
    'mark-click': (_event: GeoMapMarkEvent) => true,
    'mark-hover': (_event: GeoMapMarkEvent | null) => true,
    'camera-change': (_camera: Camera, _meta?: GeoMapCameraChangeMeta) => true,
  },
  setup(props, { emit, expose }) {
    const containerRef = ref<HTMLDivElement | null>(null);
    const readerBinding = createGeoReaderBinding();
    const appearance = useMountAppearance(() => props);

    const family: MountFamily<
      GeoMapInstance,
      GeoMapSpec,
      object,
      { diagnostics: boolean },
      DiagnosticCallbacks
    > = {
      validate: preflightGeoMap,
      create(creation) {
        return createGeoMap(mountTarget(containerRef), creation.spec, {
          ...creation.appearance,
          ...diagnosticSinks(creation.callback, creation.structure?.diagnostics),
          onMarkClick: (feature) => emit('mark-click', feature),
          onMarkHover: (feature) => emit('mark-hover', feature),
          onCameraChange: (camera, meta) =>
            meta ? emit('camera-change', camera, meta) : emit('camera-change', camera),
          autoResize: true,
          labelInventory: props.labelInventory,
          suppressEntrance: creation.suppressEntrance,
        });
      },
    };

    const { binding, instance } = useMountBinding(family, {
      container: containerRef,
      deep: true,
      read: () => ({
        spec: props.spec,
        appearance: appearance(),
        structure: { diagnostics: listensForDiagnostics(props) },
        callbacks: diagnosticCallbacks(props),
      }),
      afterSync: () => syncReader(),
      beforeDispose: () => readerBinding.detach(),
    });

    function syncReader() {
      const map = instance.value;
      const accepted = binding.accepted;
      if (containerRef.value && map && accepted)
        readerBinding.sync(
          containerRef.value,
          map,
          accepted.spec,
          props.reader,
          props.readerSelection,
          (state, meta) => emit('reader-change', state, meta),
        );
    }

    expose({
      /** Resample publisher CSS without changing explicit appearance. */
      refreshTheme(): void {
        instance.value?.refreshTheme();
      },
      get instance() {
        return instance.value ?? null;
      },
    });

    watch(
      () => props.labelInventory,
      (value) => instance.value?.setLabelInventory(value),
    );

    watch([() => props.reader, () => props.readerSelection], () => syncReader(), { deep: false });

    const rootClass = () => {
      const base = 'oc-map-root';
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
