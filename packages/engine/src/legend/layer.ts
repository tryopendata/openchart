/** Choose figure keys from the prepared leaves that actually encode color or size. */
import type { LegendEntry } from '@opendata-ai/openchart-core';
import type { NormalizedChartSpec } from '../compiler/types';
import { computeLegendContent, measureCategoricalLegendContent } from './compute';

type Arguments = Parameters<typeof computeLegendContent>;
/** Merge entries before wrapping, limiting and reserving the figure legend. */
export function layerLegendContent(leaves: NormalizedChartSpec[], args: Arguments) {
  const [figure, strategy, theme, width, height, watermark, measure, demoted, inset] = args;
  const entries = new Map<string, LegendEntry>();
  let config: NormalizedChartSpec['legend'] | undefined;
  for (const [index, source] of leaves.entries()) {
    const leaf = index === 0 ? figure : source;
    const content = computeLegendContent(
      leaf,
      strategy,
      theme,
      width,
      height,
      watermark,
      measure,
      demoted,
      inset,
    );
    if (content.continuous) return content;
    if (!content.entries.length) continue;
    const full = computeLegendContent(
      {
        ...leaf,
        legend: {
          ...leaf.legend,
          show: true,
          symbolLimit: Number.MAX_SAFE_INTEGER,
          maxRows: Number.MAX_SAFE_INTEGER,
        },
      },
      strategy,
      theme,
      width,
      height,
      watermark,
      measure,
      demoted,
      inset,
    );
    for (const entry of full.entries)
      if (!entries.has(entry.label)) entries.set(entry.label, entry);
    config = { ...config, ...leaf.legend };
  }
  if (!entries.size) return computeLegendContent(...args);
  return measureCategoricalLegendContent(
    [...entries.values()],
    { ...figure.legend, ...config },
    strategy,
    theme,
    width,
    height,
    watermark,
    measure,
    inset,
  );
}
