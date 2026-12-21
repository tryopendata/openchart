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

import type { ChartInput, ChartLayout, LayerInput } from '@opendata-ai/openchart-core';
import type { ChartInstance, MountOptions } from '@opendata-ai/openchart-vanilla';
import { providedAppearance } from '../binding/appearance.js';
import { chartFamily } from '../binding/chart.js';
import { bindMount } from '../binding/mount.svelte.js';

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
  /** Receives structured theme and layout diagnostics in place of `onWarn`. */
  onDiagnostic?: MountOptions['onDiagnostic'];
}

export interface UseChartReturn {
  /** Svelte action to attach to a container div. */
  action: (node: HTMLElement) => { destroy: () => void };
  /** The chart instance (null until mounted). */
  readonly chart: ChartInstance | null;
  /**
   * The layout the chart last committed (null until mounted). Follows resizes, font loads,
   * restyles and accepted updates; a rejected update leaves the previous layout.
   */
  readonly layout: ChartLayout | null;
}

/**
 * Mounts a chart on the node the returned action is attached to.
 *
 * Spec, theme and sequence changes update or restyle the live chart; only `renderer` and
 * `autoResize` recreate it. Call during component initialisation: the nearest
 * `VizThemeProvider` supplies the theme beneath `options().theme`.
 *
 * @throws From the action's effect, the chart's `Invalid spec:` error for a rejected spec;
 *   the last valid chart and its layout stay.
 */
export function useChart(
  spec: () => ChartInput | LayerInput,
  options?: () => UseChartOptions | undefined,
): UseChartReturn {
  let chart = $state.raw<ChartInstance | null>(null);
  let player = $state.raw<ChartInstance['sequence']>(null);
  let layout = $state.raw<ChartLayout | null>(null);
  const appearanceOf = providedAppearance();

  function action(node: HTMLElement) {
    // Removing the companion option removes the companion; it doesn't just stop controlling it.
    let sequenceSeen = false;

    bindMount(
      (latest) =>
        chartFamily(latest, {
          host: () => node,
          interaction: () => 'read',
          selectedElement: () => undefined,
        }),
      () => {
        const opts = options?.() ?? {};
        if (opts.sequence) sequenceSeen = true;
        return {
          spec: spec(),
          appearance: appearanceOf({ theme: opts.theme, darkMode: opts.darkMode }),
          structure: { renderer: opts.renderer, autoResize: opts.autoResize ?? true },
          cues: { sequence: opts.sequence ?? (sequenceSeen ? null : undefined) },
          callbacks: {
            onSequenceDiagnostic: opts.onSequenceDiagnostic,
            onWarn: opts.onWarn,
            onDiagnostic: opts.onDiagnostic,
            onLayoutChange: (next: ChartLayout) => {
              layout = next;
            },
          },
        };
      },
      (binding) => {
        const live = binding.instance ?? null;
        // A new chart's first layout is read once; later ones arrive through onLayoutChange.
        if (live !== chart) layout = live?.layout ?? null;
        chart = live;
        player = live?.sequence ?? null;
      },
    );

    $effect(() => () => {
      chart = null;
      player = null;
      layout = null;
    });

    return {
      destroy() {
        // The binding's effect teardown destroys the chart.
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
