/** Copies resolved values out of the compiler, so a result shares nothing with the document. */
import { isRecord } from '../compiler/authored/rule';

/** Plain JSON values that share nothing with the document. Internal symbol keys are left out. */
export function snapshot<T>(value: T): T {
  if (value instanceof Date) return value.toJSON() as T;
  if (Array.isArray(value)) return value.map(snapshot) as T;
  if (!isRecord(value)) return value;
  return Object.fromEntries(
    Object.entries(value).flatMap(([key, entry]) =>
      entry === undefined ? [] : [[key, snapshot(entry)]],
    ),
  ) as T;
}
