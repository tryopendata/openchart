/**
 * The categories a conditional size tests, per key and period. The matrix holds one value of
 * a category per key, which suits a color or a label but not a test that changes by period.
 */
import type { DataRow } from '@opendata-ai/openchart-core';
import type { PlaybackMatrix } from './matrix';
import { type PlaybackTimeEncoding, readPeriod } from './periods';

/** The tested fields of the row a key had at a period, or of the nearest one that had a row. */
export type TestedCategories = (keyIndex: number, period: number) => DataRow | undefined;

/**
 * Index the tested fields of every row by the matrix's keys and periods. A period without a
 * row takes the key's last one before it, or its first one when there is none. Returns
 * undefined when nothing is tested.
 */
export function testedCategories(
  rows: DataRow[],
  fields: string[],
  { identity, time }: { identity: string; time: PlaybackTimeEncoding },
  matrix: PlaybackMatrix,
): TestedCategories | undefined {
  if (fields.length === 0) return undefined;
  const periodIndexes = new Map(matrix.periods.map(({ value }, index) => [value, index]));
  const byKey = new Map(
    matrix.keys.map((key) => [key, new Array<DataRow | undefined>(matrix.periods.length)]),
  );
  for (const row of rows) {
    const period = readPeriod(row[time.field], time.type ?? 'temporal');
    const index = period && periodIndexes.get(period.value);
    const cells = byKey.get(String(row[identity]));
    if (index === undefined || !cells) continue;
    cells[index] = Object.fromEntries(fields.map((field) => [field, row[field]]));
  }
  const series = matrix.keys.map((key) => {
    const cells = byKey.get(key) ?? [];
    let held = cells.find((cell) => cell !== undefined);
    return Array.from(cells, (cell) => {
      held = cell ?? held;
      return held;
    });
  });
  return (keyIndex, period) => series[keyIndex][period];
}
