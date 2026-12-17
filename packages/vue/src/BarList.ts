/**
 * Vue BarList component: a thin wrapper around the vanilla bar list mount.
 *
 * The shared mount binding decides whether a prop change updates, restyles or recreates the
 * bar list. A theme or dark mode change restyles in place, keeping focus and a waiting
 * entrance.
 */

import type {
  BarListSpec,
  CompileOptions,
  DarkMode,
  ThemeConfig,
} from '@opendata-ai/openchart-core';
import {
  type BarListInstance,
  createBarList,
  type MountFamily,
} from '@opendata-ai/openchart-vanilla';
import { type CSSProperties, defineComponent, h, type PropType, ref } from 'vue';
import { useMountAppearance } from './binding/appearance';
import {
  type DiagnosticCallbacks,
  diagnosticCallbacks,
  diagnosticSinks,
  listensForDiagnostics,
} from './binding/diagnostics';
import { preflightBarList } from './binding/preflight';
import { mountTarget, useMountBinding } from './binding/use-mount-binding';

export interface BarListRowEvent {
  label: string;
  value: number;
  data: Record<string, unknown>;
}

export interface BarListProps {
  spec: BarListSpec;
  theme?: ThemeConfig;
  darkMode?: DarkMode;
  /** Receives compile warnings instead of the console. */
  onWarn?: (message: string) => void;
  /** Receives structured theme and compile diagnostics in place of `onWarn`. */
  onDiagnostic?: CompileOptions['onDiagnostic'];
  class?: string;
  style?: string | CSSProperties;
}

export const BarList = /* @__PURE__ */ defineComponent({
  name: 'BarList',
  props: {
    spec: {
      type: Object as PropType<BarListSpec>,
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
    'row-click': (_row: BarListRowEvent) => true,
    'row-hover': (_row: BarListRowEvent | null) => true,
  },
  setup(props, { emit, expose }) {
    const containerRef = ref<HTMLDivElement | null>(null);
    const appearance = useMountAppearance(() => props);

    const family: MountFamily<
      BarListInstance,
      BarListSpec,
      object,
      { diagnostics: boolean },
      DiagnosticCallbacks
    > = {
      validate: preflightBarList,
      create(creation) {
        return createBarList(mountTarget(containerRef), creation.spec, {
          ...creation.appearance,
          ...diagnosticSinks(creation.callback, creation.structure?.diagnostics),
          onRowClick: (row: BarListRowEvent) => emit('row-click', row),
          onRowHover: (row: BarListRowEvent | null) => emit('row-hover', row),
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
      const base = 'oc-barlist-root';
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
