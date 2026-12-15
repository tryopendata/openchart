/** Bind a sequence text annotation to one plotted observation. */
import type {
  DataRow,
  SequenceAnnotation,
  SequencePoint,
  SequenceResult,
  TextAnnotation,
} from '@opendata-ai/openchart-core';
import { evaluatePredicate } from '../transforms/predicates';
import { failure, success } from './diagnostics';
import type { SequenceFields } from './types';

type PointNote = Extract<SequenceAnnotation, { point: SequencePoint }>;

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
