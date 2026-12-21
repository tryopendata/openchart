/**
 * Runtime legend-toggle state for a chart mount. Toggles layer over the
 * authored `hiddenSeries`: a runtime hide adds to it, a runtime show of an
 * authored-hidden series overrides it. A new spec clears both.
 */

import type { Annotation, ChartInput, ChartLayout, LayerInput } from '@opendata-ai/openchart-core';

import { readerChart } from '@opendata-ai/openchart-engine/internal';

type MountSpec = ChartInput | LayerInput;

export interface SeriesVisibility {
  /** The spec with runtime toggles applied (text annotations drop while any series is hidden). */
  apply<T extends { hiddenSeries?: string[]; annotations?: Annotation[] }>(spec: T): T;
  /**
   * Toggle one series. Returns whether it is now hidden, or null when the
   * toggle was refused because it would hide the last visible series.
   */
  toggle(spec: MountSpec, layout: ChartLayout, series: string): boolean | null;
  /** Drop every runtime toggle. */
  clear(): void;
}

export function createSeriesVisibility(): SeriesVisibility {
  const runtimeHiddenSeries = new Set<string>();
  const runtimeShownSeries = new Set<string>();

  function apply<T extends { hiddenSeries?: string[]; annotations?: Annotation[] }>(spec: T): T {
    if (runtimeHiddenSeries.size === 0 && runtimeShownSeries.size === 0) return spec;
    const userHidden = spec.hiddenSeries ?? [];
    const finalHidden = new Set<string>(userHidden);
    for (const s of runtimeHiddenSeries) finalHidden.add(s);
    for (const s of runtimeShownSeries) finalHidden.delete(s);
    const out: T = { ...spec, hiddenSeries: Array.from(finalHidden) };
    if (finalHidden.size > 0 && spec.annotations) {
      const filtered = spec.annotations.filter((a) => a.type !== 'text');
      out.annotations = filtered.length > 0 ? filtered : undefined;
    }
    return out;
  }

  function isHidden(spec: MountSpec, series: string): boolean {
    if (runtimeShownSeries.has(series)) return false;
    if (runtimeHiddenSeries.has(series)) return true;
    const userHidden = spec.hiddenSeries ?? [];
    return userHidden.includes(series);
  }

  function toggle(spec: MountSpec, layout: ChartLayout, series: string): boolean | null {
    const wasHidden = isHidden(spec, series);
    if (!wasHidden) {
      // Playback keeps even hidden marks in its base. Check their identities against
      // the toggles, including series omitted from a truncated or excluded legend.
      const visible = new Set<string>();
      for (const mark of layout.marks) {
        if ('seriesKey' in mark && mark.seriesKey !== undefined && !isHidden(spec, mark.seriesKey))
          visible.add(mark.seriesKey);
      }
      // A waffle cell carries its row but has no series key. Count categories
      // on the drawn cells, including those excluded from the legend.
      if (!visible.size && layout.marks.some((mark) => mark.type === 'rect' && mark.cell)) {
        const color = readerChart(spec, layout.dimensions.width)?.encoding.color;
        if (color && 'field' in color && (color.type === 'nominal' || color.type === 'ordinal')) {
          for (const mark of layout.marks) {
            if (mark.type === 'rect' && mark.cell)
              visible.add(String(mark.data[color.field] ?? ''));
          }
        }
      }
      // Some mark types and faceted layouts only expose series through their legend.
      if (!visible.size && 'entries' in layout.legend && layout.legend.channel !== 'size') {
        for (const entry of layout.legend.entries)
          if (!entry.overflow && entry.active !== false) visible.add(entry.label);
      }
      if (visible.has(series) && visible.size === 1) return null;
    }
    if (wasHidden) {
      runtimeHiddenSeries.delete(series);
      const userHidden = spec.hiddenSeries ?? [];
      if (userHidden.includes(series)) runtimeShownSeries.add(series);
    } else {
      runtimeShownSeries.delete(series);
      runtimeHiddenSeries.add(series);
    }
    return !wasHidden;
  }

  function clear(): void {
    runtimeHiddenSeries.clear();
    runtimeShownSeries.clear();
  }

  return { apply, toggle, clear };
}
