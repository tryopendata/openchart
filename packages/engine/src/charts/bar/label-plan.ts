/** Decisions made before scales/placement; frame owns all resulting reservations. */
import type { MeasureTextFn, ResolvedTheme } from '@opendata-ai/openchart-core';
import type { NormalizedChartSpec } from '../../compiler/types';
import { finiteNumber } from '../../data/finite-number';
import { filterByDensity } from '../_shared/density-filter';
import { resolveRendererKey } from '../post-process';
import { mirrorHalfLabelBand } from './mirror-labels';
import { rankingFits } from './ranking';
import { measureValue } from './value-box';
import { barValueFormatter } from './value-format';

/** Position of each value relative to its mark or figure. */
export type BarLabelPlacement = 'adaptive' | 'inside' | 'outside' | 'column' | 'suppress';
/** A placement decision and the bands it consumes. */
export interface BarLabelPlan {
  rankingFontSize?: number;
  placement: BarLabelPlacement;
  reserveLeft: number;
  reserveRight: number;
  reserveTop: number;
  reserveBottom: number;
  columnWidth: number;
  fallback?: 'column-to-outside' | 'labels-suppressed';
}
/** Figure space and final text metrics for a placement trial. */
export interface BarLabelPlanOptions {
  rankingRows?: number;
  /** Plot width before value-label reservations, after category/axis gutters. */
  availableWidth: number;
  availableHeight?: number;
  /** Actual candidate plot height measured by the shared frame, after every band. */
  plotHeightForPlan?: (plan: BarLabelPlan) => number;
  minPlotWidth?: number;
  minPlotHeight?: number;
  measureText?: MeasureTextFn;
  /** A shared lane must fit the precision and density chosen in each panel. */
  panels?: NormalizedChartSpec['data'][];
  /** Shared figure measurement for aligned facet value columns. */
  columnWidth?: number;
}

function valueBounds(
  spec: NormalizedChartSpec,
  theme: ResolvedTheme,
  options: BarLabelPlanOptions,
  horizontal: boolean,
) {
  const channel = horizontal ? spec.encoding.x : spec.encoding.y;
  if (!channel || !('field' in channel)) return undefined;
  const field = channel.field;
  const color = spec.encoding.color;
  const highlight = spec.labels.highlightedOnly ? spec.highlight : undefined;
  const category = spec.encoding.y;
  const domain =
    options.rankingRows && category?.scale?.domain
      ? new Set(category.scale.domain.map(String))
      : undefined;
  const candidates = (rows: NormalizedChartSpec['data']) => {
    const format = barValueFormatter(
      options.panels ? { ...spec, data: rows } : spec,
      horizontal ? 'x' : 'y',
      theme.locale,
    );
    const values = rows.flatMap((row) => {
      if (domain && !domain.has(String(row[category!.field] ?? ''))) return [];
      if (
        highlight?.length &&
        color &&
        'field' in color &&
        !highlight.includes(String(row[color.field]))
      )
        return [];
      const number = finiteNumber(row[field]);
      return number === undefined ? [] : [{ number, row, format }];
    });
    return filterByDensity(values, spec.labels.density);
  };
  const values = options.panels ? options.panels.flatMap(candidates) : candidates(spec.data);
  const fontSize = spec.labels.fontSize ?? (options.rankingRows ? 14 : horizontal ? 11 : 10);
  let maxWidth = 0;
  let maxHeight = fontSize * 1.2;
  let negativeWidth = 0;
  let positiveWidth = 0;
  let negative = false;
  let positive = false;
  for (const { number, row, format } of values) {
    const text = `${spec.labels.prefix ?? ''}${format(number, row)}${spec.labels.suffix ?? ''}`;
    const measured = measureValue(text, fontSize, theme.fonts.family, options.measureText);
    maxWidth = Math.max(maxWidth, measured.width);
    maxHeight = Math.max(maxHeight, measured.height);
    if (number < 0) {
      negative = true;
      negativeWidth = Math.max(negativeWidth, measured.width);
    } else {
      positive = true;
      positiveWidth = Math.max(positiveWidth, measured.width);
    }
  }
  maxWidth = Math.max(maxWidth, options.columnWidth ?? 0);
  if (values.length === 0) return undefined;
  return { maxWidth, maxHeight, negativeWidth, positiveWidth, negative, positive, fontSize };
}

/**
 * Reserve space for formatted values before computing the final scales.
 * @throws Propagates formatter and text measurement errors.
 */
export function planBarLabels(
  spec: NormalizedChartSpec,
  theme: ResolvedTheme,
  options: BarLabelPlanOptions,
): BarLabelPlan {
  const rendererKey = resolveRendererKey(spec.markType, spec.encoding, spec.markDef);
  // Mirrored bars only place values outside, past the outer end of either half, and always
  // need the band above the plot for the two half labels.
  const mirrored = rendererKey === 'bar-mirror';
  const requested = mirrored ? 'outside' : (spec.labels.placement ?? 'adaptive');
  const empty: BarLabelPlan = {
    placement: requested,
    reserveLeft: 0,
    reserveRight: 0,
    reserveTop: mirrored ? mirrorHalfLabelBand(theme) : 0,
    reserveBottom: 0,
    columnWidth: 0,
  };
  if (
    (!options.rankingRows && requested === 'adaptive') ||
    requested === 'inside' ||
    spec.labels.density === 'none'
  )
    return empty;
  const horizontal = rendererKey === 'bar' || mirrored;
  const bounds = valueBounds(spec, theme, options, horizontal);
  if (!bounds) return empty;
  const { maxWidth, maxHeight, negativeWidth, positiveWidth, negative, positive, fontSize } =
    bounds;
  const minWidth = options.minPlotWidth ?? 60;
  const minHeight = options.minPlotHeight ?? 60;
  const fits = (candidate: BarLabelPlan) =>
    options.availableWidth - candidate.reserveLeft - candidate.reserveRight >= minWidth &&
    (options.availableHeight === undefined ||
      options.availableHeight - candidate.reserveTop - candidate.reserveBottom >= minHeight) &&
    (options.plotHeightForPlan === undefined || options.plotHeightForPlan(candidate) >= minHeight);
  const column = {
    ...empty,
    placement: 'column' as const,
    reserveRight: maxWidth + 12,
    columnWidth: maxWidth,
  };
  if (options.rankingRows) {
    return rankingFits(spec, options, column, maxHeight)
      ? { ...column, rankingFontSize: fontSize }
      : empty;
  }
  if (requested === 'column' && fits(column)) return column;
  // Every mirrored bar reads outward, so both outer ends need room for the widest label.
  const sideReserve = mirrored
    ? { left: maxWidth + 6, right: maxWidth + 6 }
    : { left: negative ? negativeWidth + 6 : 0, right: positive ? positiveWidth + 6 : 0 };
  const outside = {
    ...empty,
    placement: 'outside' as const,
    reserveLeft: horizontal ? sideReserve.left : maxWidth / 2,
    reserveRight: horizontal ? sideReserve.right : maxWidth / 2,
    reserveTop: empty.reserveTop + (!horizontal && positive ? maxHeight + 8 : 0),
    reserveBottom: !horizontal && negative ? maxHeight + 8 : 0,
    ...(requested === 'column' ? { fallback: 'column-to-outside' as const } : {}),
  };
  return fits(outside)
    ? outside
    : { ...empty, placement: 'suppress', fallback: 'labels-suppressed' };
}

/** Keep axis text outside the value-label lane without changing scale/grid positions. */
export function offsetValueLabelAxes(
  axes: {
    x?: import('@opendata-ai/openchart-core').AxisLayout;
    y?: import('@opendata-ai/openchart-core').AxisLayout;
  },
  plan?: BarLabelPlan,
): void {
  if (!plan) return;
  if (axes.x && plan.reserveBottom > 0) {
    axes.x.start.y += plan.reserveBottom;
    axes.x.end.y += plan.reserveBottom;
    if (axes.x.titlePosition) axes.x.titlePosition.y += plan.reserveBottom;
  }
  if (axes.y && plan.reserveLeft > 0) {
    axes.y.start.x -= plan.reserveLeft;
    axes.y.end.x -= plan.reserveLeft;
    if (axes.y.titlePosition) axes.y.titlePosition.x -= plan.reserveLeft;
  }
}

/** Report a forced placement that exhausted its figure budget. */
export function emitValueLabelDiagnostic(
  plan: BarLabelPlan | undefined,
  options: Pick<
    import('@opendata-ai/openchart-core').CompileOptions,
    'width' | 'height' | 'onDiagnostic'
  >,
): void {
  if (!plan?.fallback) return;
  options.onDiagnostic?.({
    code: `layout.value-labels.${plan.fallback}`,
    severity: 'warning',
    status: 'failed',
    path: '/labels/placement',
    viewport: { width: options.width, height: options.height ?? 0 },
    origin: 'author',
    message:
      plan.fallback === 'column-to-outside'
        ? 'The value column cannot retain the minimum plot width; all values use outside placement.'
        : 'Value labels cannot fit while retaining the minimum plot size; values remain available in accessible data and tooltips.',
  });
}
