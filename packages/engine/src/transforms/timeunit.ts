/**
 * Time unit transform: extracts temporal components from date fields.
 *
 * Follows Vega-Lite time unit conventions.
 */

import type {
  DataRow,
  TimeUnit,
  TimeUnitParams,
  TimeUnitTransform,
  WeekConvention,
} from '@opendata-ai/openchart-core';
import { isDateOnlyField } from '../data/date-only';
import { readUtcDate } from './utc-date';

/** Project calendar components into UTC for DST-independent ISO-week arithmetic. */
function calendarDate(year: number, month: number, day: number): Date {
  const date = new Date(0);
  date.setUTCFullYear(year, month, day);
  return date;
}

function isoWeek(year: number, month: number, day: number): { year: number; week: number } {
  const thursday = calendarDate(year, month, day);
  thursday.setUTCDate(day + 3 - ((thursday.getUTCDay() + 6) % 7));
  const isoYear = thursday.getUTCFullYear();
  const yearStart = calendarDate(isoYear, 0, 1);
  return {
    year: isoYear,
    week: Math.ceil(((thursday.getTime() - yearStart.getTime()) / 86400000 + 1) / 7),
  };
}

/** Weeks since the calendar year's first Sunday, counting from 1; 0 for the days before it. */
function sundayWeek(year: number, month: number, day: number): number {
  const date = calendarDate(year, month, day);
  const dayOfYear = (date.getTime() - calendarDate(year, 0, 1).getTime()) / 86400000;
  return Math.floor((dayOfYear + 7 - date.getUTCDay()) / 7);
}

/** Preserve the existing local-week calculation, including its DST behavior. */
function legacyLocalWeek(date: Date): number {
  const d = new Date(date.getTime());
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + 3 - ((d.getDay() + 6) % 7));
  const yearStart = new Date(d.getFullYear(), 0, 1);
  return Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
}

/** Preserve the existing elapsed-day calculation in local time. */
function legacyLocalDayOfYear(date: Date): number {
  const start = new Date(date.getFullYear(), 0, 0);
  return Math.floor((date.getTime() - start.getTime()) / 86400000);
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

function formatDay(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${pad(month + 1)}-${pad(day)}`;
}

/** Return a period-start date, or undefined for a non-truncating unit. */
function periodStart(
  unit: TimeUnit,
  year: number,
  month: number,
  day: number,
  week?: WeekConvention,
): string | undefined {
  switch (unit) {
    case 'year':
      return formatDay(year, 0, 1);
    case 'yearquarter':
      return formatDay(year, Math.floor(month / 3) * 3, 1);
    case 'yearmonth':
      return formatDay(year, month, 1);
    case 'yearmonthdate':
      return formatDay(year, month, day);
    case 'yearweek': {
      const calendar = calendarDate(year, month, day);
      const firstWeekday = week === 'sunday' ? 0 : 1;
      calendar.setUTCDate(day - ((calendar.getUTCDay() - firstWeekday + 7) % 7));
      return formatDay(calendar.getUTCFullYear(), calendar.getUTCMonth(), calendar.getUTCDate());
    }
    default:
      return undefined;
  }
}

/**
 * Extract a time unit using UTC components when utc is true, or local components
 * otherwise. When start is true, truncating units return the period's first date;
 * non-truncating units keep their value form. Both week conventions count calendar days, so an
 * explicit week never depends on the time zone's offset changes.
 */
function extractTimeUnit(
  date: Date,
  unit: TimeUnit,
  utc: boolean,
  start: boolean,
  week?: WeekConvention,
): number | string {
  const year = utc ? date.getUTCFullYear() : date.getFullYear();
  const month = utc ? date.getUTCMonth() : date.getMonth();
  const day = utc ? date.getUTCDate() : date.getDate();
  const weekday = utc ? date.getUTCDay() : date.getDay();
  const hours = utc ? date.getUTCHours() : date.getHours();
  const minutes = utc ? date.getUTCMinutes() : date.getMinutes();
  const seconds = utc ? date.getUTCSeconds() : date.getSeconds();
  const milliseconds = utc ? date.getUTCMilliseconds() : date.getMilliseconds();
  if (start) {
    const period = periodStart(unit, year, month, day, week);
    if (period !== undefined) return period;
  }
  switch (unit) {
    case 'year':
      return year;
    case 'quarter':
      return Math.floor(month / 3) + 1;
    case 'month':
      return month; // 0-indexed like JS Date
    case 'yearquarter':
      return `${year}-Q${Math.floor(month / 3) + 1}`;
    case 'yearweek': {
      if (week === 'sunday') return `${year}-W${pad(sundayWeek(year, month, day))}`;
      const iso = isoWeek(year, month, day);
      return `${iso.year}-W${pad(iso.week)}`;
    }
    case 'week':
      if (week === 'sunday') return sundayWeek(year, month, day);
      return utc || week === 'iso' ? isoWeek(year, month, day).week : legacyLocalWeek(date);
    case 'day':
      return weekday; // 0 = Sunday
    case 'dayofyear':
      return utc
        ? Math.floor((date.getTime() - calendarDate(year, 0, 0).getTime()) / 86400000)
        : legacyLocalDayOfYear(date);
    case 'date':
      return day; // 1-31
    case 'hours':
      return hours;
    case 'minutes':
      return minutes;
    case 'seconds':
      return seconds;
    case 'milliseconds':
      return milliseconds;
    case 'yearmonth':
      return `${year}-${pad(month + 1)}`;
    case 'yearmonthdate':
      return `${year}-${pad(month + 1)}-${pad(day)}`;
    case 'monthdate':
      return `${pad(month + 1)}-${pad(day)}`;
    case 'hoursminutes':
      return `${pad(hours)}:${pad(minutes)}`;
  }
}

/**
 * Parse a value into a Date object.
 * Handles Date objects, ISO strings, and numeric timestamps.
 */
function toDate(value: unknown): Date | null {
  if (value instanceof Date) return value;
  if (typeof value === 'string' || typeof value === 'number') {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return null;
}

/** Read a channel's timeUnit shorthand, where a bare unit means no other options. */
export function timeUnitParams(value: TimeUnit | TimeUnitParams): TimeUnitParams {
  return typeof value === 'string' ? { unit: value } : value;
}

/**
 * Apply a time unit transform to data rows.
 *
 * Parses the field as a date and extracts the specified time unit,
 * storing the result in a new field.
 *
 * @param data - Input rows.
 * @param transform - Time unit transform definition.
 * @returns New rows with the time unit field added.
 */
export function runTimeUnit(data: DataRow[], transform: TimeUnitTransform): DataRow[] {
  // A later filter removing valid datetimes can leave the axis UTC while this used local time.
  const utc = transform.utc ?? isDateOnlyField(data, transform.field);
  return data.map((row) => {
    const date = utc ? readUtcDate(row[transform.field]) : toDate(row[transform.field]);
    return {
      ...row,
      [transform.as]: date
        ? extractTimeUnit(
            date,
            transform.timeUnit,
            utc,
            transform.output === 'start',
            transform.week,
          )
        : null,
    };
  });
}
