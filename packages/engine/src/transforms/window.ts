/**
 * Window transform: computes values relative to other rows in sort order
 * within a partition (lag, lead, diff, pct_change, cumsum, rank, first_value,
 * mean, sum, min, max, count).
 *
 * Follows the same grouping pattern as aggregate.ts, but preserves all
 * input rows and appends computed fields rather than collapsing groups.
 */

import type { DataRow, WindowTransform } from '@opendata-ai/openchart-core';
import { invalidSpecError } from '../compiler/validation/collect';
import { finiteNumber } from '../data/finite-number';
import { groupKey } from './aggregate';
import { frameAggregate, isWindowFrame, windowFrameErrorDetail } from './window-frame';
import { windowOffsetErrors } from './window-offset';

/**
 * Try to parse a value as a date, returning its timestamp if valid.
 * Only recognizes ISO-8601 strings (must contain '-' or 'T') and numeric timestamps.
 * Bare numeric strings like "9" or "100" are not treated as dates.
 */
function tryParseDate(val: unknown): number {
  if (val == null) return NaN;
  if (typeof val === 'number') return new Date(val).getTime();
  if (typeof val === 'string' && (val.includes('-') || val.includes('T'))) {
    const ms = new Date(val).getTime();
    return ms;
  }
  return NaN;
}

interface SortKey {
  date: number;
  number: number;
  text: string;
  /** An undefined sample statistic, placed after every other value in both orders. */
  unknown: boolean;
}

/**
 * Type-aware comparison for sorting:
 * 1. Try ISO date parsing first
 * 2. If both are numeric, compare as numbers
 * 3. Otherwise lexicographic string comparison
 */
function compareValues(a: SortKey, b: SortKey, order: 'ascending' | 'descending'): number {
  if (a.unknown || b.unknown) return Number(a.unknown) - Number(b.unknown);
  const dir = order === 'descending' ? -1 : 1;
  if (!Number.isNaN(a.date) && !Number.isNaN(b.date)) return dir * (a.date - b.date);
  if (Number.isFinite(a.number) && Number.isFinite(b.number)) return dir * (a.number - b.number);
  return dir * a.text.localeCompare(b.text);
}

/**
 * Apply a window transform to data rows.
 *
 * Groups rows by the groupby fields, sorts within each group, computes
 * window operations, then returns all rows in their original input order
 * with computed fields appended.
 *
 * @param data - Input rows.
 * @param transform - Window transform definition.
 * @param path - JSON Pointer to this transform when called as part of a pipeline.
 * @param nullStatistics - Fields where null is an undefined sample statistic; those
 *   rows sort last, and a sum of only those values is null.
 * @returns Rows with computed window fields appended.
 * @throws {TypeError} If the frame is invalid.
 * @throws {Error} If a comparison offset is invalid.
 */
export function runWindow(
  data: DataRow[],
  transform: WindowTransform,
  path = '',
  nullStatistics?: ReadonlySet<string>,
): DataRow[] {
  const errors = windowOffsetErrors(transform.window, path);
  if (errors.length) throw invalidSpecError(errors);
  if (transform.frame !== undefined && !isWindowFrame(transform.frame))
    throw new TypeError(`Window frame ${windowFrameErrorDetail(transform.frame)}`);
  if (data.length === 0) return [];

  const { window: windowDefs, sort, groupby = [] } = transform;
  const hasRank = windowDefs.some((def) => def.op === 'rank');

  // Track original indices so we can restore input order
  const indexed = data.map((row, i) => ({
    row,
    originalIndex: i,
    keys: sort.map((s) => {
      const value = row[s.field];
      return {
        date: tryParseDate(value),
        number: Number(value),
        text: String(value ?? ''),
        unknown: value === null && nullStatistics?.has(s.field) === true,
      };
    }),
  }));

  // Group rows by groupby fields
  const groups = new Map<string, typeof indexed>();
  for (const entry of indexed) {
    const key = groupby.length > 0 ? groupKey(entry.row, groupby) : '';
    const existing = groups.get(key);
    if (existing) {
      existing.push(entry);
    } else {
      groups.set(key, [entry]);
    }
  }

  // Build result array indexed by original position
  const result: DataRow[] = new Array(data.length);

  for (const groupEntries of groups.values()) {
    // Sort the group entries by the sort fields
    const sorted = [...groupEntries].sort((a, b) => {
      for (let k = 0; k < sort.length; k++) {
        const cmp = compareValues(a.keys[k], b.keys[k], sort[k].order ?? 'ascending');
        if (cmp !== 0) return cmp;
      }
      return 0;
    });

    const aggregates = windowDefs.map((def) =>
      ['mean', 'sum', 'min', 'max', 'count'].includes(def.op)
        ? frameAggregate(
            sorted.map((entry) => entry.row),
            def,
            transform.frame ?? [null, 0],
            nullStatistics?.has(def.field),
          )
        : undefined,
    );

    // Rank copies the rank of the first earlier row whose sort values are all String-equal.
    const firstTie = new Map<string, number>();

    // Compute window operations for each row in sorted order
    for (let i = 0; i < sorted.length; i++) {
      const entry = sorted[i];
      const outRow: DataRow = { ...entry.row };
      const tieKey = hasRank
        ? JSON.stringify(sort.map((s) => String(entry.row[s.field])))
        : undefined;
      const firstIndex = tieKey === undefined ? undefined : firstTie.get(tieKey);

      for (const [defIndex, def] of windowDefs.entries()) {
        const offset = def.offset ?? 1;
        let computed: unknown = null;

        switch (def.op) {
          case 'lag': {
            const lagIdx = i - offset;
            computed = lagIdx >= 0 ? (sorted[lagIdx].row[def.field] ?? null) : null;
            break;
          }
          case 'lead': {
            const leadIdx = i + offset;
            computed = leadIdx < sorted.length ? (sorted[leadIdx].row[def.field] ?? null) : null;
            break;
          }
          case 'diff': {
            const lagIdx = i - offset;
            if (lagIdx >= 0) {
              const current = finiteNumber(entry.row[def.field]);
              const lagged = finiteNumber(sorted[lagIdx].row[def.field]);
              computed =
                current !== undefined && lagged !== undefined
                  ? (finiteNumber(current - lagged) ?? null)
                  : null;
            }
            break;
          }
          case 'pct_change': {
            const lagIdx = i - offset;
            if (lagIdx >= 0) {
              const current = finiteNumber(entry.row[def.field]);
              const lagged = finiteNumber(sorted[lagIdx].row[def.field]);
              if (current !== undefined && lagged !== undefined && lagged !== 0) {
                computed = finiteNumber((current - lagged) / lagged) ?? null;
              }
            }
            break;
          }
          case 'cumsum': {
            const addend = finiteNumber(entry.row[def.field]);
            const prev = i === 0 ? null : result[sorted[i - 1].originalIndex]?.[def.as];
            // No total exists before the first defined sample statistic.
            if (addend === undefined && prev == null && nullStatistics?.has(def.field)) break;
            computed = Number(prev ?? 0) + (addend ?? 0);
            break;
          }
          case 'rank': {
            computed = firstIndex === undefined ? i + 1 : result[firstIndex]?.[def.as];
            break;
          }
          case 'mean':
          case 'sum':
          case 'min':
          case 'max':
          case 'count': {
            computed = aggregates[defIndex]?.[i];
            break;
          }
          case 'first_value': {
            computed = sorted[0].row[def.field] ?? null;
            break;
          }
          default:
            def.op satisfies never;
        }

        outRow[def.as] = computed;
      }

      result[entry.originalIndex] = outRow;
      if (tieKey !== undefined && firstIndex === undefined)
        firstTie.set(tieKey, entry.originalIndex);
    }
  }

  return result;
}
