/** Group fields shared by authored measure checks and aggregate expansion. */
import {
  type DataRow,
  inferFieldType,
  jsonPointer,
  type Transform,
} from '@opendata-ai/openchart-core';
import { transformedFieldType } from '../transforms/columns';
import { isRecord } from './authored/rule';

type Input = Record<string, unknown>;

/** Read a field reference without treating constants or conditional values as dimensions. */
export function channelField(channel: unknown): string | undefined {
  return isRecord(channel) && typeof channel.field === 'string' ? channel.field : undefined;
}

/** Return the mark name for either spelling of a chart mark. */
export function measureMark(spec: Input): unknown {
  return isRecord(spec.mark) ? spec.mark.type : spec.mark;
}

function categoricalColor(spec: Input, color: unknown): boolean {
  if (!isRecord(color) || typeof color.field !== 'string') return false;
  const rows = (Array.isArray(spec.data) ? spec.data : []) as DataRow[];
  const transforms = Array.isArray(spec.transform) ? spec.transform : [];
  const type =
    color.type ??
    (transforms.length
      ? transformedFieldType(rows, transforms as Transform[], color.field)
      : undefined) ??
    inferFieldType(rows, color.field);
  return type === 'nominal' || type === 'ordinal';
}

function seriesChannels(spec: Input, encoding: Input): string[] {
  switch (measureMark(spec)) {
    case 'bar':
    case 'histogram':
      return categoricalColor(spec, encoding.color) ? ['color'] : [];
    case 'line':
      // With color present the line renderer takes the first dash in each color group.
      return categoricalColor(spec, encoding.color) ? ['color'] : ['strokeDash'];
    case 'point':
      return ['color', 'detail', 'size'];
    default:
      // Preserve the grouping of positional row counts on other marks.
      return ['color', 'detail', 'strokeDash'];
  }
}

/**
 * Find the dimensions retained by one aggregate. Before sugar expansion a bin or time
 * unit retains the derived value only, so its raw input cannot satisfy a later consumer.
 */
export function measureGroups(spec: Input): Set<string> {
  const encoding = spec.encoding as Input;
  const groups = new Set<string>();
  const channels = [
    'x',
    'y',
    ...(measureMark(spec) === 'line' || measureMark(spec) === 'point' ? [] : ['x2', 'y2']),
    ...seriesChannels(spec, encoding),
    'facet',
    'row',
    'column',
  ];
  for (const name of channels) {
    const channel = encoding[name];
    if (!isRecord(channel) || channel.aggregate !== undefined) continue;
    if (channel.bin || channel.timeUnit || (name === 'x' && measureMark(spec) === 'histogram'))
      continue;
    if (typeof channel.field === 'string') groups.add(channel.field);
  }
  return groups;
}

/** Visit only the fields read by a conditional definition, including nested predicates. */
export function conditionFields(
  value: unknown,
  path: string,
  visit: (field: string, path: string) => void,
): void {
  if (Array.isArray(value)) {
    for (const [index, item] of value.entries())
      conditionFields(item, path + jsonPointer(index), visit);
    return;
  }
  if (!isRecord(value)) return;
  if (typeof value.field === 'string') visit(value.field, `${path}/field`);
  for (const key of ['test', 'and', 'or', 'not']) {
    if (value[key] !== undefined) conditionFields(value[key], path + jsonPointer(key), visit);
  }
}

/** Locate the aggregate defining the current rows, across later row-preserving steps. */
export function finalAggregate(spec: Input) {
  if (!Array.isArray(spec.transform)) return;
  for (let index = spec.transform.length - 1; index >= 0; index--) {
    const step = spec.transform[index];
    if (!isRecord(step)) continue;
    if ('density' in step || 'fold' in step) return;
    if (Array.isArray(step.aggregate) && Array.isArray(step.groupby)) {
      return { index, groupby: step.groupby as string[] };
    }
  }
}
