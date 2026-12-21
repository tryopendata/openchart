/**
 * Series visibility on a playback chart: toggled series hide their keys' elements by style,
 * so axes, scales and color slots stay frozen, as in Gapminder.
 */
import type { ChartPlayback } from '@opendata-ai/openchart-engine';

/** Marks and name labels share the color field selected for this frame's breakpoint. */
export function hiddenSeriesKeys(
  playback: ChartPlayback,
  hiddenSeries: readonly string[],
): Set<string> {
  const color = playback.frame.spec.encoding.color;
  const keys = new Set<string>();
  if (!color || !('field' in color) || hiddenSeries.length === 0) return keys;
  const hidden = new Set(hiddenSeries);
  for (const mark of playback.base.marks) {
    if (mark.key === undefined || !('data' in mark)) continue;
    const row = Array.isArray(mark.data) ? mark.data[0] : mark.data;
    const value = (row as Record<string, unknown> | undefined)?.[color.field];
    if (value != null && hidden.has(String(value))) keys.add(String(mark.key));
  }
  return keys;
}

/**
 * Hide every element drawn for a key in `hiddenKeys` (its `[data-key]` marks and its
 * `[data-trail-key]` trail) and show the rest. Only `style.display` is touched; the frame
 * and trail writers never write it, so hiding holds through playback.
 */
export function applySeriesHiding(svg: SVGElement, hiddenKeys: ReadonlySet<string>): void {
  for (const element of svg.querySelectorAll<SVGElement>('[data-key], [data-trail-key]')) {
    const key = element.getAttribute('data-key') ?? element.getAttribute('data-trail-key');
    element.style.display = key !== null && hiddenKeys.has(key) ? 'none' : '';
  }
}
