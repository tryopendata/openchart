/** Stretches an automatic domain to the reference lines drawn against it. */
import type { Annotation, DataRow } from '@opendata-ai/openchart-core';
import { finiteNumber } from '../data/finite-number';
import { parseTemporalAnchor } from '../data/temporal-anchor';
import type { ResolvedScale, ResolvedScaleType } from './scales';
import { temporalDate } from './temporal-interval';

/** Parse a reference on a continuous axis using the same units as its observations. */
export function referenceValue(value: string | number, type: ResolvedScaleType) {
  if (type === 'time' || type === 'utc') {
    const date = parseTemporalAnchor(value);
    return Number.isFinite(+date) ? date : undefined;
  }
  if (!['linear', 'log', 'pow', 'sqrt', 'symlog'].includes(type)) return;
  const number = Number(value);
  if (!Number.isFinite(number) || (type === 'log' && number <= 0)) return;
  return number;
}

/** Whether any row has a value the scale can place. Without one, its domain is only a fallback. */
export function hasObservation(
  rows: readonly DataRow[],
  field: string,
  type: ResolvedScaleType,
): boolean {
  return rows.some((row) => {
    const value = row[field];
    if (value == null) return false;
    if (type === 'time' || type === 'utc') return Number.isFinite(+temporalDate(value));
    if (type === 'point' || type === 'band') return true;
    const number = finiteNumber(value);
    return number !== undefined && (type !== 'log' || number > 0);
  });
}

/**
 * Rows holding the reference values that fall outside the free ends of a fitted continuous domain.
 * Empty when every line is already inside, or when the author fixed the end it falls past.
 */
export function referenceExtentRows(
  annotations: readonly Annotation[],
  axis: 'x' | 'y',
  resolved: ResolvedScale,
): DataRow[] {
  const { channel, scale, type } = resolved;
  const config = channel.scale;
  if (!annotations?.length || config?.domain || !('clamp' in scale)) return [];
  const [low, high] = scale.domain().map(Number);
  if (!Number.isFinite(low) || !Number.isFinite(high)) return [];

  const rows: DataRow[] = [];
  for (const note of annotations) {
    if (note.type !== 'refline' || note[axis] === undefined) continue;
    const value = referenceValue(note[axis], type);
    if (value === undefined) continue;
    if (
      (+value < low && config?.domainMin === undefined) ||
      (+value > high && config?.domainMax === undefined)
    )
      rows.push({ [channel.field]: value });
  }
  return rows;
}
