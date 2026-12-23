/** The words the compact format uses for choices that a chart spec writes as a missing key, null or false. */
import type { AggregateOp, FieldType } from '@opendata-ai/openchart-core';

/** Marks with a projection. */
export const MARKS = ['bar', 'line'] as const;

export const FIELD_TYPES = [
  'quantitative',
  'temporal',
  'nominal',
  'ordinal',
] as const satisfies readonly FieldType[];

/** Aggregates of a numeric field. `count` and `distinct` have their own position roles. */
export const MEASURES = [
  'sum',
  'mean',
  'median',
  'min',
  'max',
  'variance',
  'stdev',
  'variancep',
  'stdevp',
  'sampleVariance',
  'sampleStdev',
  'q1',
  'q3',
] as const satisfies readonly AggregateOp[];

/** `unset` leaves the key out of the spec and `null` writes null: the two draw different bars. */
export const STACKS = ['unset', 'null', 'zero', 'normalize', 'center', 'group', 'overlay'] as const;

/** `default` leaves the axis or legend key out and `hidden` turns the guide off. */
export const GUIDES = ['default', 'hidden'] as const;

/** The parent of a top-level filter condition. */
export const ROOT = 'root';

/** How many filter groups may enclose each other. Reading and drawing a filter are recursive. */
export const MAX_NESTING = 32;
