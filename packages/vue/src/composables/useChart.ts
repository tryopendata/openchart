/**
 * useChart: composable for manual chart lifecycle control.
 *
 * Provides a template ref to attach to a container div. The chart mounts automatically and
 * shares the chart family with `<Chart>`, so the two make the same update, restyle and
 * recreation decisions.
 */

import type {
  ChartLayout,
  ChartSpec,
  CompileOptions,
  DarkMode,
  LayerSpec,
  ThemeConfig,
} from '@opendata-ai/openchart-core';
import type { ChartInstance, MountOptions } from '@opendata-ai/openchart-vanilla';
import { type Ref, ref, type ShallowRef, shallowRef, toRaw, triggerRef } from 'vue';
import { useMountAppearance } from '../binding/appearance';
import { chartFamily } from '../binding/chart-family';
import { diagnosticCallbacks, listensForDiagnostics } from '../binding/diagnostics';
import { useMountBinding } from '../binding/use-mount-binding';

export interface UseChartOptions {
  /** Optional binding from chartSequence. Replace it to change the sequence. */
  sequence?: MountOptions['sequence'];
  /** Receives diagnostics from the active chart. */
  onSequenceDiagnostic?: MountOptions['onSequenceDiagnostic'];
  /** Theme overrides, composed over the nearest VizThemeProvider. */
  theme?: ThemeConfig;
  /** Dark mode setting. Wins over the provider's. */
  darkMode?: DarkMode;
  /** Observe container resizes. Defaults to true. */
  autoResize?: boolean;
  /** Rendering backend for point marks; see the vanilla `MountOptions.renderer`. */
  renderer?: MountOptions['renderer'];
  /** Receives compile warnings instead of the console; see the vanilla `MountOptions.onWarn`. */
  onWarn?: MountOptions['onWarn'];
  /** Receives structured theme and compile diagnostics in place of `onWarn`. */
  onDiagnostic?: CompileOptions['onDiagnostic'];
}

export interface UseChartReturn {
  /** Template ref to attach to the container div. */
  containerRef: Ref<HTMLDivElement | null>;
  /** The chart instance (null until mounted). */
  chart: ShallowRef<ChartInstance | null>;
  /**
   * The chart's committed layout (null until mounted). It follows every reflow the chart
   * commits, including resizes, font loads, CSS refreshes and `setTheme` called directly on
   * the instance. A rejected update leaves it unchanged.
   */
  layout: ShallowRef<ChartLayout | null>;
}

/**
 * Composable for manual chart lifecycle control.
 *
 * Attach the returned containerRef to a container div via `ref="containerRef"`. The chart
 * follows the spec ref: replacing its value, or `triggerRef` after an in-place edit, updates
 * the chart. A reactive `options` object is followed too.
 */
export function useChart(
  spec: Ref<ChartSpec | LayerSpec>,
  options?: UseChartOptions,
): UseChartReturn {
  const containerRef = ref<HTMLDivElement | null>(null);
  const chart = shallowRef<ChartInstance | null>(null);
  const layout = shallowRef<ChartLayout | null>(null);
  const appearance = useMountAppearance(() => options ?? {});
  // Identifies the newest instance, so a replaced chart can't publish its layout.
  let generation = 0;

  const family = chartFamily(containerRef, {
    listensForSequence: () => Boolean(options?.onSequenceDiagnostic),
    options() {
      const owner = ++generation;
      return {
        onLayoutChange(next) {
          if (owner === generation) layout.value = next;
        },
      };
    },
  });

  let player: ChartInstance['sequence'] = null;
  useMountBinding(family, {
    container: containerRef,
    deep: false,
    read: () => ({
      spec: spec.value,
      appearance: appearance(),
      structure: {
        renderer: options?.renderer,
        autoResize: options?.autoResize,
        diagnostics: listensForDiagnostics(options ?? {}),
      },
      cues: { sequence: toRaw(options?.sequence) ?? null },
      callbacks: {
        ...diagnosticCallbacks(options ?? {}),
        onSequenceDiagnostic: options?.onSequenceDiagnostic,
      },
    }),
    afterSync(instance) {
      const created = instance !== (chart.value ?? undefined);
      chart.value = instance ?? null;
      // Later layouts arrive through onLayoutChange; a new chart's first one is read here.
      if (created) layout.value = instance?.layout ?? null;
      // The player is a getter on the same instance, so tell readers of chart.value.
      const next = instance?.sequence ?? null;
      if (next !== player && !created) triggerRef(chart);
      player = next;
    },
    beforeDispose() {
      generation++;
      chart.value = null;
      layout.value = null;
    },
  });

  return {
    containerRef,
    chart,
    layout,
  };
}
