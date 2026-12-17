/** Place horizontal values in their reserved column or relative to the bar end. */
import type {
  LabelDensity,
  NumberFormatter,
  Rect,
  RectMark,
  ResolvedLabel,
} from '@opendata-ai/openchart-core';
import { filterByDensity } from '../_shared/density-filter';
import { barLabelInk } from './label-ink';
import { measureValue, placeValues, type ValueBox } from './value-box';
import { formattedValues, type ValueOptions } from './value-text';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Sum of each stack's positive segment values, keyed by stack group. */
export function stackTotals(marks: RectMark[], valueField: string): Map<string, number> {
  const totals = new Map<string, number>();
  for (const mark of marks) {
    if (mark.stackGroup === undefined) continue;
    const value = Math.max(0, Number(mark.data[valueField]) || 0);
    totals.set(mark.stackGroup, (totals.get(mark.stackGroup) ?? 0) + value);
  }
  return totals;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const LABEL_FONT_SIZE = 11;
const LABEL_FONT_WEIGHT = 600;
const LABEL_PADDING = 6;
const MIN_WIDTH_FOR_INSIDE_LABEL = 40;

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Resolve bar labels in mark order, including hidden collision candidates.
 * @throws Propagates formatter and text measurement errors.
 */
export function computeBarLabels(
  marks: RectMark[],
  chartArea: Rect,
  density: LabelDensity = 'auto',
  labelFormatter?: NumberFormatter | null,
  labelPrefix?: string,
  valueField?: string,
  labelColor?: string,
  darkMode = false,
  fontSize?: number,
  labelSuffix?: string,
  fontFamily = 'system-ui, -apple-system, sans-serif',
  options: ValueOptions = {},
): ResolvedLabel[] {
  if (options.placement === 'suppress') return [];
  const values = formattedValues(
    filterByDensity(marks, density),
    valueField,
    labelFormatter,
    labelPrefix,
    labelSuffix,
    options,
  );
  const size = fontSize ?? LABEL_FONT_SIZE;
  const boxes = values.map(({ mark, text, negative }): ValueBox => {
    const { width, height } = measureValue(text, size, fontFamily, options.measureText);
    const position = barPosition(mark, chartArea, width, height, negative, options);
    return {
      ...position,
      text,
      width,
      height,
      priority: 'data',
      style: {
        fontFamily,
        fontSize: size,
        fontWeight: LABEL_FONT_WEIGHT,
        fill: barLabelInk(mark, position.inside, labelColor, darkMode, options.surface),
        lineHeight: 1.2,
        textAnchor: position.textAnchor,
        dominantBaseline: 'central',
        fontVariant: 'tabular-nums',
      },
    };
  });
  // Unstacked values stay on their rows or hide; stacks and the value column keep their nudges.
  const rows =
    options.placement !== 'column' && !marks.some((mark) => mark.stackGroup !== undefined);
  return placeValues(boxes, rows);
}

function barPosition(
  mark: RectMark,
  area: Rect,
  width: number,
  height: number,
  negative: boolean,
  options: ValueOptions,
) {
  const placement = options.placement ?? 'adaptive';
  const wideEnough = width <= mark.width - 2 * LABEL_PADDING;
  const inside =
    placement === 'inside' ||
    (placement === 'adaptive' && mark.width >= MIN_WIDTH_FOR_INSIDE_LABEL && wideEnough);
  const anchorY = mark.y + (mark.height - height) / 2;
  const right = area.x + area.width;
  if (placement === 'column') {
    const anchorX = right + 12 + (options.columnWidth ?? width) - width;
    return { anchorX, anchorY, inside, fits: true, textAnchor: 'end' as const };
  }
  const stacked = mark.stackGroup !== undefined;
  if (inside) {
    const fits = placement !== 'inside' || (wideEnough && height <= mark.height);
    if (stacked)
      return {
        anchorX: mark.x + (mark.width - width) / 2,
        anchorY,
        inside,
        fits,
        textAnchor: 'middle' as const,
      };
    const anchorX = negative ? mark.x + LABEL_PADDING : mark.x + mark.width - LABEL_PADDING - width;
    const textAnchor = negative ? ('start' as const) : ('end' as const);
    return { anchorX, anchorY, inside, fits, textAnchor };
  }
  const anchorX = negative
    ? Math.min(mark.x, right) - LABEL_PADDING - width
    : Math.max(mark.x + mark.width, area.x) + LABEL_PADDING;
  const fits =
    placement !== 'adaptive' ||
    ((!stacked || wideEnough) && anchorX >= area.x && anchorX + width <= right);
  const textAnchor = negative ? ('end' as const) : ('start' as const);
  return { anchorX, anchorY, inside, fits, textAnchor };
}
