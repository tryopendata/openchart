/**
 * The chart family's semantic rules over a raw authored document, so errors keep the pointers
 * the author wrote. Data wrappers are opened first, so `data: { values }` is read as its rows,
 * and each error inside an opened wrapper is reported at the `values` array that holds the rows.
 * A legend placed by `orient` is read as its `position` the same way.
 */
import { jsonPointer } from '@opendata-ai/openchart-core';
import type { ValidationError } from '../types';
import { validateChartFamilySpec } from './chart-family';
import { collectAuthoredSpecErrors, isSpecObject } from './collect';
import { authoredLegendPath, readLegendOrients } from './legend-orient';
import { distinctErrors } from './structural';

// Layers are the only recursion the semantic validators do without a guard.
function hasLayerCycle(spec: Record<string, unknown>, ancestors: ReadonlySet<object>): boolean {
  if (ancestors.has(spec)) return true;
  if (!Array.isArray(spec.layer)) return false;
  const inside = new Set(ancestors).add(spec);
  return spec.layer.some((child: unknown) => isSpecObject(child) && hasLayerCycle(child, inside));
}

/** Open each `data: { values }` wrapper, recording the pointer of every `data` it opened. */
function withRowData(
  spec: Record<string, unknown>,
  prefix: string,
  opened: string[],
): Record<string, unknown> {
  const rows = { ...spec };
  if (isSpecObject(spec.data) && Array.isArray(spec.data.values)) {
    rows.data = spec.data.values;
    opened.push(`${prefix}/data`);
  }
  if (Array.isArray(spec.layer))
    rows.layer = spec.layer.map((child: unknown, index: number) =>
      isSpecObject(child)
        ? withRowData(child, prefix + jsonPointer('layer', index), opened)
        : child,
    );
  return rows;
}

// An error at an opened `data`, or inside it, names the authored rows under `values`.
function authoredDataPath(path: string, opened: readonly string[]): string {
  for (const data of opened) {
    if (path === data || path.startsWith(`${data}/`))
      return `${data}/values${path.slice(data.length)}`;
  }
  return path;
}

/**
 * The chart family's semantic errors for a raw document. A document whose layers contain
 * themselves gets none: the validators recurse through layers, and its cycle error stands alone.
 */
export function explainChartInput(
  spec: Record<string, unknown>,
  family: 'chart' | 'layer',
): ValidationError[] {
  if (hasLayerCycle(spec, new Set())) return [];
  const opened: string[] = [];
  const rows = withRowData(spec, '', opened);
  const orients: ValidationError[] = [];
  const aliased = new Set<string>();
  const readable = readLegendOrients(rows, orients, aliased);
  const errors = collectAuthoredSpecErrors(readable, family, (obj, found) => {
    found.push(...orients);
    return validateChartFamilySpec(obj, family, found);
  });
  return distinctErrors(
    errors.map((error) => {
      const path = authoredLegendPath(authoredDataPath(error.path, opened), aliased);
      return path === error.path ? error : { ...error, path };
    }),
  );
}
