/**
 * React hooks for chart lifecycle and dark mode resolution.
 *
 * useChart: manual control over a chart instance (for advanced usage).
 * useDarkMode: resolves the DarkMode preference to a boolean.
 */

import type { ChartLayout, ChartSpec, DarkMode, LayerSpec } from '@opendata-ai/openchart-core';
import { type ChartInstance, createChart, type MountOptions } from '@opendata-ai/openchart-vanilla';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useSpecUpdate } from './use-spec-update';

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
  /** Ref to attach to the container div. */
  ref: React.RefObject<HTMLDivElement | null>;
  /** The chart instance (null until mounted). */
  chart: ChartInstance | null;
  /** The current compiled layout (null until mounted). */
  layout: ChartLayout | null;
}

/**
 * Hook for manual chart lifecycle control.
 *
 * Attach the returned ref to a container div. The chart mounts
 * automatically and updates when the spec changes.
 *
 * @param spec - The visualization spec.
 * @param options - Mount options.
 * @returns { ref, chart, layout }
 */
export function useChart(spec: ChartSpec | LayerSpec, options?: UseChartOptions): UseChartReturn {
  const submit = useSpecUpdate(options?.onInvalidSpec);
  const ref = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<ChartInstance | null>(null);
  const [layout, setLayout] = useState<ChartLayout | null>(null);
  const specRef = useRef<string>('');
  const { sequence, theme, darkMode } = options ?? {};
  const sequenceRef = useRef(sequence);
  const publishedLayout = useRef<ChartLayout | null>(null);
  const appearanceRef = useRef('');
  const diagnosticRef = useRef(options?.onSequenceDiagnostic);
  diagnosticRef.current = options?.onSequenceDiagnostic;
  // Read through a ref so a new function identity never recreates the chart.
  const onWarnRef = useRef(options?.onWarn);
  onWarnRef.current = options?.onWarn;
  const stableOnWarn = useCallback((message: string) => {
    if (onWarnRef.current) onWarnRef.current(message);
    else console.warn(message);
  }, []);

  // Mount / unmount
  // biome-ignore lint/correctness/useExhaustiveDependencies: spec intentionally excluded - spec changes handled via update() in the update effect
  useEffect(() => {
    const container = ref.current;
    if (!container) return;

    const mountOpts: MountOptions = {
      theme,
      darkMode,
      sequence,
      get onSequenceDiagnostic() {
        return diagnosticRef.current;
      },
      autoResize: options?.autoResize,
      renderer: options?.renderer,
      onWarn: stableOnWarn,
    };

    const chart = createChart(container, spec, mountOpts);
    chartRef.current = chart;
    setLayout(chart.layout);
    specRef.current = JSON.stringify(spec);
    sequenceRef.current = sequence;
    appearanceRef.current = JSON.stringify([theme, darkMode]);

    return () => {
      chart.destroy();
      chartRef.current = null;
      setLayout(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [options?.autoResize, options?.renderer, stableOnWarn]);

  useEffect(() => {
    const chart = chartRef.current;
    const appearance = JSON.stringify([theme, darkMode]);
    if (!chart || appearance === appearanceRef.current) return;
    chart.setTheme({ theme, darkMode });
    appearanceRef.current = appearance;
    setLayout(chart.layout);
  }, [theme, darkMode]);

  // Sequence bindings are opaque. A fresh binding is a replacement, even with the same base.
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;

    const specString = JSON.stringify(spec);
    // Publishing a layout renders the caller again. An inline binding created
    // during that render must not trigger a second replacement and render loop.
    const publishing = publishedLayout.current !== layout;
    publishedLayout.current = layout;
    const previousBinding = sequenceRef.current;
    const duplicate =
      publishing &&
      typeof previousBinding?.matches === 'function' &&
      previousBinding.matches(sequence);
    const sequenceChanged = previousBinding !== sequence && !duplicate;
    const specChanged = specString !== specRef.current;
    if (specChanged || sequenceChanged) {
      const previous = chart.sequence;
      if (
        !submit(() =>
          chart.update(spec, { sequence: sequence ?? (sequenceChanged ? null : undefined) }),
        )
      )
        return;
      specRef.current = specString;
      sequenceRef.current = sequence;
      if (specChanged || previous !== chart.sequence) setLayout(chart.layout);
    }
  }, [spec, sequence, layout, submit]);

  return {
    ref,
    chart: chartRef.current,
    get layout() {
      return chartRef.current?.layout ?? layout;
    },
  };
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
