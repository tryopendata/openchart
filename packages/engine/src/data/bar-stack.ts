/** Bar, column and histogram stacks accumulate in data units before scaling. */
import type { DataRow, EncodingChannel } from '@opendata-ai/openchart-core';
import { finiteNumber } from './finite-number';

/** Histograms require an explicit stack. Categorical bars also support an implicit one. */
export function isExplicitStack(mode: EncodingChannel['stack']): boolean {
  return mode === true || mode === 'zero' || mode === 'normalize' || mode === 'center';
}

/** Opposite signs extend from zero independently, so neither cancels the other. */
export function barStackExtent(rows: DataRow[], field: string): [number, number] {
  let low = 0;
  let high = 0;
  for (const row of rows) {
    const value = finiteNumber(row[field]);
    if (value === undefined) continue;
    if (value < 0) low += value;
    else high += value;
  }
  return [low, high];
}

/** Return the next segment's endpoints within one band or bin, in paint order. */
export function createBarStack(rows: DataRow[], field: string, mode: EncodingChannel['stack']) {
  const total = mode === 'center' || mode === 'normalize' ? barStackExtent(rows, field)[1] : 0;
  let positive = mode === 'center' ? -total / 2 : 0;
  let negative = 0;
  return (value: number): [number, number] | undefined => {
    if (value < 0) {
      // Prepared aggregates reject these modes. Preserve the existing raw-row policy.
      if (mode === 'center' || mode === 'normalize') return;
      const start = negative;
      negative += value;
      return [start, negative];
    }
    const start = positive;
    positive += mode === 'normalize' && total > 0 ? value / total : value;
    return [start, positive];
  };
}
