/**
 * Locale-aware number and date formatting utilities.
 *
 * Uses d3-format and d3-time-format for formatting,
 * with convenience wrappers for common patterns.
 */

import { format as d3Format } from 'd3-format';
import type { timeFormat, utcFormat } from 'd3-time-format';
import { LOCALE_DEFINITIONS } from './definitions';
import {
  getNumberLocale,
  getTimeLocale,
  getTimeLocaleForTag,
  localeTag,
  numberFormatter,
} from './format-locale';
import type { SupportedLocale } from './supported';

// ---------------------------------------------------------------------------
// Cached d3-format instances
// ---------------------------------------------------------------------------

// US module-level caching assumes the d3-format/d3-time-format default locale;
// consumer `formatDefaultLocale()` calls are unsupported (verified: no
// callers of formatDefaultLocale exist in this codebase).
const FORMAT_INTEGER = /* @__PURE__ */ d3Format(',');
const FORMAT_TINY = /* @__PURE__ */ d3Format('.2~r');
const FORMAT_DECIMAL = /* @__PURE__ */ d3Format(',.2f');
const FORMAT_FIXED = [
  /* @__PURE__ */ d3Format(',.0f'),
  /* @__PURE__ */ d3Format(',.1f'),
  FORMAT_DECIMAL,
] as const;
const FORMAT_ABBREV_MANTISSA = /* @__PURE__ */ d3Format('.1~f');
const FORMAT_PERCENT_FRACTION = /* @__PURE__ */ d3Format('.1~%');
const FORMAT_PERCENT_RAW = /* @__PURE__ */ d3Format(',.1~f');
const FORMAT_CURRENCY_INTEGER = /* @__PURE__ */ d3Format('$,');
const FORMAT_CURRENCY_DECIMAL = /* @__PURE__ */ d3Format('$,.2f');
const FORMAT_STEP_FRACTION = [
  /* @__PURE__ */ d3Format('.0~f'),
  /* @__PURE__ */ d3Format('.1~f'),
  /* @__PURE__ */ d3Format('.2~f'),
] as const;
const FORMAT_STEP_PRECISION = [
  /* @__PURE__ */ d3Format(',.0~f'),
  /* @__PURE__ */ d3Format(',.1~f'),
  /* @__PURE__ */ d3Format(',.2~f'),
  /* @__PURE__ */ d3Format(',.3~f'),
] as const;

// ---------------------------------------------------------------------------
// Number formatting
// ---------------------------------------------------------------------------

/**
 * Format a number with locale-appropriate separators.
 *
 * Uses d3-format under the hood. Default format: comma-separated
 * with auto-precision (e.g. 1500000 -> "1,500,000").
 *
 * @param value - The number to format.
 * @param locale - Formatting locale tag or bare-language alias.
 */
export function formatNumber(value: number, locale?: string): string {
  if (!Number.isFinite(value)) return String(value);
  if (Number.isInteger(value)) {
    return numberFormatter(FORMAT_INTEGER, ',', locale)(value);
  }
  if (Math.abs(value) < 0.005) {
    return numberFormatter(FORMAT_TINY, '.2~r', locale)(value);
  }
  return numberFormatter(FORMAT_DECIMAL, ',.2f', locale)(value);
}

/** Preserve String(value)'s precision and grouping while localizing its decimal symbol. */
export function formatRawNumber(value: number | string, locale?: string): string {
  const tag = localeTag(locale);
  const { decimal, minus } = LOCALE_DEFINITIONS[tag].number;
  const text = String(value).replace('.', decimal);
  // en-US keeps the module-level d3 default, which prints an ASCII hyphen.
  return tag !== 'en-US' && text.startsWith('-') ? minus + text.slice(1) : text;
}

// ---------------------------------------------------------------------------
// Number abbreviation
// ---------------------------------------------------------------------------

const UNIT_TABLE: Array<{ threshold: number; suffix: string; divisor: number }> = [
  { threshold: 1_000_000_000_000, suffix: 'T', divisor: 1_000_000_000_000 },
  { threshold: 1_000_000_000, suffix: 'B', divisor: 1_000_000_000 },
  { threshold: 1_000_000, suffix: 'M', divisor: 1_000_000 },
  { threshold: 1_000, suffix: 'k', divisor: 1_000 },
];

function unitFor(abs: number): { suffix: string; divisor: number } {
  for (const entry of UNIT_TABLE) {
    if (abs >= entry.threshold) return entry;
  }
  return { suffix: '', divisor: 1 };
}

function fractionDigits(x: number): number {
  const a = Math.abs(x);
  for (let p = 0; p <= 3; p++) {
    const scaled = a * 10 ** p;
    if (Math.abs(scaled - Math.round(scaled)) < 1e-9) return p;
  }
  return 4;
}

/** Abbreviate a number; uses locale-specific symbols. */
export function abbreviateNumber(value: number, locale?: string): string {
  if (!Number.isFinite(value)) return String(value);

  const absValue = Math.abs(value);
  const sign = value < 0 ? '-' : '';

  for (let i = 0; i < UNIT_TABLE.length; i++) {
    const { threshold, suffix, divisor } = UNIT_TABLE[i];
    if (absValue >= threshold) {
      const mantissa = numberFormatter(FORMAT_ABBREV_MANTISSA, '.1~f', locale)(absValue / divisor);
      // Roll-up: if mantissa rounds to 1000, use the next unit up.
      // When i === 0 (T), there's no larger unit so we emit "1000T".
      if (mantissa === '1000' && i > 0) {
        return `${sign}1${UNIT_TABLE[i - 1].suffix}`;
      }
      return `${sign}${mantissa}${suffix}`;
    }
  }

  return formatNumber(value, locale);
}

// ---------------------------------------------------------------------------
// Ordinal formatting
// ---------------------------------------------------------------------------

/**
 * Format a number as an English ordinal: 1 -> "1st", 2 -> "2nd", 3 -> "3rd",
 * 11 -> "11th", 22 -> "22nd". Values are rounded to the nearest integer first;
 * intended for rank axes where the domain is integer positions.
 */
export function formatOrdinal(value: number): string {
  if (!Number.isFinite(value)) return String(value);
  const n = Math.round(value);
  const abs = Math.abs(n);
  const rem100 = abs % 100;
  const rem10 = abs % 10;
  let suffix: string;
  if (rem100 >= 11 && rem100 <= 13) suffix = 'th';
  else if (rem10 === 1) suffix = 'st';
  else if (rem10 === 2) suffix = 'nd';
  else if (rem10 === 3) suffix = 'rd';
  else suffix = 'th';
  return `${n}${suffix}`;
}

// ---------------------------------------------------------------------------
// d3-format with suffix support
// ---------------------------------------------------------------------------

/**
 * Regex that matches a valid d3-format specifier (with optional ~ trim flag)
 * followed by a literal suffix. The first capture group is the d3 format part,
 * the second is the trailing literal suffix (e.g. "T", "pp", etc.).
 *
 * Examples:
 * - "$,.2~fT"  -> ["$,.2~f", "T"]
 * - ".0f%"     -> [".0f", "%"]  (% here is literal, not d3 percent type)
 * - "$,.0f"    -> no match (valid d3 format, no suffix)
 */
const D3_FORMAT_SUFFIX_RE = /^(.*~?[efgsrdxXobcnp%])(.+)$/;

/**
 * Build a number formatter from a d3-format string, with support for a
 * trailing literal suffix that d3-format itself would reject.
 *
 * Also accepts the OpenChart extension `'ordinal'`, which renders English
 * ordinals ("1st", "2nd", "3rd") for rank axes.
 *
 * Returns null if the format string is falsy or unparseable.
 * @param locale - Formatting locale tag or bare-language alias.
 */
export function buildD3Formatter(
  formatStr: string | undefined,
  locale?: string,
): ((v: number) => string) | null {
  if (!formatStr) return null;

  // OpenChart extension: rank-axis ordinals ("1st", "2nd", "3rd").
  if (formatStr === 'ordinal') return formatOrdinal;

  // OpenChart extension: 'compact' abbreviates (1.2k, 3.4M). Charts abbreviate
  // by default; on a table, where full precision is the default, this is how a
  // column opts in. Handled here so every resolution path picks it up.
  if (formatStr === 'compact') {
    return (v: number) => {
      if (!Number.isFinite(v)) return String(v);
      return Math.abs(v) >= 1000 ? abbreviateNumber(v, locale) : formatNumber(v, locale);
    };
  }

  try {
    const fmt = /* @__PURE__ */ getNumberLocale(locale).format(formatStr);
    // Replace SI prefix "G" (giga) with "B" (billion) for financial readability
    if (formatStr.includes('s')) {
      return (v: number) => fmt(v).replace(/G$/, 'B');
    }
    return fmt;
  } catch {
    // If d3-format rejects it, try stripping a trailing literal suffix
    const m = formatStr.match(D3_FORMAT_SUFFIX_RE);
    if (m) {
      try {
        const fmt = /* @__PURE__ */ getNumberLocale(locale).format(m[1]);
        const suffix = m[2];
        return (v: number) => fmt(v) + suffix;
      } catch {
        // Unparseable even after suffix stripping
      }
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// Number formatter type + semantic formatters
// ---------------------------------------------------------------------------

export type NumberFormatter = (value: number) => string;

/** Format a percentage; uses locale-specific symbols. */
export function formatPercent(
  value: number,
  options?: {
    fraction?: boolean;
    /** Formatting locale tag or bare-language alias. */
    locale?: string;
  },
): string {
  const fraction = options?.fraction ?? true;
  const locale = options?.locale;
  const suffix = LOCALE_DEFINITIONS[localeTag(locale)].number.percent;
  // Semantic percentages promise a readable magnitude, not fixed precision.
  // Never turn a small observation into an apparent absence. Keep explicit
  // d3 formats untouched for callers who need exact decimal-place control.
  const percent = fraction ? value * 100 : value;
  if (Number.isFinite(percent) && percent !== 0 && Math.abs(percent) < 0.1) {
    return percent < 0
      ? `>${numberFormatter(FORMAT_PERCENT_RAW, ',.1~f', locale)(-0.1)}${suffix}`
      : `<${numberFormatter(FORMAT_PERCENT_RAW, ',.1~f', locale)(0.1)}${suffix}`;
  }
  if (fraction) {
    return numberFormatter(FORMAT_PERCENT_FRACTION, '.1~%', locale)(value);
  }
  return `${numberFormatter(FORMAT_PERCENT_RAW, ',.1~f', locale)(value)}${suffix}`;
}

/** Format a dollar amount; uses locale-specific symbols. */
export function formatCurrency(
  value: number,
  options?: {
    compact?: boolean;
    /** Formatting locale tag or bare-language alias. */
    locale?: string;
  },
): string {
  const compact = options?.compact ?? false;
  const locale = options?.locale;
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';

  if (compact) {
    if (abs >= 1000) {
      return `${sign}$${abbreviateNumber(abs, locale)}`;
    }
    return `${sign}$${formatNumber(abs, locale)}`;
  }
  if (Number.isInteger(value)) {
    return sign + numberFormatter(FORMAT_CURRENCY_INTEGER, '$,', locale)(abs);
  }
  return sign + numberFormatter(FORMAT_CURRENCY_DECIMAL, '$,.2f', locale)(abs);
}

// ---------------------------------------------------------------------------
// Years guard
// ---------------------------------------------------------------------------

export function isYearLikeValues(values: readonly number[]): boolean {
  if (values.length === 0) return false;
  for (const v of values) {
    if (!Number.isFinite(v) || !Number.isInteger(v) || v < 1500 || v > 2500) return false;
  }
  return true;
}

// ---------------------------------------------------------------------------
// Field format context
// ---------------------------------------------------------------------------

export interface FieldFormatContext {
  /** Number and date formatting locale. */
  locale?: string;
  extent?: [number, number];
  allIntegers?: boolean;
  surface?: 'chart' | 'table';
  step?: number;
  stepReference?: number;
  /** Decimals every value under 1,000 prints, so one field's values line up. */
  fractionDigits?: number;
}

export function computeFieldFormatContext(
  values: Iterable<unknown>,
  surface?: 'chart' | 'table',
): FieldFormatContext {
  let min = Infinity;
  let max = -Infinity;
  let allIntegers = true;
  let hasFinite = false;

  for (const raw of values) {
    const v = typeof raw === 'number' ? raw : typeof raw === 'string' ? Number(raw) : NaN;
    if (!Number.isFinite(v)) continue;
    hasFinite = true;
    if (v < min) min = v;
    if (v > max) max = v;
    if (allIntegers && !Number.isInteger(v)) allIntegers = false;
  }

  const ctx: FieldFormatContext = {};
  if (hasFinite) {
    ctx.extent = [min, max];
    ctx.allIntegers = allIntegers;
  }
  if (surface) ctx.surface = surface;
  return ctx;
}

export function isYearContext(ctx: FieldFormatContext | undefined): boolean {
  if (!ctx?.extent || !ctx.allIntegers) return false;
  const [min, max] = ctx.extent;
  return min >= 1500 && max <= 2500;
}

// ---------------------------------------------------------------------------
// Keyword-aware formatter resolution
// ---------------------------------------------------------------------------

export function resolveNumberFormatter(
  formatStr: string | undefined,
  ctx?: FieldFormatContext,
): NumberFormatter | null {
  if (!formatStr) return null;
  const locale = ctx?.locale;

  if (formatStr === 'ordinal') return formatOrdinal;

  // OpenChart extension: 'compact' abbreviates (1.2k, 3.4M). Charts abbreviate
  // by default; on a table, where full precision is the default, this is how a
  // column opts in. Handled here so every resolution path picks it up.
  if (formatStr === 'compact') {
    return (v: number) => {
      if (!Number.isFinite(v)) return String(v);
      return Math.abs(v) >= 1000 ? abbreviateNumber(v, locale) : formatNumber(v, locale);
    };
  }

  if (formatStr === 'percent') {
    // Heuristic: if all values fit in [0,1] (maxAbs <= 1), treat them as
    // fractions (0.45 -> "45%"). Values > 1 are treated as pre-scaled
    // (45 -> "45%"). Datasets like [0, 0.5, 1.1] are ambiguous; the <= 1
    // threshold errs on the side of the most common convention (fractions).
    const fraction = ctx?.extent
      ? Math.max(Math.abs(ctx.extent[0]), Math.abs(ctx.extent[1])) <= 1
      : true;
    return (v: number) => formatPercent(v, { fraction, locale });
  }

  if (formatStr === 'currency') {
    const isTable = ctx?.surface === 'table';
    if (!isTable && ctx?.step != null && (ctx.stepReference ?? 0) >= 1000) {
      const stepFmt = buildCompactStepFormatter(ctx.step, locale);
      return (v: number) => {
        const sign = v < 0 ? '-' : '';
        return `${sign}$${stepFmt(Math.abs(v))}`;
      };
    }
    return (v: number) => formatCurrency(v, { compact: !isTable, locale });
  }

  return buildD3Formatter(formatStr, locale);
}

// ---------------------------------------------------------------------------
// Default number formatter
// ---------------------------------------------------------------------------

export function defaultNumberFormatter(ctx?: FieldFormatContext): NumberFormatter {
  const locale = ctx?.locale;
  if (isYearContext(ctx)) {
    return (v: number) => String(Math.round(v));
  }

  if (ctx?.surface === 'table') {
    return (v) => formatNumber(v, locale);
  }

  if (ctx?.step != null && (ctx.stepReference ?? maxAbs(ctx.extent)) >= 1000) {
    return buildCompactStepFormatter(ctx.step, locale);
  }

  // Uniform ticks below 1000: the step's own precision tells every tick apart,
  // so 3.5 / 4 / 4.5 read "3.5", "4", "4.5" rather than "3.50" beside "4".
  if (ctx?.step != null && ctx.step > 0) {
    const p = fractionDigits(ctx.step);
    if (p <= 3) {
      const fmt = numberFormatter(FORMAT_STEP_PRECISION[p], `,.${p}~f`, locale);
      return (v: number) => (Number.isFinite(v) ? fmt(v) : String(v));
    }
  }

  const digits = ctx?.fractionDigits;
  const fixed =
    digits === 0 || digits === 1 || digits === 2
      ? numberFormatter(FORMAT_FIXED[digits], `,.${digits}f`, locale)
      : undefined;
  return (v: number) => {
    if (!Number.isFinite(v)) return String(v);
    // When no context is provided (ARIA marks, standalone helpers) we
    // fall back to a per-value year heuristic: integers in [1500, 2500]
    // render bare. This trades false positives on non-year integers
    // (e.g. "connections: 2024") for avoiding "2k" on actual year axes.
    // Callers with field context should always pass it to get the
    // field-level isYearContext check instead.
    if (ctx?.extent === undefined && ctx?.allIntegers === undefined) {
      if (Number.isInteger(v) && v >= 1500 && v <= 2500) return String(v);
    }
    const magnitude = Math.abs(v);
    if (magnitude >= 1000) return abbreviateNumber(v, locale);
    if (fixed && (v === 0 || magnitude >= 0.005)) return fixed(v);
    return formatNumber(v, locale);
  };
}

function maxAbs(extent: [number, number] | undefined): number {
  if (!extent) return 0;
  return Math.max(Math.abs(extent[0]), Math.abs(extent[1]));
}

// ---------------------------------------------------------------------------
// Step-aware compact tick formatter
// ---------------------------------------------------------------------------

/** Build a step-aware compact formatter; uses locale-specific symbols. */
export function buildCompactStepFormatter(step: number, locale?: string): NumberFormatter {
  return (v: number) => {
    if (v === 0) return '0';
    if (!Number.isFinite(v)) return String(v);
    const abs = Math.abs(v);
    if (abs < 1000) return formatNumber(v, locale);
    const { suffix, divisor } = unitFor(abs);
    const p = fractionDigits(step / divisor);
    if (p > 2) {
      return Number.isInteger(v)
        ? numberFormatter(FORMAT_INTEGER, ',', locale)(v)
        : numberFormatter(FORMAT_DECIMAL, ',.2f', locale)(v);
    }
    const sign = v < 0 ? '-' : '';
    return (
      sign + numberFormatter(FORMAT_STEP_FRACTION[p], `.${p}~f`, locale)(abs / divisor) + suffix
    );
  };
}

// ---------------------------------------------------------------------------
// Date formatting
// ---------------------------------------------------------------------------

/** Granularity levels for date formatting. */
export type DateGranularity = 'year' | 'quarter' | 'month' | 'week' | 'day' | 'hour' | 'minute';

/**
 * Format a date value for display.
 *
 * @param value - Date object, ISO string, or timestamp number.
 * @param locale - Formatting locale tag or bare-language alias.
 * @param granularity - Time granularity for format selection.
 * @param useUtc - Whether to infer granularity and format using UTC methods.
 *   Pass `false` when formatting ticks from a local-time scale (d3 scaleTime),
 *   so that e.g. midnight local isn't misread as an intra-day UTC time.
 *   Defaults to `true` for backward compatibility.
 * @param compact - Use the compact format table (axis ticks whose full-format
 *   labels would overlap). Defaults to `false`.
 */
export function formatDate(
  value: Date | string | number,
  locale?: string,
  granularity?: DateGranularity,
  useUtc: boolean = true,
  compact: boolean = false,
): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);

  const gran = granularity ?? inferGranularity(date, useUtc);
  const tag = localeTag(locale);
  const definition = LOCALE_DEFINITIONS[tag];

  // Special handling for quarter (not a d3 format token)
  if (gran === 'quarter') {
    const q = useUtc
      ? Math.ceil((date.getUTCMonth() + 1) / 3)
      : Math.ceil((date.getMonth() + 1) / 3);
    const year = useUtc ? date.getUTCFullYear() : date.getFullYear();
    if (tag !== 'en-US') {
      const template = compact ? definition.compactQuarter : definition.quarter;
      const pattern = template.replace('{q}', String(q));
      return (useUtc ? getUtcFormatter(pattern, tag) : getTimeFormatter(pattern, tag))(date);
    }
    if (compact) {
      return `Q${q} '${String(year).slice(-2)}`;
    }
    return `Q${q} ${year}`;
  }

  const formats = compact ? definition.compactFormats : definition.formats;
  const formatStr = formats[gran];
  if (useUtc) {
    return getUtcFormatter(formatStr, tag)(date);
  }
  return getTimeFormatter(formatStr, tag)(date);
}

// Compiled built-in date patterns, keyed by canonical tag and pattern.
const TIME_FORMAT_CACHE = new Map<string, ReturnType<typeof timeFormat>>();
const UTC_FORMAT_CACHE = new Map<string, ReturnType<typeof utcFormat>>();

function getTimeFormatter(formatStr: string, tag: SupportedLocale): ReturnType<typeof timeFormat> {
  const key = `${tag}:${formatStr}`;
  let fmt = TIME_FORMAT_CACHE.get(key);
  if (!fmt) {
    fmt = getTimeLocaleForTag(tag).format(formatStr);
    TIME_FORMAT_CACHE.set(key, fmt);
  }
  return fmt;
}

function getUtcFormatter(formatStr: string, tag: SupportedLocale): ReturnType<typeof utcFormat> {
  const key = `${tag}:${formatStr}`;
  let fmt = UTC_FORMAT_CACHE.get(key);
  if (!fmt) {
    fmt = getTimeLocaleForTag(tag).utcFormat(formatStr);
    UTC_FORMAT_CACHE.set(key, fmt);
  }
  return fmt;
}

/**
 * Build a formatter for temporal values using a d3-time-format string (e.g. "%Y", "%b %Y").
 * Returns a function that accepts a Date, string, or number and returns the formatted string.
 * Returns null if the format string is falsy.
 * @param locale - Formatting locale tag or bare-language alias.
 */
export function buildTemporalFormatter(
  formatStr: string | undefined,
  locale?: string,
): ((value: Date | string | number) => string) | null {
  if (!formatStr) return null;
  const fmt = getTimeLocale(locale).utcFormat(formatStr);
  return (value: Date | string | number) => {
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return String(value);
    return fmt(date);
  };
}

/**
 * Infer the appropriate granularity from a date value.
 * If time components are all zero, assume day or higher.
 *
 * @param useUtc - When true, inspect UTC fields. When false, inspect local-time
 *   fields. This must match the D3 scale type: scaleUtc -> true, scaleTime -> false.
 */
export function inferGranularity(date: Date, useUtc: boolean = true): DateGranularity {
  const hours = useUtc ? date.getUTCHours() : date.getHours();
  const minutes = useUtc ? date.getUTCMinutes() : date.getMinutes();
  const day = useUtc ? date.getUTCDate() : date.getDate();
  const month = useUtc ? date.getUTCMonth() : date.getMonth();

  if (hours !== 0 || minutes !== 0) {
    return minutes !== 0 ? 'minute' : 'hour';
  }
  if (day !== 1) return 'day';
  if (month !== 0) return 'month';
  return 'year';
}
