/**
 * useChart: composable for manual chart lifecycle control.
 *
 * Returns a Svelte action function for use with `use:chart` directive
 * and exposes the chart instance and compiled layout.
 *
 * Usage:
 * ```svelte
 * <script>
 *   const { action, chart, layout } = useChart(spec);
 * </script>
 * <div use:action></div>
 * ```
 *
 * Uses .svelte.ts extension so runes ($state, $effect) work outside
 * .svelte components.
 */

import type { ChartLayout, ChartSpec, LayerSpec } from '@opendata-ai/openchart-core';
import { type ChartInstance, createChart, type MountOptions } from '@opendata-ai/openchart-vanilla';
import { untrack } from 'svelte';

export interface UseChartOptions {
  /** Theme overrides. */
  theme?: MountOptions['theme'];
  /** Dark mode setting. */
  darkMode?: MountOptions['darkMode'];
  /** Observe container resizes. Defaults to true. */
  autoResize?: boolean;
  /** Rendering backend for point marks; see the vanilla `MountOptions.renderer`. */
  renderer?: MountOptions['renderer'];
  /** Receives compile warnings instead of the console; see the vanilla `MountOptions.onWarn`. */
  onWarn?: MountOptions['onWarn'];
}

export interface UseChartReturn {
  /** Svelte action to attach to a container div. */
  action: (node: HTMLElement) => { destroy: () => void };
  /** The chart instance (null until mounted). */
  readonly chart: ChartInstance | null;
  /** The current compiled layout (null until mounted). */
  readonly layout: ChartLayout | null;
}

export function useChart(
  spec: () => ChartSpec | LayerSpec,
  options?: () => UseChartOptions | undefined,
): UseChartReturn {
  let chart = $state<ChartInstance | null>(null);
  let layout = $state<ChartLayout | null>(null);

  function action(node: HTMLElement) {
    let prevSpec = '';

    // Stable per action and read untracked at call time, so a new function never remounts the chart.
    const onWarn = (message: string) => {
      const handler = untrack(() => options?.()?.onWarn);
      if (handler) handler(message);
      else console.warn(message);
    };

    // Effect 1: Mount/recreate on option changes
    $effect(() => {
      const opts = options?.();

      const mountOpts: MountOptions = {
        theme: opts?.theme,
        darkMode: opts?.darkMode,
        autoResize: opts?.autoResize ?? true,
        renderer: opts?.renderer,
        onWarn,
      };

      // Read spec without tracking
      const currentSpec = untrack(() => spec());

      const instance = createChart(node, currentSpec, mountOpts);
      chart = instance;
      layout = instance.layout;
      prevSpec = JSON.stringify(currentSpec);

      return () => {
        instance.destroy();
        chart = null;
        layout = null;
      };
    });

    // Effect 2: Update on spec change
    $effect(() => {
      const currentSpec = spec();
      if (!chart) return;

      const specString = JSON.stringify(currentSpec);
      if (specString !== prevSpec) {
        prevSpec = specString;
        chart.update(currentSpec);
        layout = chart.layout;
      }
    });

    return {
      destroy() {
        // $effect cleanup handles teardown
      },
    };
  }

  return {
    action,
    get chart() {
      return chart;
    },
    get layout() {
      return layout;
    },
  };
}
