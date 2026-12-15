/** Monthly comparison with North in the second palette slot, in both storage shapes. */
import type {
  ChartSpec,
  SequenceResult,
  SequenceSpec,
  SequenceViewSpec,
} from '@opendata-ai/openchart-core';
import { prepareBase } from '../base';
export const regions = ['South', 'North', 'West'] as const;
export const values = [51, 49, 47, 42, 45, 51, 52, 53, 54, 56, 57, 58];
export function rates(long = false): ChartSpec {
  const rows = values.map((North, i) => ({
    Date: `2024-${String(i + 1).padStart(2, '0')}-01`,
    South: North + 70,
    North,
    West: North - 35,
  }));
  return {
    data: long
      ? rows.flatMap((row) =>
          regions.map((Region) => ({ Date: row.Date, Region, Rate: row[Region] })),
        )
      : rows,
    ...(!long
      ? { transform: [{ fold: [...regions], as: ['Region', 'Rate'] as [string, string] }] }
      : {}),
    mark: 'line',
    encoding: {
      x: { field: 'Date', type: 'temporal' },
      y: { field: 'Rate', type: 'quantitative' },
      color: { field: 'Region', type: 'nominal' },
    },
  };
}
export function sequence(): SequenceSpec {
  const fit: SequenceViewSpec = {
    transform: [{ filter: { field: 'Region', equal: 'North' } }],
    encoding: { y: { scale: { domain: 'filtered', zero: false, nice: false } } },
    annotations: [{ ref: 'spring' }],
  };
  return {
    version: 1,
    start: 'visible',
    intro: { style: 'draw', durationMs: 1200 },
    annotations: [
      { id: 'spring', type: 'range', x1: '2024-03-01', x2: '2024-06-01', label: 'Spring' },
      {
        id: 'low',
        type: 'text',
        text: 'April low',
        point: {
          and: [
            { field: 'Region', equal: 'North' },
            { field: 'Date', equal: '2024-04-01' },
          ],
        },
      },
    ],
    steps: [
      {
        id: 'band',
        name: 'Mark spring',
        atMs: 3000,
        durationMs: 400,
        spec: { annotations: [{ ref: 'spring' }] },
      },
      { id: 'focus', name: 'Only North', atMs: 5000, durationMs: 800, spec: fit },
      {
        id: 'zoom',
        name: 'Zoom to spring',
        atMs: 7000,
        durationMs: 1000,
        spec: {
          ...fit,
          encoding: { ...fit.encoding, x: { scale: { domain: ['2024-03-01', '2024-06-01'] } } },
          annotations: [{ ref: 'spring' }, { ref: 'low' }],
        },
      },
      { id: 'return', name: 'Return to chart', atMs: 10000, durationMs: 900, spec: {} },
    ],
  };
}
export function value<T>(result: SequenceResult<T>): T {
  if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}
export function context(width = 640) {
  return value(prepareBase(rates(), { width, height: 420 }));
}
export function north() {
  const c = context();
  return {
    series: ['North'],
    hidden: ['South', 'West'],
    rows: c.prepared.chartSpec.data.filter((r) => r.Region === 'North'),
  };
}
export const zoom = {
  x: [Date.UTC(2024, 2, 1), Date.UTC(2024, 5, 1)],
  y: [41.2, 58.8],
} satisfies import('../types').SequenceDomains;
