/**
 * Vue Sankey component: a thin wrapper around the vanilla Sankey mount.
 *
 * The shared mount binding decides whether a prop change updates, restyles or recreates the
 * Sankey. A theme or dark mode change restyles in place, keeping focus and a waiting
 * entrance.
 */

import type {
  CompileOptions,
  DarkMode,
  SankeySpec,
  ThemeConfig,
} from '@opendata-ai/openchart-core';
import {
  createSankey,
  type MountFamily,
  type SankeyInstance,
} from '@opendata-ai/openchart-vanilla';
import { type CSSProperties, defineComponent, h, type PropType, ref } from 'vue';
import { useMountAppearance } from './binding/appearance';
import {
  type DiagnosticCallbacks,
  diagnosticCallbacks,
  diagnosticSinks,
  listensForDiagnostics,
} from './binding/diagnostics';
import { preflightSankey } from './binding/preflight';
import { mountTarget, useMountBinding } from './binding/use-mount-binding';

export interface SankeyProps {
  spec: SankeySpec;
  theme?: ThemeConfig;
  darkMode?: DarkMode;
  /** Receives compile warnings instead of the console. */
  onWarn?: (message: string) => void;
  /** Receives structured theme and compile diagnostics in place of `onWarn`. */
  onDiagnostic?: CompileOptions['onDiagnostic'];
  class?: string;
  style?: string | CSSProperties;
}

export const Sankey = /* @__PURE__ */ defineComponent({
  name: 'Sankey',
  props: {
    spec: {
      type: Object as PropType<SankeySpec>,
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
    'node-click': (_node: Record<string, unknown>) => true,
    'link-click': (_link: Record<string, unknown>) => true,
    'node-hover': (_node: Record<string, unknown> | null) => true,
    'link-hover': (_link: Record<string, unknown> | null) => true,
  },
  setup(props, { emit, expose }) {
    const containerRef = ref<HTMLDivElement | null>(null);
    const appearance = useMountAppearance(() => props);

    const family: MountFamily<
      SankeyInstance,
      SankeySpec,
      object,
      { diagnostics: boolean },
      DiagnosticCallbacks
    > = {
      validate: preflightSankey,
      create(creation) {
        return createSankey(mountTarget(containerRef), creation.spec, {
          ...creation.appearance,
          ...diagnosticSinks(creation.callback, creation.structure?.diagnostics),
          onNodeClick: (node: Record<string, unknown>) => emit('node-click', node),
          onLinkClick: (link: Record<string, unknown>) => emit('link-click', link),
          onNodeHover: (node: Record<string, unknown> | null) => emit('node-hover', node),
          onLinkHover: (link: Record<string, unknown> | null) => emit('link-hover', link),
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
      const base = 'oc-sankey-root';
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
