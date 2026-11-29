/**
 * Cell value formatting for table columns.
 *
 * Handles number formatting (d3-format), date formatting, and
 * null/undefined values. Produces the formattedValue string and
 * base style for each cell.
 */

import type { CellStyle, ColumnConfig, TableCellBase } from '@opendata-ai/openchart-core';
import {
  buildD3Formatter,
  defaultNumberFormatter,
  formatDate,
  resolveNumberFormatter,
} from '@opendata-ai/openchart-core';
import { utcFormat } from 'd3-time-format';

/** Matches a d3-time-format directive such as `%b` or `%-d`. */
const TIME_DIRECTIVE = /%/;

/** Matches an ISO 8601 calendar date, optionally followed by a time and offset. */
const ISO_8601 = /^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/;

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

/**
 * Read a Date, or an ISO 8601 string, as a Date. Returns undefined for anything else.
 *
 * A date-only string parses as UTC midnight (ECMAScript date-only form).
 */
function toDate(value: unknown): Date | undefined {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? undefined : value;
  if (typeof value !== 'string' || !ISO_8601.test(value)) return undefined;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
}

/**
 * Format a date with the column's d3-time-format string, in UTC.
 *
 * Applies only when the column's explicit `type` is `temporal`, its format has a
 * `%` directive, and the value is a Date or an ISO 8601 string. Returns undefined
 * otherwise so the caller keeps its automatic formatting.
 */
function formatTemporalValue(value: unknown, column: ColumnConfig): string | undefined {
  if (column.type !== 'temporal' || !column.format || !TIME_DIRECTIVE.test(column.format)) {
    return undefined;
  }
  const date = toDate(value);
  if (!date) return undefined;
  return utcFormat(column.format)(date);
}

/**
 * Format a raw cell value into a display string with styling.
 *
 * Formatting precedence:
 * 1. null/undefined -> ""
 * 2. column.format (d3-format string) for numbers
 * 3. column.format (d3-time-format string) for dates in an explicit temporal column
 * 4. Auto-format: numbers via formatNumber, dates via formatDate
 * 5. Fallback: String(value)
 */
export function formatCell(value: unknown, column: ColumnConfig): TableCellBase {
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
      resolveNumberFormatter(column.format, { surface: 'table' }) ??
      buildD3Formatter(column.format);
    if (formatter) {
      return {
        value,
        formattedValue: formatter(value),
        style,
      };
    }
  }

  const temporal = formatTemporalValue(value, column);
  if (temporal !== undefined) {
    return { value, formattedValue: temporal, style };
  }

  // Auto-format numbers (tables get full precision, no compact notation)
  if (isNumericValue(value)) {
    return {
      value,
      formattedValue: defaultNumberFormatter({ surface: 'table' })(value),
      style,
    };
  }

  // Auto-format dates
  if (isDateValue(value)) {
    return {
      value,
      formattedValue: formatDate(value as Date),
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
export function formatValueForSearch(value: unknown, column: ColumnConfig): string {
  if (value == null) return '';

  if (column.format && isNumericValue(value)) {
    const formatter =
      resolveNumberFormatter(column.format, { surface: 'table' }) ??
      buildD3Formatter(column.format);
    if (formatter) {
      return formatter(value);
    }
  }

  if (isNumericValue(value)) {
    return defaultNumberFormatter({ surface: 'table' })(value);
  }

  return formatTemporalValue(value, column) ?? String(value);
}
