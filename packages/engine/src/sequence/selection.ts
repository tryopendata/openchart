/** Select complete series from the rows the base chart actually drew. */
import type { SequenceResult, SequenceViewSpec } from '@opendata-ai/openchart-core';
import { evaluatePredicate } from '../transforms/predicates';
import { failure, success } from './diagnostics';
import type { Selection, SequenceContext } from './types';

/** Intersect a destination's filter with authored visibility after base transforms. */
export function selectSeries(
  context: SequenceContext,
  view: SequenceViewSpec,
): SequenceResult<Selection> {
  const { prepared, fields, base } = context;
  const filter = view.transform?.[0].filter;
  if (filter && filter.field !== fields.color) {
    return failure(
      'unsupported-filter',
      'transform[0].filter.field',
      'The filter must select whole series by the color field.',
      `Set field to "${fields.color}".`,
    );
  }

  const rows = prepared.options.frameCapture?.renderSpec?.data;
  if (!rows) {
    return failure(
      'missing-capture',
      'transform',
      'The prepared chart has no captured render data.',
      'Prepare the base again as a single line panel.',
    );
  }
  const matching = new Set<string>();
  for (const row of rows) {
    if (!filter || evaluatePredicate(row, filter)) matching.add(String(row[fields.color]));
  }
  const series = base.series.filter((name) => matching.has(name));
  if (series.length === 0) {
    return failure(
      'empty-selection',
      'transform[0].filter',
      'The filter matches no visible series.',
      'Choose a visible series from the base chart or remove the filter.',
    );
  }
  return success({
    series,
    hidden: [
      ...prepared.chartSpec.hiddenSeries,
      ...base.series.filter((name) => !matching.has(name)),
    ],
    rows: rows.filter((row) => matching.has(String(row[fields.color]))),
  });
}
