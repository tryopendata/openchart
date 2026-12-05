/**
 * Cell value formatting for table columns.
 *
 * Handles number formatting (d3-format), date formatting, and
 * null/undefined values. Produces the formattedValue string and
 * base style for each cell.
 */

import type {
  CellStyle,
  ColumnConfig,
  FieldFormatContext,
  TableCellBase,
} from '@opendata-ai/openchart-core';
import {
  buildD3Formatter,
  buildTemporalFormatter,
  defaultNumberFormatter,
  formatDate,
  resolveNumberFormatter,
} from '@opendata-ai/openchart-core';

/** Matches a d3-time-format directive such as `%b` or `%-d`. */
const TIME_DIRECTIVE = /%/;

/** Matches an ISO 8601 calendar date, optionally followed by a time and offset. */
const ISO_8601 =
  /^(\d{4})-(\d{2})-(\d{2})(T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)?(Z|[+-]\d{2}:?\d{2})?$/;

/**
 * Check if a value is numeric (finite number or parseable numeric string).
 */
function isNumericValue(value: unknown): value is number {
  if (typeof value === 'number') return Number.isFinite(value);
  return false;
}

/**
 * Check if a value is a date.
 */
function isDateValue(value: unknown): boolean {
  if (value instanceof Date) return !Number.isNaN(value.getTime());
  return false;
}

/** Check that the day exists in its month, since Date.UTC rolls 2024-02-30 into March. */
function isRealCalendarDay(year: number, month: number, day: number): boolean {
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
}

/**
 * Read a Date, or an ISO 8601 string, as a Date. Returns undefined for anything else.
 *
 * A date-only string parses as UTC midnight (ECMAScript date-only form). A
 * date-time with no offset is read as UTC too, so it matches the date-only form
 * instead of shifting with the viewer's time zone.
 */
function toDate(value: unknown): Date | undefined {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? undefined : value;
  if (typeof value !== 'string') return undefined;
  const parts = ISO_8601.exec(value);
  if (!parts) return undefined;
  const [, year, month, day, time, offset] = parts;
  if (!isRealCalendarDay(Number(year), Number(month), Number(day))) return undefined;
  const parsed = new Date(time && !offset ? `${value}Z` : value);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
}

/**
 * Format a date with the column's d3-time-format string, in UTC.
 *
 * Applies only when the column's explicit `type` is `temporal`, its format has a
 * `%` directive, and the value is a Date or an ISO 8601 string. Returns undefined
 * otherwise so the caller keeps its automatic formatting.
 */
function formatTemporalValue(
  value: unknown,
  column: ColumnConfig,
  locale?: string,
): string | undefined {
  if (column.type !== 'temporal' || !column.format || !TIME_DIRECTIVE.test(column.format)) {
    return undefined;
  }
  const date = toDate(value);
  if (!date) return undefined;
  return buildTemporalFormatter(column.format, locale)?.(date);
}

/**
 * Format a raw cell value into a display string with styling.
 *
 * Formatting precedence:
 * 1. null/undefined -> ""
 * 2. column.format (d3-format string) for numbers
 * 3. column.format (d3-time-format string) for dates in an explicit temporal column
 * 4. Auto-format: numbers via defaultNumberFormatter, dates via formatDate
 * 5. Fallback: String(value)
 */
export function formatCell(
  value: unknown,
  column: ColumnConfig,
  locale?: string,
  context?: FieldFormatContext,
): TableCellBase {
  const style: CellStyle = {};

  // Null/undefined -> empty
  if (value == null) {
    return {
      value,
      formattedValue: '',
      style,
    };
  }

  // If column has a format string and value is numeric
  if (column.format && isNumericValue(value)) {
    const formatter =
      resolveNumberFormatter(column.format, { surface: 'table', locale }) ??
      buildD3Formatter(column.format, locale);
    if (formatter) {
      return {
        value,
        formattedValue: formatter(value),
        style,
      };
    }
  }

  const temporal = formatTemporalValue(value, column, locale);
  if (temporal !== undefined) {
    return { value, formattedValue: temporal, style };
  }

  // Auto-format numbers (tables get full precision, no compact notation)
  if (isNumericValue(value)) {
    return {
      value,
      formattedValue: defaultNumberFormatter({
        ...(column.format ? undefined : context),
        surface: 'table',
        locale,
      })(value),
      style,
    };
  }

  // Auto-format dates
  if (isDateValue(value)) {
    return {
      value,
      formattedValue: formatDate(value as Date, locale),
      style,
    };
  }

  // String and everything else
  return {
    value,
    formattedValue: String(value),
    style,
  };
}

/**
 * Format a value into a string for search indexing.
 * Uses d3-format for numbers and d3-time-format for explicit temporal columns,
 * otherwise String().
 */
export function formatValueForSearch(
  value: unknown,
  column: ColumnConfig,
  locale?: string,
  context?: FieldFormatContext,
): string {
  if (value == null) return '';

  if (column.format && isNumericValue(value)) {
    const formatter =
      resolveNumberFormatter(column.format, { surface: 'table', locale }) ??
      buildD3Formatter(column.format, locale);
    if (formatter) {
      return formatter(value);
    }
  }

  if (isNumericValue(value)) {
    return defaultNumberFormatter({
      ...(column.format ? undefined : context),
      surface: 'table',
      locale,
    })(value);
  }

  return formatTemporalValue(value, column, locale) ?? String(value);
}
