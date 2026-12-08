/**
 * useChart: composable for manual chart lifecycle control.
 *
 * Provides a template ref to attach to a container div. The chart
 * mounts automatically and updates when the spec changes.
 */

import type {
  ChartLayout,
  ChartSpec,
  DarkMode,
  LayerSpec,
  ThemeConfig,
} from '@opendata-ai/openchart-core';
import { type ChartInstance, createChart, type MountOptions } from '@opendata-ai/openchart-vanilla';
import { onMounted, onUnmounted, type Ref, ref, type ShallowRef, shallowRef, watch } from 'vue';

export interface UseChartOptions {
  /** Theme overrides. */
  theme?: ThemeConfig;
  /** Dark mode setting. */
  darkMode?: DarkMode;
  /** Observe container resizes. Defaults to true. */
  autoResize?: boolean;
  /** Rendering backend for point marks; see the vanilla `MountOptions.renderer`. */
  renderer?: MountOptions['renderer'];
  /** Receives compile warnings instead of the console; see the vanilla `MountOptions.onWarn`. */
  onWarn?: MountOptions['onWarn'];
}

export interface UseChartReturn {
  /** Template ref to attach to the container div. */
  containerRef: Ref<HTMLDivElement | null>;
  /** The chart instance (null until mounted). */
  chart: ShallowRef<ChartInstance | null>;
  /** The current compiled layout (null until mounted). */
  layout: ShallowRef<ChartLayout | null>;
}

/**
 * Composable for manual chart lifecycle control.
 *
 * Attach the returned containerRef to a container div via `ref="containerRef"`.
 * The chart mounts automatically and updates when the spec changes.
 */
export function useChart(
  spec: Ref<ChartSpec | LayerSpec>,
  options?: UseChartOptions,
): UseChartReturn {
  const containerRef = ref<HTMLDivElement | null>(null);
  const chart = shallowRef<ChartInstance | null>(null);
  const layout = shallowRef<ChartLayout | null>(null);

  // Stable per composable and read at call time, so it never triggers a remount.
  function onWarn(message: string) {
    if (options?.onWarn) options.onWarn(message);
    else console.warn(message);
  }

  function mount() {
    const container = containerRef.value;
    if (!container) return;

    const mountOpts: MountOptions = {
      theme: options?.theme,
      darkMode: options?.darkMode,
      autoResize: options?.autoResize,
      renderer: options?.renderer,
      onWarn,
    };

    const instance = createChart(container, spec.value, mountOpts);
    chart.value = instance;
    layout.value = instance.layout;
  }

  function destroy() {
    chart.value?.destroy();
    chart.value = null;
    layout.value = null;
  }

  onMounted(() => {
    mount();
  });

  onUnmounted(() => {
    destroy();
  });

  // Update on spec change
  watch(spec, (newSpec) => {
    const instance = chart.value;
    if (!instance) return;
    instance.update(newSpec);
    layout.value = instance.layout;
  });

  return {
    containerRef,
    chart,
    layout,
  };
}
