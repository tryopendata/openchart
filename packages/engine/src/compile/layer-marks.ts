/** Collect each leaf's marks into one paint-ordered list with scoped identities. */
import type { ChartLayout, Mark } from '@opendata-ai/openchart-core';
import { scopeTooltipContent } from '../tooltips/metadata';

/**
 * Paint order controls interaction IDs; authored leaf order controls identity.
 * Copy each leaf's descriptors instead of rebuilding them with the primary
 * encoding, which would replace its formats and transformed observations.
 * `panel` separates marks that repeat a series or category in several facet panels.
 * A single faceted chart has no `leafIndex` and keeps its mark keys.
 */
export function appendLayerMarks(
  layout: Pick<ChartLayout, 'marks' | 'tooltipDescriptors'>,
  leafIndex: number | undefined,
  marks: Mark[],
  tooltips: ChartLayout['tooltipDescriptors'],
  panel?: string,
): void {
  const scope = `layer:${leafIndex}:`;
  const instance = panel === undefined ? '' : `facet:${JSON.stringify(panel)}:`;
  const source = {
    ...(leafIndex === undefined ? {} : { layer: `layer:${leafIndex}` }),
    ...(panel === undefined ? {} : { panel: `facet:${panel}` }),
  };
  for (const [index, mark] of layout.marks.entries()) {
    const content = layout.tooltipDescriptors.get(`${mark.type}-${index}`);
    if (content) tooltips.set(`${mark.type}-${marks.length}`, scopeTooltipContent(content, source));
    if (mark.type === 'line' || mark.type === 'area')
      for (const point of mark.dataPoints ?? [])
        if (point.tooltip) point.tooltip = scopeTooltipContent(point.tooltip, source);
    if (leafIndex === undefined) {
      marks.push(mark);
      continue;
    }
    const key = `${scope}${mark.type}:${instance}${mark.key !== undefined ? `key:${mark.key}` : `index:${index}`}`;
    marks.push({
      ...mark,
      key,
      ...((mark.type === 'line' || mark.type === 'area') && mark.pointKeys
        ? { pointKeys: mark.pointKeys.map((pointKey) => `${scope}${instance}${pointKey}`) }
        : {}),
    });
  }
}
