/** Track the columns a pipeline exposes without running the transforms. */
import type { DataRow, FieldType, Transform } from '@opendata-ai/openchart-core';
/** Type evidence for omitted channel types after the given transforms. */
export function transformedFieldType(
  _data: DataRow[],
  _transforms: Transform[],
  _field: string,
): FieldType | undefined {
  throw new Error('Transformed types not implemented');
}
