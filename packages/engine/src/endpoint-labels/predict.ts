/** Measure endpoint columns from source observations before the plot and marks exist. */

import type { MeasureTextFn, ResolvedTheme } from '@opendata-ai/openchart-core';
import { formatDate } from '@opendata-ai/openchart-core';
import type { NormalizedChartSpec } from '../compiler/types';
import { type ResolvedScaleType, resolveTemporalScaleType } from '../layout/scales';
import {
  countColorSeries,
  endpointLabelsExplicitlyOn,
  isStackedArea,
  isStackedColumn,
  resolveSuppression,
} from '../legend/suppression';
import {
  ENDPOINT_GAP,
  ENDPOINT_SWATCH_SIZE,
  ENDPOINT_WRAP_WIDTH_DEFAULT,
  endpointTrailingPadding,
} from './constants';
import {
  composeEndpointText,
  endpointNamesOnly,
  formatEndpointValue,
  measureEndpointText,
  resolveEndpointContent,
} from './format';
import { endpointFormatter } from './formatter';
import { type EndpointRowsLookup, endpointSourceRows } from './source';

/**
 * Width needed for the swatch, wrapped text and trailing padding.
 *
 * @param rowsFor - The layout plan's row lookup; without one the rows are prepared afresh.
 */
export function predictEndpointLabelsWidth(
  spec: NormalizedChartSpec,
  theme: ResolvedTheme,
  measureText?: MeasureTextFn,
  xScaleType?: ResolvedScaleType,
  rowsFor: EndpointRowsLookup = endpointSourceRows,
): number {
  return predictEndpointLabelsSize(spec, theme, measureText, xScaleType, false, rowsFor).width;
}

/**
 * Maximum column width and sum of entry heights and sweep gaps on the taller side.
 * Only the rows come from `rowsFor`; text is measured on every call, so scale
 * type, names-only fitting, locale and fonts always apply.
 *
 * @param rowsFor - The layout plan's row lookup; without one the rows are prepared afresh.
 */
export function predictEndpointLabelsSize(
  spec: NormalizedChartSpec,
  theme: ResolvedTheme,
  measureText?: MeasureTextFn,
  xScaleType?: ResolvedScaleType,
  forceNamesOnly = false,
  rowsFor: EndpointRowsLookup = endpointSourceRows,
): { width: number; height: number; hasVisibleEntries: boolean } {
  const empty = { width: 0, height: 0, hasVisibleEntries: false };
  if (
    spec.markType !== 'line' &&
    spec.markType !== 'area' &&
    !(isStackedColumn(spec) && endpointLabelsExplicitlyOn(spec))
  )
    return empty;
  const suppression = resolveSuppression(spec, {
    seriesCount: countColorSeries(spec),
    labelsHiddenByStrategy: false,
  });
  if (!suppression.showEndpointLabels) return empty;
  if (xScaleType === undefined && spec.encoding.x?.type === 'temporal')
    xScaleType =
      spec.encoding.x.scale?.type ?? resolveTemporalScaleType(spec.encoding.x, spec.data);

  const namesOnly = forceNamesOnly || endpointNamesOnly(spec);
  const config = typeof spec.endpointLabels === 'object' ? spec.endpointLabels : undefined;
  const wrapWidth = config?.width ?? ENDPOINT_WRAP_WIDTH_DEFAULT;

  const valueField = config?.valueField ?? spec.encoding.y?.field;
  const groups = rowsFor(spec);
  if (isStackedArea(spec) && groups.size < (spec.highlight?.length ? 1 : 2)) return empty;
  const sideRows = (side: 'leading' | 'trailing') =>
    Array.from(groups, ([name, rows]) => ({
      name,
      row: rows[side === 'leading' ? 0 : rows.length - 1],
    }));
  const displayed = sideRows('trailing');
  if (config?.ends === 'both') displayed.push(...sideRows('leading'));
  const formatter = endpointFormatter(
    spec,
    displayed.map(({ row }) => row[valueField ?? '']),
    theme.locale,
  );
  const xField = spec.encoding.x?.field ?? '';
  // Unstacked highlights stack only their primary names; muted names take free gaps or drop.
  const highlight = spec.highlight ?? [];
  const stacksInColumn = (name: string) =>
    isStackedArea(spec) || highlight.length === 0 || highlight.includes(name);
  const measureSide = (side: 'leading' | 'trailing') => {
    const content = namesOnly ? 'label' : resolveEndpointContent(config?.content, side);
    const rows = sideRows(side);
    const qualify =
      !namesOnly &&
      (config?.placement === 'interior' ||
        new Set(rows.map(({ row }) => String(row[xField]))).size > 1);
    let width = 0;
    let height = 0;
    for (const { name, row } of rows) {
      const raw = row[valueField ?? ''];
      const formatted = formatEndpointValue(
        typeof raw === 'number' || typeof raw === 'string' ? raw : null,
        formatter,
      );
      const label = content ? composeEndpointText(content, name, formatted) : name;
      const x = row[xField];
      const date = qualify
        ? spec.encoding.x?.type === 'temporal'
          ? xScaleType &&
            formatDate(x as Date | string | number, theme.locale, undefined, xScaleType === 'utc')
          : String(x)
        : undefined;
      const entry = measureEndpointText(
        label,
        content ? '' : formatted,
        date,
        wrapWidth,
        theme,
        measureText,
      );
      width = Math.max(width, entry.width);
      if (stacksInColumn(name)) height += entry.height + theme.spacing.endpointEntryGap;
    }
    return { width, height };
  };

  const trailing = measureSide('trailing');
  const leading = isEndsBoth(spec) ? measureSide('leading') : empty;
  const textWidth = Math.max(trailing.width, leading.width);
  return {
    width: Math.max(
      ENDPOINT_SWATCH_SIZE + ENDPOINT_GAP + textWidth + endpointTrailingPadding(spec.frame?.right),
      32,
    ),
    height: Math.max(trailing.height, leading.height),
    // A fully hidden set still needs the legend, even if its measured column fits.
    hasVisibleEntries: [...groups.keys()].some((name) => !spec.hiddenSeries?.includes(name)),
  };
}

/**
 * Returns true when the spec requests both-ends endpoint labels.
 * Used by `computeDimensions` to also reserve left margin space.
 */
export function isEndsBoth(spec: NormalizedChartSpec): boolean {
  const ep = spec.endpointLabels;
  return typeof ep === 'object' && ep != null && ep.ends === 'both';
}
