/** Turns checked compact output into a chart spec. */
import type { ChartSpec, DataRow } from '@opendata-ai/openchart-core';
import type { ValidationError } from '../compiler/types';
import { type Condition, decodeFilter } from './filter';
import type { GenerationRequest } from './types';

/** An x, y or color choice after `readOutput`. Which keys are present depends on the role. */
type Choice = Record<string, string>;

/** The chart branch of the compact format after `readOutput`. */
export interface CompactChart {
  mark: string;
  title: string;
  x: Choice;
  y: Choice;
  color: Choice;
  filter: Condition[];
}

function decodePosition(choice: Choice, typeOf: (field: string) => string) {
  const { role, field, aggregate, axis, stack } = choice;
  const measure = {
    count: { aggregate: 'count', type: 'quantitative' },
    distinct: { field, aggregate: 'distinct', type: 'quantitative' },
  }[role] ?? {
    field,
    type: typeOf(field),
    ...(aggregate !== undefined && aggregate !== 'none' && { aggregate }),
  };
  return {
    ...measure,
    ...(stack !== undefined && stack !== 'unset' && { stack: stack === 'null' ? null : stack }),
    ...(axis === 'hidden' && { axis: false }),
  };
}

/** Build the spec for a compact chart. Filter problems are reported at `/chart/filter`. */
export function decodeChart(
  chart: CompactChart,
  { fields }: GenerationRequest,
  rows: DataRow[],
  errors: ValidationError[],
): ChartSpec {
  const types = new Map(fields.map(({ name, type }) => [name, type]));
  const typeOf = (field: string) => types.get(field) as string;
  const { mark, title, x, y, color, filter } = chart;
  const transform = decodeFilter(filter, '/chart/filter', errors);
  return {
    mark,
    data: { values: rows },
    ...(transform.length > 0 && { transform }),
    encoding: {
      x: decodePosition(x, typeOf),
      y: decodePosition(y, typeOf),
      ...(color.split === 'series' && {
        color: {
          field: color.field,
          type: typeOf(color.field),
          ...(color.legend === 'hidden' && { legend: null }),
        },
      }),
    },
    ...(title !== '' && { chrome: { title } }),
  } as unknown as ChartSpec;
}
