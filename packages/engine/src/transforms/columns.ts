/** Predict field availability and type evidence without executing row transforms. */
import {
  type DataRow,
  type FieldType,
  inferFieldType,
  type Transform,
} from '@opendata-ai/openchart-core';
import type { ValidationError } from '../compiler/types';

/** A surviving source column can still be checked against its original values. */
export interface Column {
  readonly type: FieldType;
  readonly sample?: DataRow[];
  readonly nonScalar?: boolean;
}

/** Columns visible to the next transform or to the encoding. */
export type Columns = ReadonlyMap<string, Column>;

type ReadField = (field: unknown, path: string) => void;

function sourceColumn(field: string, sample: DataRow[], nonScalar: boolean): Column {
  let inferred: FieldType | undefined;
  return {
    sample,
    nonScalar,
    get type() {
      inferred ??= inferFieldType(sample, field);
      return inferred;
    },
  };
}

/** Collect bounded evidence in one pass, including keys whose values are all null. */
export function sourceColumns(rows: DataRow[]): Columns {
  const samples = new Map<string, DataRow[]>();
  const nonScalar = new Set<string>();
  for (const row of rows) {
    for (const field of Object.keys(row)) {
      let sample = samples.get(field);
      if (!sample) {
        sample = [];
        samples.set(field, sample);
      }
      const value = row[field];
      if (value == null) continue;
      if (typeof value === 'object' && !(value instanceof Date)) nonScalar.add(field);
      if (sample.length < 50) sample.push(row);
    }
  }
  const columns = new Map<string, Column>();
  for (const [field, sample] of samples)
    columns.set(field, sourceColumn(field, sample, nonScalar.has(field)));
  return columns;
}

/** Visit predicate reads with their authored paths, including nested logical operands. */
export function predicateFields(
  predicate: unknown,
  path: string,
  read: ReadField,
  ancestors = new Set<object>(),
): void {
  if (!predicate || typeof predicate !== 'object' || ancestors.has(predicate)) return;
  const node = predicate as Record<string, unknown>;
  ancestors.add(node);
  read(node.field, `${path}/field`);
  for (const op of ['and', 'or']) {
    const terms = node[op];
    if (Array.isArray(terms))
      for (const [i, term] of terms.entries())
        predicateFields(term, `${path}/${op}/${i}`, read, ancestors);
  }
  if ('not' in node) predicateFields(node.not, `${path}/not`, read, ancestors);
  ancestors.delete(node);
}

/** Match the values emitted by runTimeUnit, including the period-start form. */
export function timeUnitType(unit: unknown, output?: unknown): FieldType {
  if (output === 'start' || unit === 'yearmonth' || unit === 'yearmonthdate') return 'temporal';
  if (
    typeof unit === 'string' &&
    ['yearquarter', 'yearweek', 'monthdate', 'hoursminutes'].includes(unit)
  )
    return 'nominal';
  return 'quantitative';
}

function visitList(fields: unknown, path: string, read: ReadField): void {
  if (!Array.isArray(fields)) return;
  for (const [i, field] of fields.entries()) read(field, `${path}/${i}`);
}

function groupedColumns(input: Columns, groups: unknown) {
  const kept = new Map<string, Column>();
  if (Array.isArray(groups))
    for (const field of groups) {
      const column = input.get(field);
      if (column) kept.set(field, column);
    }
  return kept;
}

type WriteField = (field: unknown, path: string, type?: FieldType) => void;

function writeOperations(
  step: Extract<
    Transform,
    { aggregate: unknown } | { joinaggregate: unknown } | { window: unknown }
  >,
  input: Columns,
  read: ReadField,
  write: WriteField,
) {
  const name = 'aggregate' in step ? 'aggregate' : 'window' in step ? 'window' : 'joinaggregate';
  const operations =
    'aggregate' in step ? step.aggregate : 'window' in step ? step.window : step.joinaggregate;
  if ('window' in step && Array.isArray(step.sort)) {
    for (const [i, item] of step.sort.entries()) read(item?.field, `sort/${i}/field`);
  }
  if (!Array.isArray(operations)) return;
  operations.forEach((op, i) => {
    if (!op) return;
    read(op.field, `${name}/${i}/field`);
    const copy = op.op === 'lead' || op.op === 'lag' || op.op === 'first_value';
    write(
      op.as,
      `${name}/${i}/as`,
      copy ? (input.get(op.field)?.type ?? 'nominal') : 'quantitative',
    );
  });
}

function stepColumns(
  step: Transform,
  input: Map<string, Column>,
  read: ReadField,
  write: WriteField,
): Map<string, Column> {
  if ('groupby' in step) visitList(step.groupby, 'groupby', read);
  switch (true) {
    case 'filter' in step:
      predicateFields(step.filter, 'filter', read);
      break;
    case 'downsample' in step: {
      const d = step.downsample;
      read(d?.x, 'downsample/x');
      if (Array.isArray(d?.y)) visitList(d.y, 'downsample/y', read);
      else read(d?.y, 'downsample/y');
      visitList(d?.groupby, 'downsample/groupby', read);
      break;
    }
    case 'calculate' in step:
      read(step.calculate?.field, 'calculate/field');
      read(step.calculate?.field2, 'calculate/field2');
      write(step.as, 'as');
      break;
    case 'bin' in step:
      read(step.field, 'field');
      if (Array.isArray(step.as)) visitList(step.as, 'as', write);
      else write(step.as, 'as');
      break;
    case 'timeUnit' in step:
      read(step.field, 'field');
      write(step.as, 'as', timeUnitType(step.timeUnit, step.output));
      break;
    case 'density' in step: {
      read(step.density, 'density');
      const names = step.as ?? ['value', 'density'];
      write(names[0], step.as ? 'as/0' : 'density');
      write(names[1], step.as ? 'as/1' : 'density');
      return groupedColumns(input, step.groupby);
    }
    case 'fold' in step: {
      if (!Array.isArray(step.fold)) break;
      visitList(step.fold, 'fold', read);
      const types = new Set(step.fold.map((field) => input.get(field)?.type));
      const names = step.as ?? ['key', 'value'];
      write(names[0], step.as ? 'as/0' : 'fold', 'nominal');
      write(
        names[1],
        step.as ? 'as/1' : 'fold',
        types.size === 1 ? ([...types][0] ?? 'nominal') : 'nominal',
      );
      for (const field of step.fold) input.delete(field);
      break;
    }
    case 'aggregate' in step:
    case 'joinaggregate' in step:
    case 'window' in step:
      writeOperations(step, input, read, write);
      if ('aggregate' in step) return groupedColumns(input, step.groupby);
      break;
    default:
      // A malformed step already has a grammar diagnostic.
      step satisfies never;
  }
  return input;
}

/** Apply each step to its own input snapshot so siblings cannot read each other's outputs. */
export function applyColumnEffects(
  source: Columns,
  transforms: Transform[],
  errors?: ValidationError[],
): Columns {
  if (!transforms.length) return source;
  let columns = new Map(source);
  for (const [index, step] of transforms.entries()) {
    if (!step || typeof step !== 'object') continue;
    const outputs = new Map<string, Column>();
    function named(field: unknown, path: string): field is string {
      if (typeof field !== 'string') return false;
      if (field.trim()) return true;
      // downsampleErrors reports the entire x or y option with its accepted forms.
      if (!path.startsWith('downsample/x') && !path.startsWith('downsample/y'))
        errors?.push({
          code: 'INVALID_VALUE',
          path: `/transform/${index}/${path}`,
          message: 'A transform field name cannot be blank.',
          suggestion: 'Use a non-empty column name.',
        });
      return false;
    }
    const read: ReadField = (field, path) => {
      if (!named(field, path) || columns.has(field)) return;
      errors?.push({
        path: `/transform/${index}/${path}`,
        code: 'DATA_FIELD_MISSING',
        message: `Transform ${index} reads "${field}" before it is available.`,
        suggestion: `Use an input column (${[...columns.keys()].join(', ')}) or create "${field}" in an earlier transform.`,
      });
    };
    const write: WriteField = (field, path, type = 'quantitative') => {
      if (!named(field, path)) return;
      if (
        outputs.has(field) ||
        (path === 'fold' && 'fold' in step && !step.fold.includes(field) && columns.has(field)) ||
        (('aggregate' in step || 'density' in step) &&
          Array.isArray(step.groupby) &&
          step.groupby.includes(field))
      ) {
        errors?.push({
          path: `/transform/${index}/${path}`,
          code: 'INVALID_VALUE',
          message: `Transform ${index} emits "${field}" more than once.`,
          suggestion: 'Give each output a distinct name with as, separate from grouping fields.',
        });
      }
      outputs.set(field, { type });
    };
    columns = stepColumns(step, columns, read, write);
    for (const [field, column] of outputs) columns.set(field, column);
  }
  return columns;
}

/** Resolve all channels for one pipeline from a single scan of its rows. */
export function transformedColumns(
  data: DataRow[],
  transforms: Transform[],
  errors?: ValidationError[],
): Columns {
  return applyColumnEffects(sourceColumns(data), transforms, errors);
}

/** Type evidence for one omitted channel type, or undefined for a missing column. */
export function transformedFieldType(
  data: DataRow[],
  transforms: Transform[],
  field: string,
): FieldType | undefined {
  return transformedColumns(data, transforms).get(field)?.type;
}
