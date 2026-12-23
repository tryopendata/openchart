/** Validate inline summaries and the bar identities left by aggregation. */
import { type DataRow, jsonPointer } from '@opendata-ai/openchart-core';
import { resolveBarArrangement } from '../charts/bar/arrangement';
import { isBinnedBarEncoding } from '../charts/post-process';
import { finiteNumber } from '../data/finite-number';
import { isRecord } from './authored/rule';
import {
  channelField,
  conditionFields,
  finalAggregate,
  measureGroups,
  measureMark,
} from './measure-fields';
import type { NormalizedChartSpec, ValidationError } from './types';

type Input = Record<string, unknown>;
const EXPLICIT = 'Use an explicit aggregate transform with named outputs and encode those fields.';
const SERIES =
  'Use nominal or ordinal color for separate series, or remove the extra grouping field.';

function mismatch(path: string, message: string, suggestion = EXPLICIT): ValidationError {
  return { code: 'ENCODING_MISMATCH', path, message, suggestion };
}

function positionError(
  mark: unknown,
  name: string,
  channel: Input,
  encoding: Input,
  groups: Set<string>,
): ValidationError | undefined {
  const path = jsonPointer('encoding', name, 'aggregate');
  if (encoding.time) {
    const fields = new Set([channelField(encoding.time), ...groups, channelField(encoding.key)]);
    return mismatch(
      path,
      'An inline aggregate would lose playback identity.',
      `Use an explicit aggregate transform with groupby: ${JSON.stringify([...fields].filter(Boolean))} to retain time and identity.`,
    );
  }
  if (channel.bin || channel.timeUnit || (mark === 'histogram' && name === 'x'))
    return mismatch(path, 'A position cannot combine an aggregate with binning or a time unit.');
  if (channel.type !== undefined && channel.type !== 'quantitative')
    return mismatch(
      jsonPointer('encoding', name, 'type'),
      'An aggregate produces a quantitative value.',
      'Set type to "quantitative" or use an explicit aggregate transform.',
    );
  const supported = mark === 'bar' || mark === 'line' || mark === 'point' || mark === 'histogram';
  const rowCount =
    channel.aggregate === 'count' && channel.field === undefined && mark !== 'density';
  if (!supported && !rowCount)
    return mismatch(path, `Inline ${channel.aggregate} is unsupported on a ${mark} mark.`);
  return undefined;
}

function lostField(name: string, field: string, path: string, bar: boolean): ValidationError {
  if (bar && ['color', 'detail', 'size', 'opacity'].includes(name))
    return mismatch(
      path,
      `Field "${field}" would split a bar into groups without a distinct band or series.`,
      SERIES,
    );
  return mismatch(
    path,
    `Field "${field}" is unavailable after aggregation.`,
    `Encode a grouping field or repeat a positional measure in the tooltip. ${EXPLICIT}`,
  );
}

function validateConsumer(
  name: string,
  channel: unknown,
  path: string,
  measures: Input[],
  groups: Set<string>,
  bar: boolean,
  errors: ValidationError[],
) {
  if (!isRecord(channel)) return;
  if (channel.aggregate !== undefined) {
    const match =
      name === 'tooltip' &&
      measures.some((m) => m.aggregate === channel.aggregate && m.field === channel.field);
    if (!match || channel.bin || channel.timeUnit)
      errors.push(
        mismatch(
          `${path}/aggregate`,
          'Only positional aggregates and tooltips repeating the same operation and field are supported.',
        ),
      );
    else if (channel.type !== undefined && channel.type !== 'quantitative')
      errors.push(
        mismatch(
          `${path}/type`,
          'A measure tooltip must be quantitative.',
          'Set type to "quantitative".',
        ),
      );
    return;
  }
  if (!measures.length) return;
  if (typeof channel.field === 'string' && !groups.has(channel.field))
    errors.push(lostField(name, channel.field, `${path}/field`, bar));
  conditionFields(channel.condition, `${path}/condition`, (field, pointer) => {
    if (!groups.has(field)) errors.push(lostField(name, field, pointer, false));
  });
}

/** Check an effective, pre-expansion leaf without evaluating transforms. */
export function validateMeasures(spec: Input, errors: ValidationError[]): void {
  if (!isRecord(spec.encoding)) return;
  const encoding = spec.encoding;
  const mark = measureMark(spec);
  const bar = mark === 'bar' || mark === 'histogram';
  const groups = measureGroups(spec);
  const measures: Input[] = [];
  if (mark === 'histogram' && !encoding.y) measures.push({ aggregate: 'count' });
  for (const name of ['x', 'y']) {
    const channel = encoding[name];
    if (!isRecord(channel) || channel.aggregate === undefined) continue;
    const error = positionError(mark, name, channel, encoding, groups);
    if (error) errors.push(error);
    measures.push(channel);
  }
  if (encoding.time && measures.length) return;
  if (!measures.length && bar) checkBarGroups(spec, groups, errors);
  if (measures.length) {
    for (const axis of ['x', 'y']) {
      const channel = encoding[axis];
      if (!isRecord(channel) || !isRecord(channel.axis)) continue;
      const field = channel.axis.labelField;
      if (typeof field === 'string' && !groups.has(field))
        errors.push(
          lostField(axis, field, jsonPointer('encoding', axis, 'axis', 'labelField'), false),
        );
    }
  }
  for (const [name, channel] of Object.entries(encoding)) {
    if (name === 'x' || name === 'y') continue;
    const path = jsonPointer('encoding', name);
    if (Array.isArray(channel)) {
      for (const [i, entry] of channel.entries())
        validateConsumer(name, entry, path + jsonPointer(i), measures, groups, bar, errors);
    } else validateConsumer(name, channel, path, measures, groups, bar, errors);
  }
}

function checkBarGroups(spec: Input, groups: Set<string>, errors: ValidationError[]) {
  const step = finalAggregate(spec);
  if (!step) return;
  const encoding = spec.encoding as Input;
  for (const name of ['detail', 'color', 'size', 'opacity']) {
    const field = channelField(encoding[name]);
    if (field && !groups.has(field) && step.groupby.includes(field))
      errors.push(lostField(name, field, jsonPointer('encoding', name, 'field'), true));
  }
}

function barDimensions(chart: NormalizedChartSpec) {
  const { encoding } = chart;
  const binned = isBinnedBarEncoding(chart.markType, encoding);
  const band = binned || encoding.x?.type !== 'quantitative' ? 'x' : 'y';
  const names = ['facet', 'row', 'column', 'time', band];
  if (binned) names.push('x2');
  const color = encoding.color;
  const hasSeries =
    color && 'field' in color && (color.type === 'nominal' || color.type === 'ordinal');
  if (hasSeries) names.push('color');
  const dimensions = names.flatMap((name) => {
    const channel = (encoding as Input)[name];
    const field = channelField(channel);
    if (!field) return [];
    const panel = name === 'facet' || name === 'row' || name === 'column';
    const temporal = name === band && isRecord(channel) && channel.type === 'temporal';
    const edge = binned && (name === 'x' || name === 'x2');
    function coordinate(value: unknown) {
      if (panel) return String(value ?? '__default__');
      if (temporal) return new Date(value as string).getTime();
      if (edge) return finiteNumber(value);
      return String(value ?? '');
    }
    return [{ name, field, coordinate }];
  });
  return { dimensions, band, hasSeries };
}

/** Check stack compatibility and visible bar identities on the actual aggregate rows. */
export function validatePreparedMeasures(
  chart: NormalizedChartSpec,
  expanded: Input,
): ValidationError[] {
  if (chart.markType !== 'bar') return [];
  const step = finalAggregate(expanded);
  if (!step && !isBinnedBarEncoding(chart.markType, chart.encoding)) return [];
  const { dimensions, band, hasSeries } = barDimensions(chart);
  const axis = band === 'x' ? 'y' : 'x';
  const value = chart.encoding[axis];
  const { mode } = resolveBarArrangement(chart.encoding);
  const checkSign = value && hasSeries && (mode === 'normalize' || mode === 'center');
  if (!step && !checkSign) return [];
  const seen = new Map<string, DataRow>();
  for (const row of chart.data) {
    if (checkSign) {
      const total = finiteNumber(row[value.field]);
      if (total !== undefined && total < 0)
        return [
          mismatch(
            jsonPointer('encoding', axis, 'stack'),
            `Stack "${mode}" requires nonnegative bar totals, received ${total}.`,
            `Set stack: null on encoding.${axis} to show signed values separately.`,
          ),
        ];
    }
    if (!step) continue;
    const key = JSON.stringify(dimensions.map(({ field, coordinate }) => coordinate(row[field])));
    const prior = seen.get(key);
    if (!prior) {
      seen.set(key, row);
      continue;
    }
    const mixed = dimensions.find(({ field }) => prior[field] !== row[field]);
    if (mixed)
      return [
        mismatch(
          jsonPointer('encoding', mixed.name, 'field'),
          `Different values of "${mixed.field}" map to the same bar identity.`,
          'Normalize categories to a single type and representation before grouping.',
        ),
      ];
    const index = step.groupby.findIndex((field) => prior[field] !== row[field]);
    const path = jsonPointer('transform', step.index, 'groupby');
    return [
      mismatch(
        index < 0 ? path : path + jsonPointer(index),
        'Multiple aggregate rows occupy the same bar in one panel.',
        SERIES,
      ),
    ];
  }
  return [];
}
