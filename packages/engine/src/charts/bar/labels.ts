/** Place horizontal values in their reserved column or relative to the bar end. */

import type { LabelDensity, Rect, RectMark, ResolvedLabel } from '@opendata-ai/openchart-core';
import { textAscent } from '@opendata-ai/openchart-core';
import { filterByDensity } from '../_shared/density-filter';
import { barLabelInk } from './label-ink';
import { measureValue, placeValues, type ValueBox } from './value-box';
import type { BarValueFormatter } from './value-format';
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

/** Default horizontal value size, also used when allocating grouped rows. */
export const LABEL_FONT_SIZE = 11;
const MIN_GROUPED_LABEL_SIZE = 9;
const LABEL_FONT_WEIGHT = 600;
const LABEL_PADDING = 6;
const MIN_WIDTH_FOR_INSIDE_LABEL = 40;

// The distance between rows, not the painted thickness (which can be fixed),
// determines how large neighboring values can be. Data order may differ from y order.
function groupedLabelSize(marks: RectMark[]): number {
  const centers = marks.map((mark) => mark.y + mark.height / 2).sort((a, b) => a - b);
  let size = LABEL_FONT_SIZE;
  for (let i = 1; i < centers.length; i++) {
    size = Math.min(size, Math.floor(centers[i] - centers[i - 1]));
  }
  return Math.max(MIN_GROUPED_LABEL_SIZE, size);
}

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
  labelFormatter?: BarValueFormatter | null,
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
  const { grouped } = options;
  const size = fontSize ?? (grouped ? groupedLabelSize(marks) : LABEL_FONT_SIZE);
  const boxes = values.map(({ mark, text, negative }): ValueBox => {
    const { width, height: measured } = measureValue(text, size, fontFamily, options.measureText);
    // Centrally aligned values can share the default line leading. Keep
    // larger host measurements intact when testing both the row and fill.
    const compact = grouped && measured === size * 1.2;
    const height = compact ? size : measured;
    const tallEnough = !grouped || (compact ? textAscent(size) : height) <= mark.height;
    const slot = options.placement === 'column' ? undefined : options.overlay?.get(mark);
    const position = barPosition(
      slot?.visible ?? mark,
      chartArea,
      width,
      height,
      negative,
      options,
      tallEnough,
      slot?.beyond,
    );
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
        fill: barLabelInk(
          mark,
          position.inside,
          labelColor,
          darkMode,
          slot?.backdrop ?? options.surface,
        ),
        lineHeight: grouped ? height / size : 1.2,
        textAnchor: position.textAnchor,
        dominantBaseline: 'central',
        fontVariant: 'tabular-nums',
      },
    };
  });
  // Moving a value off its row can associate it with another series.
  return placeValues(boxes, true);
}

function barPosition(
  mark: RectMark,
  area: Rect,
  width: number,
  height: number,
  negative: boolean,
  options: ValueOptions,
  tallEnough: boolean,
  /** Room before a longer bar's end, when an overlaid bar sits in front of one. */
  beyond?: number,
) {
  const placement = options.placement ?? 'adaptive';
  const wideEnough = width <= mark.width - 2 * LABEL_PADDING;
  const inside =
    placement === 'inside' ||
    (placement === 'adaptive' &&
      tallEnough &&
      mark.width >= MIN_WIDTH_FOR_INSIDE_LABEL &&
      wideEnough);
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
  const roomy =
    beyond === undefined ||
    (placement !== 'adaptive' && height <= mark.height && width + 2 * LABEL_PADDING <= beyond);
  const fits =
    roomy &&
    (placement !== 'adaptive' ||
      ((!stacked || wideEnough) && anchorX >= area.x && anchorX + width <= right));
  const textAnchor = negative ? ('end' as const) : ('start' as const);
  return { anchorX, anchorY, inside, fits, textAnchor };
}
