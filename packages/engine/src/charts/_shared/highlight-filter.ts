import type { Mark } from '@opendata-ai/openchart-core';

/** Keep label candidates for highlighted series or categories; absent highlight is a pass-through. */
export function filterHighlighted<T extends Mark>(
  marks: T[],
  highlight: readonly string[] | undefined,
  colorField: string | undefined,
): T[] {
  if (!highlight?.length) return marks;
  const selected = new Set(highlight);
  return marks.filter((mark) => {
    const series = 'seriesKey' in mark ? mark.seriesKey : undefined;
    const value = colorField && !Array.isArray(mark.data) ? mark.data?.[colorField] : undefined;
    return selected.has(series ?? String(value));
  });
}
