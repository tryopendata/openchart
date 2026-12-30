import type { FieldFormatContext, NumberFormatter } from '@opendata-ai/openchart-core';
import {
  buildD3Formatter,
  computeFieldFormatContext,
  defaultNumberFormatter,
  formatNumber,
  resolveNumberFormatter,
} from '@opendata-ai/openchart-core';
import type { NormalizedChartSpec } from '../compiler/types';
import { sharedFractionDigits } from './value-precision';

export interface FieldFormatOptions {
  locale?: string;
  surfaceFormat?: string;
  channelFormat?: string;
  values?: Iterable<unknown>;
  context?: FieldFormatContext;
  surface?: 'chart' | 'table';
  step?: number;
}

/**
 * The values of one or more fields that decide how a chart prints them. They come from every row
 * of the figure, so hiding a series or splitting into panels never rewrites a label.
 */
export function formatValues(
  spec: Pick<NormalizedChartSpec, 'data' | 'formatData'>,
  ...fields: string[]
): unknown[] {
  return fields.flatMap((field) => (spec.formatData ?? spec.data).map((row) => row[field]));
}

export function resolveFieldFormatter(opts: FieldFormatOptions): NumberFormatter {
  const surfFmt = opts.surfaceFormat || undefined;
  const chanFmt = opts.channelFormat || undefined;
  const shareDigits = !opts.context && opts.surface !== 'table';
  // The extent and precision both need the values, which may come from a generator.
  const values =
    shareDigits && opts.values && !Array.isArray(opts.values)
      ? Array.from(opts.values)
      : opts.values;
  const ctx: FieldFormatContext = opts.context
    ? { ...opts.context }
    : computeFieldFormatContext(values ?? [], opts.surface);
  if (opts.locale !== undefined) ctx.locale = opts.locale;
  if (opts.step != null) ctx.step = opts.step;
  if (opts.surface) ctx.surface = opts.surface;
  const fmt = resolveNumberFormatter(surfFmt ?? chanFmt, ctx);
  if (fmt) return fmt;
  if (shareDigits && values) ctx.fractionDigits = sharedFractionDigits(values);
  return defaultNumberFormatter(ctx);
}

/**
 * Formats one field's values in full, for tooltips and readouts that never abbreviate. Uses the
 * authored format, else the decimals the field's values share. A value from outside `values` that
 * needs more decimals keeps them.
 */
export function resolveExactFormatter(
  values: Iterable<unknown>,
  format: string | undefined,
  locale?: string,
): NumberFormatter {
  const authored = buildD3Formatter(format, locale);
  if (authored) return authored;
  const digits = sharedFractionDigits(values);
  const shared = defaultNumberFormatter({ locale, fractionDigits: digits });
  return (value) =>
    digits !== undefined &&
    Math.abs(value) < 1000 &&
    Number(value.toFixed(digits)) === Number(value.toFixed(2))
      ? shared(value)
      : formatNumber(value, locale);
}
