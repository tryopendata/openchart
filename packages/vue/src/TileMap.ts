/**
 * Vue TileMap component: a thin wrapper around the vanilla tile map mount.
 *
 * The shared mount binding decides whether a prop change updates, restyles or recreates the
 * tile map. A theme or dark mode change restyles in place, keeping focus and a waiting
 * entrance.
 */

import type {
  CompileOptions,
  DarkMode,
  ThemeConfig,
  TileMapSpec,
} from '@opendata-ai/openchart-core';
import {
  createTileMap,
  type MountFamily,
  type TileMapInstance,
} from '@opendata-ai/openchart-vanilla';
import { type CSSProperties, defineComponent, h, type PropType, ref } from 'vue';
import { useMountAppearance } from './binding/appearance';
import {
  type DiagnosticCallbacks,
  diagnosticCallbacks,
  diagnosticSinks,
  listensForDiagnostics,
} from './binding/diagnostics';
import { preflightTileMap } from './binding/preflight';
import { mountTarget, useMountBinding } from './binding/use-mount-binding';

export interface TileMapTileEvent {
  stateCode: string;
  stateName: string;
  value: number | null;
  data: Record<string, unknown>;
}

export interface TileMapProps {
  spec: TileMapSpec;
  theme?: ThemeConfig;
  darkMode?: DarkMode;
  /** Receives compile warnings instead of the console. */
  onWarn?: (message: string) => void;
  /** Receives structured theme and compile diagnostics in place of `onWarn`. */
  onDiagnostic?: CompileOptions['onDiagnostic'];
  class?: string;
  style?: string | CSSProperties;
}

export const TileMap = /* @__PURE__ */ defineComponent({
  name: 'TileMap',
  props: {
    spec: {
      type: Object as PropType<TileMapSpec>,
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
    'tile-click': (_tile: TileMapTileEvent) => true,
    'tile-hover': (_tile: TileMapTileEvent | null) => true,
  },
  setup(props, { emit, expose }) {
    const containerRef = ref<HTMLDivElement | null>(null);
    const appearance = useMountAppearance(() => props);

    const family: MountFamily<
      TileMapInstance,
      TileMapSpec,
      object,
      { diagnostics: boolean },
      DiagnosticCallbacks
    > = {
      validate: preflightTileMap,
      create(creation) {
        return createTileMap(mountTarget(containerRef), creation.spec, {
          ...creation.appearance,
          ...diagnosticSinks(creation.callback, creation.structure?.diagnostics),
          onTileClick: (tile: TileMapTileEvent) => emit('tile-click', tile),
          onTileHover: (tile: TileMapTileEvent | null) => emit('tile-hover', tile),
          autoResize: true,
          suppressEntrance: creation.suppressEntrance,
        });
      },
    };

    const { instance } = useMountBinding(family, {
      container: containerRef,
      deep: true,
      read: () => ({
        spec: props.spec,
        appearance: appearance(),
        structure: { diagnostics: listensForDiagnostics(props) },
        callbacks: diagnosticCallbacks(props),
      }),
    });

    expose({
      /** Resample publisher CSS without changing explicit appearance. */
      refreshTheme(): void {
        instance.value?.refreshTheme();
      },
      get instance() {
        return instance.value ?? null;
      },
    });

    const rootClass = () => {
      const base = 'oc-tilemap-root';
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
