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
  /** Optional binding from chartSequence. Replace it to change the sequence. */
  sequence?: MountOptions['sequence'];
  /** Receives diagnostics from the active chart. */
  onSequenceDiagnostic?: MountOptions['onSequenceDiagnostic'];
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
  let chart = $state.raw<ChartInstance | null>(null);
  let player = $state.raw<ChartInstance['sequence']>(null);
  let layout = $state.raw<ChartLayout | null>(null);

  function action(node: HTMLElement) {
    let prevSpec = '';
    let prevSequence: MountOptions['sequence'];
    let mountedConfig = '';
    let mountedAppearance = '';

    // Stable per action and read untracked at call time, so a new function never remounts the chart.
    const onWarn = (message: string) => {
      const handler = untrack(() => options?.()?.onWarn);
      if (handler) handler(message);
      else console.warn(message);
    };

    // A getter can return a fresh options object on any change. Only structural
    // changes require replacing the instance and its playback controller.
    $effect(() => {
      const { sequence, theme, darkMode, renderer, autoResize = true } = options?.() ?? {};
      const currentSpec = spec();
      const specString = JSON.stringify(currentSpec);
      const config = JSON.stringify([renderer, autoResize]);
      const appearance = JSON.stringify([theme, darkMode]);

      untrack(() => {
        if (!chart || mountedConfig !== config) {
          chart?.destroy();
          chart = createChart(node, currentSpec, {
            theme,
            darkMode,
            renderer,
            autoResize,
            sequence,
            onWarn,
            get onSequenceDiagnostic() {
              return untrack(() => options?.()?.onSequenceDiagnostic);
            },
          });
        } else {
          if (appearance !== mountedAppearance) chart.setTheme({ theme, darkMode });
          if (specString !== prevSpec || sequence !== prevSequence) {
            chart.update(currentSpec, {
              sequence: sequence ?? (sequence !== prevSequence ? null : undefined),
            });
          }
        }
        mountedConfig = config;
        mountedAppearance = appearance;
        prevSpec = specString;
        prevSequence = sequence;
        player = chart.sequence;
        layout = chart.layout;
      });
    });

    return {
      destroy() {
        chart?.destroy();
        chart = null;
        player = null;
        layout = null;
      },
    };
  }

  return {
    action,
    get chart() {
      // Re-run subscriptions when an update replaces the player in place.
      void player;
      return chart;
    },
    get layout() {
      return layout;
    },
  };
}
