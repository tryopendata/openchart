/**
 * Aggregate transform: groups rows and computes summary statistics.
 *
 * Follows Vega-Lite aggregate transform conventions.
 * Groups input data by the specified fields, then applies aggregate
 * operations (sum, mean, count, etc.) to produce one row per group.
 */

import type { AggregateOp, AggregateTransform, DataRow } from '@opendata-ai/openchart-core';
import { finiteNumber } from '../data/finite-number';
import { isSampleStatistic } from './sample-statistics';

/** Mean squared deviation over n; 0 below two values. */
function populationVariance(values: number[]): number {
  if (values.length < 2) return 0;
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  return values.reduce((a, v) => a + (v - mean) ** 2, 0) / values.length;
}

/**
 * Squared deviations over n - 1; null below two values. The running mean (Welford) keeps small
 * spreads around a large offset, and equal values give exactly 0.
 */
function sampleVariance(values: number[]): number | null {
  if (values.length < 2) return null;
  let mean = 0;
  let squares = 0;
  for (const [index, value] of values.entries()) {
    const delta = value - mean;
    mean += delta / (index + 1);
    squares += delta * (value - mean);
  }
  return squares / (values.length - 1);
}

/**
 * Compute a single aggregate operation over an array of numeric values.
 * An empty list gives 0, except for a sample statistic, which is null below two values.
 */
export function computeAggregate(op: AggregateOp, values: number[]): number | null {
  if (values.length === 0) return isSampleStatistic(op) ? null : 0;

  switch (op) {
    case 'count':
      return values.length;
    case 'sum':
      return values.reduce((a, b) => a + b, 0);
    case 'mean': {
      const sum = values.reduce((a, b) => a + b, 0);
      return sum / values.length;
    }
    case 'median': {
      const sorted = [...values].sort((a, b) => a - b);
      const mid = Math.floor(sorted.length / 2);
      return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
    }
    case 'min':
      return Math.min(...values);
    case 'max':
      return Math.max(...values);
    case 'variance':
    case 'variancep':
      return populationVariance(values);
    case 'stdev':
    case 'stdevp':
      return Math.sqrt(populationVariance(values));
    case 'sampleVariance':
      return sampleVariance(values);
    case 'sampleStdev': {
      const variance = sampleVariance(values);
      return variance === null ? null : Math.sqrt(variance);
    }
    case 'q1': {
      const s = [...values].sort((a, b) => a - b);
      const i = (s.length - 1) * 0.25;
      const lo = Math.floor(i);
      const frac = i - lo;
      return s[lo] + frac * ((s[lo + 1] ?? s[lo]) - s[lo]);
    }
    case 'q3': {
      const s = [...values].sort((a, b) => a - b);
      const i = (s.length - 1) * 0.75;
      const lo = Math.floor(i);
      const frac = i - lo;
      return s[lo] + frac * ((s[lo + 1] ?? s[lo]) - s[lo]);
    }
    default:
      return 0;
  }
}

/**
 * Build a composite group key from a row's groupby field values.
 */
export function groupKey(row: DataRow, groupby: string[]): string {
  return JSON.stringify(groupby.map((field) => [typeof row[field], row[field] ?? null]));
}

/** Missing and nonnumeric observations never become measured zeroes. */
export function aggregateRows(op: AggregateOp, field: string, rows: DataRow[]): number | null {
  if (op === 'count') return rows.length;
  if (op === 'distinct') return new Set(rows.map((row) => row[field])).size;
  const values = rows.flatMap((row) => {
    const value = finiteNumber(row[field]);
    return value === undefined ? [] : [value];
  });
  return values.length ? computeAggregate(op, values) : null;
}

/**
 * Apply an aggregate transform to data rows.
 *
 * Groups rows by the groupby fields, then computes each aggregate
 * operation within each group. Returns one row per group containing
 * the groupby field values plus computed aggregate fields.
 *
 * @param data - Input rows.
 * @param transform - Aggregate transform definition.
 * @returns Aggregated rows (one per group).
 */
export function runAggregate(data: DataRow[], transform: AggregateTransform): DataRow[] {
  const { aggregate, groupby } = transform;

  // Group rows by the groupby fields
  const groups = new Map<string, DataRow[]>();
  for (const row of data) {
    const key = groupKey(row, groupby);
    const existing = groups.get(key);
    if (existing) {
      existing.push(row);
    } else {
      groups.set(key, [row]);
    }
  }

  // Compute aggregates for each group
  const result: DataRow[] = [];
  for (const rows of groups.values()) {
    // Start with groupby field values from the first row in the group
    const outRow: DataRow = {};
    for (const field of groupby) {
      outRow[field] = rows[0][field];
    }

    // Compute each aggregate operation
    for (const agg of aggregate) {
      outRow[agg.as] = aggregateRows(agg.op, agg.field, rows);
    }

    result.push(outRow);
  }

  return result;
}
