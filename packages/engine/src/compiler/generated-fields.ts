/** Reserve source names and transform outputs before assigning derived columns. */
import type { DataRow, Transform } from '@opendata-ai/openchart-core';

/** Reserve even a source column removed by a later transform. */
export function reservedFields(rows: DataRow[], transforms: Transform[]): Set<string> {
  const fields = new Set<string>();
  for (const row of rows) for (const key of Object.keys(row)) fields.add(key);
  for (const step of transforms) {
    if ('as' in step && step.as !== undefined) {
      if (Array.isArray(step.as)) for (const key of step.as) fields.add(key);
      else fields.add(step.as);
    }
    if ('density' in step && !step.as) {
      fields.add('value');
      fields.add('density');
    }
    if ('fold' in step && !step.as) {
      fields.add('key');
      fields.add('value');
    }
    const definitions =
      'window' in step
        ? step.window
        : 'aggregate' in step
          ? step.aggregate
          : 'joinaggregate' in step
            ? step.joinaggregate
            : [];
    for (const def of definitions) fields.add(def.as);
  }
  return fields;
}

/** Allocate the first unclaimed alias, keeping the traditional name when possible. */
export function allocateField(reserved: Set<string>, preferred: string): string {
  let name = preferred;
  let index = 1;
  while (reserved.has(name)) name = `${preferred}_${index++}`;
  reserved.add(name);
  return name;
}
