/** Fit and position column values above, below or inside their marks. */

import type {
  LabelDensity,
  MeasureTextFn,
  Rect,
  RectMark,
  ResolvedLabel,
} from '@opendata-ai/openchart-core';
import type { NormalizedChartSpec } from '../../compiler/types';
import { filterByDensity } from '../_shared/density-filter';
import { isAuthoredStack, resolveBarArrangement } from '../bar/arrangement';
import { barLabelInk } from '../bar/label-ink';
import type { BarLabelPlacement } from '../bar/label-plan';
import type { OverlayLabelSlot } from '../bar/overlay';
import { measureValue, placeValues } from '../bar/value-box';
import type { BarValueFormatter } from '../bar/value-format';
import { formattedValues, type ValueOptions } from '../bar/value-text';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const LABEL_FONT_SIZE = 10;
const LABEL_FONT_WEIGHT = 600;
const LABEL_OFFSET_Y = 8;
/** Vertical padding inside a stacked segment, above and below the label. */
const LABEL_PADDING_Y = 2;

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Resolve column labels in mark order, including hidden collision candidates.
 * @throws Propagates formatter and text measurement errors.
 */
export function computeColumnLabels(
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
  const placement = options.placement ?? 'adaptive';
  const values = formattedValues(
    filterByDensity(marks, density),
    valueField,
    labelFormatter,
    labelPrefix,
    labelSuffix,
    options,
  );
  const size =
    fontSize ??
    (options.simple && !options.placement
      ? fittedSize(values, chartArea, fontFamily, options.measureText)
      : LABEL_FONT_SIZE);
  const candidates = values.map(({ mark, text, negative }) => {
    const { width, height } = measureValue(text, size, fontFamily, options.measureText);
    const slot = options.overlay?.get(mark);
    const inside =
      placement === 'inside' ||
      ((mark.stackGroup !== undefined || slot?.beyond !== undefined) && placement === 'adaptive');
    const surface = slot?.backdrop ?? options.surface;
    const fill = barLabelInk(mark, inside, labelColor, darkMode, surface);
    const box = slot
      ? overlayBox(slot, inside, negative, width, height)
      : columnBox(mark, inside, negative, width, height, placement);
    return {
      ...box,
      inside,
      text,
      width,
      height,
      priority: 'data' as const,
      style: {
        fontFamily,
        fontSize: size,
        fontWeight: LABEL_FONT_WEIGHT,
        fill,
        lineHeight: 1.2,
        textAnchor: 'middle' as const,
        fontVariant: 'tabular-nums' as const,
      },
    };
  });
  return placeValues(candidates);
}

function columnBox(
  mark: RectMark,
  inside: boolean,
  negative: boolean,
  width: number,
  height: number,
  placement: BarLabelPlacement,
) {
  const anchorX = mark.x + (mark.width - width) / 2;
  if (inside) {
    const fits =
      height <= mark.height - 2 * LABEL_PADDING_Y &&
      (placement !== 'inside' || width <= mark.width - 4);
    return { anchorX, anchorY: mark.y + (mark.height - height) / 2, fits };
  }
  const anchorY = negative
    ? mark.y + mark.height + LABEL_OFFSET_Y
    : mark.y - LABEL_OFFSET_Y - height;
  return { anchorX, anchorY, fits: true };
}

/** An overlaid column's value sits just inside its end, or past it where no longer column is near. */
function overlayBox(
  { visible, beyond }: OverlayLabelSlot,
  inside: boolean,
  negative: boolean,
  width: number,
  height: number,
) {
  const box = columnBox(visible, inside, negative, width, height, inside ? 'inside' : 'outside');
  if (!inside) {
    const fits = beyond === undefined || LABEL_OFFSET_Y + height + LABEL_PADDING_Y <= beyond;
    return { ...box, fits };
  }
  const anchorY = negative
    ? visible.y + visible.height - LABEL_PADDING_Y - height
    : visible.y + LABEL_PADDING_Y;
  return { ...box, anchorY };
}

const LARGE_SIZE = 13;
const COLUMN_GAP = 2;

function fittedSize(
  values: { mark: RectMark; text: string; negative: boolean }[],
  area: Rect,
  fontFamily: string,
  measureText?: MeasureTextFn,
) {
  const centers: number[] = [];
  let widest = 0;
  for (const { mark, text, negative } of values) {
    const { width, height } = measureValue(text, LARGE_SIZE, fontFamily, measureText);
    const center = mark.x + mark.width / 2;
    if (center - width / 2 < area.x || center + width / 2 > area.x + area.width)
      return LABEL_FONT_SIZE;
    if (negative && mark.y + mark.height + LABEL_OFFSET_Y + height > area.y + area.height)
      return LABEL_FONT_SIZE;
    if (!negative && mark.y - area.y < LABEL_OFFSET_Y + height) return LABEL_FONT_SIZE;
    centers.push(center);
    widest = Math.max(widest, width);
  }
  centers.sort((a, b) => a - b);
  return centers.some((center, i) => i > 0 && center - centers[i - 1] < widest + COLUMN_GAP)
    ? LABEL_FONT_SIZE
    : LARGE_SIZE;
}

/** Only categorical columns with a single value per band can use the larger type. */
export function simpleColumns(spec: NormalizedChartSpec): boolean {
  const { x, color, y2 } = spec.encoding;
  return (
    !color &&
    !y2 &&
    !isAuthoredStack(resolveBarArrangement(spec.encoding)) &&
    (x?.type === 'nominal' || x?.type === 'ordinal') &&
    (!spec.labels.content || spec.labels.content === 'value') &&
    spec.display !== 'sparkline'
  );
}
