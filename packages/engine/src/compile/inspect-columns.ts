/** Traces the columns a chart's channels read to source rows, transforms or channel shorthand. */
import { jsonPointer, type Transform } from '@opendata-ai/openchart-core';
import { reservedFields } from '../compiler/generated-fields';
import { applyColumnEffects, type Columns } from '../transforms/columns';
import { snapshot } from './inspect-snapshot';
import type { InspectedDefinition, InspectedField, InspectedTransform } from './inspect-types';

/** A resolved channel and its name. */
export type Channel = [name: string, resolved: InspectedDefinition<unknown>];

/** Every column the channels read, with the property that reads it. */
export function channelFields(channels: Channel[]): Map<string, string> {
  const fields = new Map<string, string>();
  for (const [, { definition, origins }] of channels) {
    const entries = Array.isArray(definition) ? definition : [definition];
    for (const [index, entry] of entries.entries()) {
      const path = Array.isArray(definition) ? jsonPointer(index, 'field') : '/field';
      if (typeof entry?.field === 'string' && !fields.has(entry.field) && origins[path])
        fields.set(entry.field, origins[path].pointer);
    }
  }
  return fields;
}

/** Authored steps keep their pointers. A generated step points at the shorthand that needs it. */
export function inspectTransforms(
  steps: Transform[],
  authored: string[],
  fields: Map<string, string>,
  mark: string,
): InspectedTransform[] {
  return steps.map((step, index) => {
    const definition = snapshot(step);
    if (index < authored.length) return { definition, pointer: authored[index] };
    const output = [...reservedFields([], [step])].find((field) => fields.has(field));
    const pointer = (output !== undefined && fields.get(output)) || mark;
    return { definition, pointer, derived: true };
  });
}

/** Follow each column back to the last transform that writes it, or to the source rows. */
export function inspectFields(
  fields: Iterable<string>,
  source: Columns,
  transforms: readonly InspectedTransform[],
  rows: string,
): InspectedField[] {
  const writers = new Map<string, string>();
  let columns = source;
  for (const { definition, pointer } of transforms) {
    const next = applyColumnEffects(columns, [definition]);
    for (const [field, column] of next)
      if (columns.get(field) !== column) writers.set(field, pointer);
    columns = next;
  }
  return Array.from(fields, (field) => {
    const writer = writers.get(field);
    return writer === undefined
      ? { field, pointer: rows }
      : { field, pointer: writer, derived: true };
  });
}
