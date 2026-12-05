import type { DataRow, DownsampleTransform } from '@opendata-ai/openchart-core';
import { finiteNumber } from '../data/finite-number';
import { groupKey } from './aggregate';
import { readUtcDate } from './utc-date';

/**
 * Check downsample options for spec validation and direct transform calls.
 *
 * @param value - Authored downsample options, including unvalidated input.
 * @returns Errors with the failing field, a user-facing sentence tail beginning
 * with that field, and a user-facing suggestion. Callers add their path prefix
 * to each message (for example, "Spec error: transform[0].downsample.").
 */
export function downsampleErrors(
  value: unknown,
): { field: string; message: string; suggestion: string }[] {
  const config = value && typeof value === 'object' ? value : {};
  const points = 'points' in config ? config.points : undefined;
  const x = 'x' in config ? config.x : undefined;
  const y = 'y' in config ? config.y : undefined;
  const groupby = 'groupby' in config ? config.groupby : undefined;
  const errors: { field: string; message: string; suggestion: string }[] = [];
  if (typeof points !== 'number' || !Number.isInteger(points) || points < 3) {
    errors.push({
      field: 'points',
      message: 'points must be an integer of at least 3',
      suggestion: 'Set points to an integer such as 100.',
    });
  }
  const nonempty = (field: unknown) => typeof field === 'string' && field.trim().length > 0;
  if (!nonempty(x)) {
    errors.push({
      field: 'x',
      message: 'x must be a non-empty string',
      suggestion: 'Set x to a non-empty field name such as "date".',
    });
  }
  if (!nonempty(y) && !(Array.isArray(y) && y.length > 0 && y.every(nonempty))) {
    errors.push({
      field: 'y',
      message: 'y must be a non-empty string or a non-empty array of non-empty strings',
      suggestion: 'Set y to a non-empty field name or a non-empty array of field names.',
    });
  }
  if (
    groupby !== undefined &&
    !(Array.isArray(groupby) && groupby.every((field: unknown) => typeof field === 'string'))
  ) {
    errors.push({
      field: 'groupby',
      message: 'groupby must be an array of strings',
      suggestion: 'Set groupby to an array of field names such as ["series"].',
    });
  }
  return errors;
}

function readX(value: unknown): number | undefined {
  const numeric = finiteNumber(value);
  if (numeric !== undefined) return numeric;
  if (
    value instanceof Date ||
    (typeof value === 'string' && (value.includes('-') || value.includes('T')))
  ) {
    return readUtcDate(value)?.getTime();
  }
  return undefined;
}

interface Candidate {
  index: number;
  x: number;
  y: number;
}

/** Add one series' standard LTTB picks to the union of retained input indices. */
function selectSeries(candidates: Candidate[], points: number, kept: Set<number>): void {
  candidates.sort((a, b) => a.x - b.x || a.index - b.index);
  if (candidates.length <= points) {
    for (const candidate of candidates) kept.add(candidate.index);
    return;
  }
  const size = (candidates.length - 2) / (points - 2);
  let previous = candidates[0];
  kept.add(previous.index);
  for (let bucket = 0; bucket < points - 2; bucket++) {
    const nextStart = Math.floor((bucket + 1) * size) + 1;
    const nextEnd = Math.min(Math.floor((bucket + 2) * size) + 1, candidates.length);
    let averageX = 0;
    let averageY = 0;
    for (let j = nextStart; j < nextEnd; j++) {
      averageX += candidates[j].x / (nextEnd - nextStart);
      averageY += candidates[j].y / (nextEnd - nextStart);
    }
    const start = Math.floor(bucket * size) + 1;
    const end = Math.floor((bucket + 1) * size) + 1;
    let chosen = candidates[start];
    let largest = -1;
    for (let j = start; j < end; j++) {
      const candidate = candidates[j];
      const area = Math.abs(
        (previous.x - averageX) * (candidate.y - previous.y) -
          (previous.x - candidate.x) * (averageY - previous.y),
      );
      if (area > largest) {
        largest = area;
        chosen = candidate;
      }
    }
    kept.add(chosen.index);
    previous = chosen;
  }
  kept.add(candidates[candidates.length - 1].index);
}

/**
 * Thin each grouped series using Largest-Triangle-Three-Buckets (LTTB).
 *
 * Each y field is sampled independently within each group. Endpoints and rows
 * unreadable in every series are retained; all picks are returned in input order
 * without adding or changing row fields.
 *
 * @param data - Input rows.
 * @param transform - Point limit, x/y field names, and optional grouping fields.
 * @returns The union of each series' picks and unreadable rows, in input order.
 * @throws {TypeError} If the downsample options are invalid, even with empty data.
 */
export function runDownsample(data: DataRow[], transform: DownsampleTransform): DataRow[] {
  const errors = downsampleErrors(transform.downsample);
  if (errors.length) throw new TypeError(`Spec error: downsample.${errors[0].message}`);
  const { points, x, y, groupby = [] } = transform.downsample;
  const fields = typeof y === 'string' ? [y] : y;
  const groups = new Map<string, Candidate[][]>();
  const kept = new Set<number>();
  for (let index = 0; index < data.length; index++) {
    const row = data[index];
    const xValue = readX(row[x]);
    let candidate = false;
    if (xValue !== undefined) {
      const key = groupKey(row, groupby);
      let series = groups.get(key);
      if (!series) {
        series = fields.map(() => []);
        groups.set(key, series);
      }
      for (let i = 0; i < fields.length; i++) {
        const yValue = finiteNumber(row[fields[i]]);
        if (yValue !== undefined) {
          series[i].push({ index, x: xValue, y: yValue });
          candidate = true;
        }
      }
    }
    if (!candidate) kept.add(index);
  }
  for (const series of groups.values()) {
    for (const candidates of series) selectSeries(candidates, points, kept);
  }
  return data.filter((_, index) => kept.has(index));
}
