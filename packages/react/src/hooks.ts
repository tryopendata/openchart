/**
 * React hooks for chart lifecycle and dark mode resolution.
 *
 * useChart: manual control over a chart instance (for advanced usage).
 * useDarkMode: resolves the DarkMode preference to a boolean.
 */

import type { ChartInput, ChartLayout, DarkMode, LayerInput } from '@opendata-ai/openchart-core';
import type { ChartInstance, MountOptions } from '@opendata-ai/openchart-vanilla';
import { useEffect, useRef, useState } from 'react';
import { useMountAppearance } from './binding/appearance';
import { useBoundMount } from './binding/use-bound-mount';
import { chartFamily } from './families/chart';

// ---------------------------------------------------------------------------
// useChart
// ---------------------------------------------------------------------------

export interface UseChartOptions {
  /** Handle rejected spec updates in place. Without a handler React receives the error. */
  onInvalidSpec?: (error: Error) => void;
  /** Optional binding from chartSequence. Replace it to change the sequence. */
  sequence?: MountOptions['sequence'];
  /** Receives diagnostics from the active chart. */
  onSequenceDiagnostic?: MountOptions['onSequenceDiagnostic'];
  /** Theme overrides, composed over the nearest VizThemeProvider's theme per leaf. */
  theme?: MountOptions['theme'];
  /** Dark mode setting. Overrides the nearest VizThemeProvider's mode. */
  darkMode?: MountOptions['darkMode'];
  /** Observe container resizes. Defaults to true. */
  autoResize?: boolean;
  /** Rendering backend for point marks; see the vanilla `MountOptions.renderer`. */
  renderer?: MountOptions['renderer'];
  /** Receives compile warnings instead of the console; see the vanilla `MountOptions.onWarn`. */
  onWarn?: MountOptions['onWarn'];
  /** Receives structured warnings in place of `onWarn`; see the vanilla `MountOptions.onDiagnostic`. */
  onDiagnostic?: MountOptions['onDiagnostic'];
}

export interface UseChartReturn {
  /** Ref to attach to the container div. */
  ref: React.RefObject<HTMLDivElement | null>;
  /** The chart instance (null until mounted). */
  chart: ChartInstance | null;
  /** The layout the chart last committed, including resizes and restyles (null until mounted). */
  layout: ChartLayout | null;
}

/**
 * Hook for manual chart lifecycle control.
 *
 * Attach the returned ref to a container div. The chart mounts automatically, updates
 * when the spec changes, and publishes every committed layout.
 *
 * @param spec - The visualization spec.
 * @param options - Mount options.
 * @returns { ref, chart, layout }
 */
export function useChart(spec: ChartInput | LayerInput, options?: UseChartOptions): UseChartReturn {
  const [layout, setLayout] = useState<ChartLayout | null>(null);
  const appearance = useMountAppearance(options?.theme, options?.darkMode);
  const listeners = useRef(options);
  listeners.current = options;
  const mount = useBoundMount(
    (container) =>
      chartFamily(container, {
        // The family always passes handler wrappers, so never let the mount infer edit mode.
        creation: () => ({ interaction: 'read' }),
        listens: (key) => Boolean(listeners.current?.[key]),
      }),
    {
      spec,
      appearance,
      structure: { renderer: options?.renderer, autoResize: options?.autoResize },
      cues: { sequence: options?.sequence ?? null },
      callbacks: {
        onWarn: options?.onWarn ?? console.warn,
        onDiagnostic: options?.onDiagnostic,
        onSequenceDiagnostic: options?.onSequenceDiagnostic,
        onLayoutChange: setLayout,
      },
    },
    {
      onInvalidSpec: options?.onInvalidSpec,
      // A new instance's first layout is read once; later commits arrive through onLayoutChange.
      onSync: (action, chart) => {
        if (action === 'create' || action === 'recreate') setLayout(chart.layout);
      },
    },
  );
  useEffect(() => () => setLayout(null), []);

  return { ref: mount.containerRef, chart: mount.instance(), layout };
}

// ---------------------------------------------------------------------------
// useDarkMode
// ---------------------------------------------------------------------------

/**
 * Resolve a DarkMode preference to a boolean.
 *
 * - "force" -> true
 * - "off" -> false
 * - "auto" -> matches system preference (reactive to changes)
 *
 * @param mode - The dark mode preference.
 * @returns Whether dark mode is active.
 */
export function useDarkMode(mode?: DarkMode): boolean {
  const [isDark, setIsDark] = useState(() => resolveInitial(mode));

  useEffect(() => {
    if (mode !== 'auto') {
      setIsDark(mode === 'force');
      return;
    }

    if (typeof window === 'undefined' || !window.matchMedia) {
      setIsDark(false);
      return;
    }

    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    setIsDark(mq.matches);

    const handler = (e: MediaQueryListEvent) => setIsDark(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, [mode]);

  return isDark;
}

function resolveInitial(mode?: DarkMode): boolean {
  if (mode === 'force') return true;
  if (mode === 'off' || mode === undefined) return false;
  // "auto"
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  }
  return false;
}
