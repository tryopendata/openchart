import type { FieldFormatContext, NumberFormatter } from '@opendata-ai/openchart-core';
import {
  computeFieldFormatContext,
  defaultNumberFormatter,
  resolveNumberFormatter,
} from '@opendata-ai/openchart-core';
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
