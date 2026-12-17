/**
 * The chart family's semantic rules over a raw authored document, so errors keep the pointers
 * the author wrote. Data wrappers are opened first, so `data: { values }` is read as its rows.
 */
import type { ValidationError } from '../types';
import { validateChartFamilySpec } from './chart-family';
import { collectAuthoredSpecErrors, isSpecObject } from './collect';

// Layers are the only recursion the semantic validators do without a guard.
function hasLayerCycle(spec: Record<string, unknown>, ancestors: ReadonlySet<object>): boolean {
  if (ancestors.has(spec)) return true;
  if (!Array.isArray(spec.layer)) return false;
  const inside = new Set(ancestors).add(spec);
  return spec.layer.some((child: unknown) => isSpecObject(child) && hasLayerCycle(child, inside));
}

function withRowData(spec: Record<string, unknown>): Record<string, unknown> {
  const opened = { ...spec };
  if (isSpecObject(spec.data) && Array.isArray(spec.data.values)) opened.data = spec.data.values;
  if (Array.isArray(spec.layer))
    opened.layer = spec.layer.map((child: unknown) =>
      isSpecObject(child) ? withRowData(child) : child,
    );
  return opened;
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
  const rows = withRowData(spec);
  return collectAuthoredSpecErrors(rows, family, (obj, errors) =>
    validateChartFamilySpec(obj, family, errors),
  );
}
