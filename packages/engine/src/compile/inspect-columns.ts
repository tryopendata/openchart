/** Traces the columns a chart's channels read to source rows, transforms or channel shorthand. */
import { jsonPointer, type Transform } from '@opendata-ai/openchart-core';
import { reservedFields } from '../compiler/generated-fields';
import { conditionFields } from '../compiler/measure-fields';
import { applyColumnEffects, type Columns } from '../transforms/columns';
import { derivedOrigin } from './inspect-origins';
import { snapshot } from './inspect-snapshot';
import type {
  InspectedDefinition,
  InspectedField,
  InspectedOrigin,
  InspectedTransform,
} from './inspect-types';

/** A resolved channel and its name. */
export type Channel = [name: string, resolved: InspectedDefinition<unknown>];

/** Columns in the order they are first read. One that only a condition reads has no origin. */
export type ReadFields = Map<string, InspectedOrigin | undefined>;

/** Every column the channels read, with the origin of the `field` that names it. */
export function channelFields(channels: Channel[]): ReadFields {
  const fields: ReadFields = new Map();
  for (const [, { definition, origins }] of channels) {
    const entries = Array.isArray(definition) ? definition : [definition];
    for (const [index, entry] of entries.entries()) {
      const path = Array.isArray(definition) ? jsonPointer(index, 'field') : '/field';
      if (typeof entry?.field === 'string' && !fields.has(entry.field))
        fields.set(entry.field, origins[path]);
      conditionFields(entry?.condition, '', (field) => {
        if (!fields.has(field)) fields.set(field, undefined);
      });
    }
  }
  return fields;
}

/**
 * Authored steps keep their pointers. A generated step takes its origin from the channels that read
 * its output. The steps that normalize a histogram point at `mark.normalize`, and the count they
 * divide takes the `count` origin, because no channel reads it.
 */
export function inspectTransforms(
  steps: Transform[],
  authored: string[],
  fields: ReadFields,
  mark: string,
  count: InspectedOrigin,
): InspectedTransform[] {
  const outputs = new Map(fields);
  for (const step of steps.slice(authored.length))
    if ('joinaggregate' in step) outputs.set(step.joinaggregate[0].field as string, count);
  return steps.map((step, index) => {
    const definition = snapshot(step);
    if (index < authored.length) return { definition, pointer: authored[index] };
    if ('joinaggregate' in step || 'calculate' in step)
      return { definition, ...derivedOrigin([`${mark}/normalize`], mark) };
    const inputs = [...reservedFields([], [step])].flatMap((field) => {
      const origin = outputs.get(field);
      return origin ? (origin.inputs ?? [origin.pointer]) : [];
    });
    return { definition, ...derivedOrigin(inputs, mark) };
  });
}

/** Follow each column back to the last transform that writes it, or to the source rows. */
export function inspectFields(
  fields: ReadFields,
  source: Columns,
  transforms: readonly InspectedTransform[],
  rows: string,
): InspectedField[] {
  const writers = new Map<string, InspectedTransform>();
  let columns = source;
  for (const transform of transforms) {
    const next = applyColumnEffects(columns, [transform.definition]);
    for (const [field, column] of next)
      if (columns.get(field) !== column) writers.set(field, transform);
    columns = next;
  }
  return Array.from(fields, ([field, origin]) => {
    const writer = writers.get(field);
    if (!writer) return { field, pointer: rows };
    // A generated step can write columns for several channels, so name the one that reads this.
    const { pointer, inputs } = (writer.derived && origin) || writer;
    return { field, pointer, derived: true, ...(inputs && { inputs }) };
  });
}
