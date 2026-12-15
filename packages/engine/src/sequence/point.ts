/** Bind a sequence text annotation to one plotted observation. */
import type {
  DataRow,
  SequenceAnnotation,
  SequencePoint,
  SequenceResult,
  TextAnnotation,
} from '@opendata-ai/openchart-core';
import { finiteNumber } from '../data/finite-number';
import { temporalDate } from '../layout/temporal-interval';
import { evaluatePredicate } from '../transforms/predicates';
import { failure, success } from './diagnostics';
import type { SequenceDomains, SequenceFields } from './types';

type PointNote = Extract<SequenceAnnotation, { point: SequencePoint }>;

/** Exclude gaps and off-screen observations without clipping the source line. */
export function plottedRows(
  rows: DataRow[],
  fields: SequenceFields,
  domains: SequenceDomains,
): DataRow[] {
  return rows.filter((row) => {
    const y = finiteNumber(row[fields.y]);
    if (y === undefined || y < domains.y[0] || y > domains.y[1]) return false;
    const x = temporalDate(row[fields.x]).getTime();
    return x >= domains.x[0] && x <= domains.x[1];
  });
}

/** Replace a point predicate with literal coordinates from the matching plotted row. */
export function resolvePoint(
  note: PointNote,
  rows: DataRow[],
  fields: SequenceFields,
): SequenceResult<TextAnnotation> {
  const { point, ...text } = note;
  let match: DataRow | undefined;
  for (const row of rows) {
    if (!evaluatePredicate(row, point)) continue;
    if (match) {
      return failure(
        'ambiguous-point',
        'point',
        `Annotation "${note.id}" matches multiple plotted observations.`,
        'Narrow the predicate by series and date or remove duplicate observations.',
      );
    }
    match = row;
  }
  if (!match) {
    return failure(
      'unresolved-point',
      'point',
      `Annotation "${note.id}" matches no plotted observation.`,
      'Check the transformed fields, series filter, axis limits and missing values.',
    );
  }
  const date = match[fields.x];
  const x = date instanceof Date ? date.toISOString() : String(date);
  return success({ ...text, x, y: Number(match[fields.y]) });
}
