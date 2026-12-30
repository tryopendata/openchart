/** Format the original numbers behind bar and column labels, including stack shares. */

import type { EndpointLabelContent, MeasureTextFn, RectMark } from '@opendata-ai/openchart-core';
import { formatLabelValue } from '../_shared/format-label-value';
import type { BarLabelPlacement } from './label-plan';
import type { OverlayLabelSlot } from './overlay';
import type { BarValueFormatter } from './value-format';

/** Label content and placement resolved before value shaping. */
export interface ValueOptions {
  simple?: boolean;
  grouped?: boolean;
  content?: EndpointLabelContent;
  labelField?: string;
  /** Per-stack totals of a normalized stack; labels then show each segment's share. */
  stackTotals?: Map<string, number>;
  placement?: BarLabelPlacement;
  /** The uncovered part of each overlaid bar. */
  overlay?: Map<RectMark, OverlayLabelSlot>;
  columnWidth?: number;
  measureText?: MeasureTextFn;
  surface?: string;
}

/** Suffix multipliers mirroring core's abbreviateNumber output (K/M/B/T). */
const SUFFIX_MULTIPLIERS: Record<string, number> = {
  K: 1_000,
  M: 1_000_000,
  B: 1_000_000_000,
  T: 1_000_000_000_000,
};

/**
 * Parse a numeric string that may include comma separators and/or a
 * K/M/B/T abbreviation suffix (as produced by `abbreviateNumber`).
 * Returns NaN when the string cannot be parsed.
 */
function parseDisplayNumber(raw: string): number {
  // Normalize Unicode minus (U+2212, produced by d3-format) to ASCII hyphen-minus
  const trimmed = raw.trim().replace(/\u2212/g, '-');
  if (!trimmed) return NaN;

  // Check for trailing abbreviation suffix (case-insensitive)
  const last = trimmed[trimmed.length - 1].toUpperCase();
  const multiplier = SUFFIX_MULTIPLIERS[last];
  if (multiplier) {
    const numPart = trimmed.slice(0, -1).replace(/,/g, '');
    const n = Number(numPart);
    return Number.isNaN(n) ? NaN : n * multiplier;
  }

  // Strip literal % suffix (e.g., from "+.0f%" d3-format strings)
  if (last === '%') {
    return Number(trimmed.slice(0, -1).replace(/,/g, ''));
  }

  // No suffix — strip commas and parse
  return Number(trimmed.replace(/,/g, ''));
}

/**
 * Use the raw value for the sign even if the formatted run has a prefix or rounds to zero.
 * @throws Propagates formatter errors.
 */
export function formattedValues(
  marks: RectMark[],
  valueField: string | undefined,
  formatter: BarValueFormatter | null | undefined,
  prefix: string | undefined,
  suffix: string | undefined,
  options: ValueOptions,
) {
  return marks.flatMap((mark) => {
    let value = valueField != null ? Number(mark.data[valueField]) : NaN;
    if (options.stackTotals && mark.stackGroup !== undefined) {
      const total = options.stackTotals.get(mark.stackGroup) ?? 0;
      value = total > 0 ? value / total : 0;
    }

    let formatted: string;
    if (Number.isFinite(value)) {
      formatted = formatter ? formatter(value, mark.data) : formatLabelValue(value);
    } else {
      const label = mark.aria.label;
      if (!label?.includes(':')) return [];
      const raw = label.slice(label.lastIndexOf(':') + 1).trim();
      if (!raw) return [];
      value = parseDisplayNumber(raw);
      formatted = formatter && Number.isFinite(value) ? formatter(value, mark.data) : raw;
    }
    let text = (prefix ?? '') + formatted + (suffix ?? '');
    if (options.content && options.content !== 'value') {
      const label = mark.seriesKey ?? String(mark.data[options.labelField ?? ''] ?? '');
      text = options.content === 'label' ? label : `${label} ${text}`;
    }
    return [{ mark, text, negative: value < 0 }];
  });
}
