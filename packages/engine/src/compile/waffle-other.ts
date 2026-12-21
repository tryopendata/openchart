import type { DataRow } from '@opendata-ai/openchart-core';
import type { NormalizedChartSpec } from '../compiler/types';
import { advise, type WarningScope } from './warnings';

/** Resolved form of the opt-in `other` bucketing option. */
function resolveOtherOption(
  other: number | { threshold: number; label?: string } | undefined,
): { threshold: number; label: string } | null {
  if (other == null) return null;
  const threshold = typeof other === 'number' ? other : other.threshold;
  if (!Number.isFinite(threshold) || threshold <= 0) return null;
  return { threshold, label: (typeof other === 'object' && other.label) || 'Other' };
}

/**
 * Bucket sub-threshold waffle categories into one trailing "Other" category.
 *
 * Rewrites the rows rather than the marks so the color scale, the legend and
 * the grid can't disagree about which categories exist. Opt-in: a waffle
 * without `mark.other` still emits every category, however small.
 */
export function applyWaffleOther(spec: NormalizedChartSpec, warnings: WarningScope): DataRow[] {
  const { encoding, markDef } = spec;
  const option = resolveOtherOption(markDef.other);
  const colorField = encoding.color && 'field' in encoding.color ? encoding.color.field : undefined;
  const valueField = (encoding.y ?? encoding.x)?.field;
  if (!option || !colorField || !valueField) return spec.data;

  const totals = new Map<string, number>();
  for (const row of spec.data) {
    const value = Number(row[valueField] ?? 0);
    if (!Number.isFinite(value) || value < 0) continue;
    const cat = String(row[colorField] ?? '');
    totals.set(cat, (totals.get(cat) ?? 0) + value);
  }
  let grandTotal = 0;
  for (const value of totals.values()) grandTotal += value;
  if (grandTotal <= 0) return spec.data;

  const merged = new Set<string>();
  for (const [cat, value] of totals) {
    if (value / grandTotal < option.threshold) merged.add(cat);
  }
  if (merged.size < 2) return spec.data;

  const kept: DataRow[] = [];
  const bucketed: DataRow[] = [];
  for (const row of spec.data) {
    const cat = String(row[colorField] ?? '');
    if (merged.has(cat)) {
      bucketed.push({ ...row, [colorField]: option.label });
    } else {
      kept.push(row);
    }
  }
  advise(
    warnings,
    'waffle-other',
    '/mark/other',
    `[openchart] WAFFLE_OTHER_BUCKET: merged ${merged.size} categories under ${
      option.threshold * 100
    }% of the total into "${option.label}" (${[...merged].join(', ')})`,
  );
  return [...kept, ...bucketed];
}
