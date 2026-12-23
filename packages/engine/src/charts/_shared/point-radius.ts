/** The one place a point or beeswarm dot gets its radius, from a field, a condition or a constant. */
import type { DataRow, EncodingChannel } from '@opendata-ai/openchart-core';
import { buildSizeScale, SIZE_SCALE_DEFAULTS } from '../../compile/size-scale';
import type { NormalizedChartSpec } from '../../compiler/types';
import { finiteNumber } from '../../data/finite-number';
import { isConditionalValueDef, resolveConditionalValue } from '../../transforms/conditional';

/** Marks that draw one sized circle per row. */
export type SizedMark = 'point' | 'beeswarm';

/**
 * Default radius in pixels. Beeswarms carry hundreds of dots and the dodge layout trades
 * radius for swarm height, so theirs is smaller: at r=4 a 300-dot swarm stays inside a
 * typical chart area.
 */
const DEFAULT_RADIUS: Record<SizedMark, number> = { point: 5, beeswarm: 4 };

/** Where a playback row keeps the categories a conditional size tests, at the row's own period. */
const TESTED_VALUES = /* @__PURE__ */ Symbol('tested-values');

/** Give a row values that only its conditional size reads, in place of the row's own. */
export function withTestedValues(row: DataRow, tested: DataRow | undefined): DataRow {
  return tested ? ({ ...row, [TESTED_VALUES]: tested } as DataRow) : row;
}

function testedRow(row: DataRow): DataRow {
  const tested = (row as { [TESTED_VALUES]?: DataRow })[TESTED_VALUES];
  return tested ? { ...row, ...tested } : row;
}

/** The largest constant or conditional radius, for reserving space before rows are drawn. */
export function largestFixedRadius(
  markType: string,
  constant: number | undefined,
  size: NormalizedChartSpec['encoding']['size'],
): number {
  if (markType !== 'point' && markType !== 'beeswarm') return 0;
  const base = constant ?? (markType === 'point' ? 4 : 0);
  if (!isConditionalValueDef(size)) return base;
  const conditions = Array.isArray(size.condition) ? size.condition : [size.condition];
  return Math.max(
    finiteNumber(size.value) ?? base,
    ...conditions.map(({ value }) => finiteNumber(value) ?? 0),
  );
}

/**
 * Bind the spec's size settings to a lookup from a row to its radius in pixels.
 *
 * A size field reads the scale the size legend also builds, so the key and the marks agree.
 * A conditional size takes the first matching condition, then its own `value`. `mark.size`,
 * then the mark's default, applies when neither gives a radius, including a field whose
 * values are all equal.
 *
 * @returns A lookup that gives undefined for a row without a drawable radius, such as one
 *   with no value in the size field.
 */
export function pointRadiusFor(
  spec: NormalizedChartSpec,
  mark: SizedMark,
): (row: DataRow) => number | undefined {
  const size = spec.encoding.size;
  const constant = spec.markDef.size ?? DEFAULT_RADIUS[mark];
  const drawable = (radius: number) =>
    Number.isFinite(radius) && radius >= 0 ? radius : undefined;

  if (isConditionalValueDef(size)) {
    return (row) =>
      drawable(finiteNumber(resolveConditionalValue(testedRow(row), size)) ?? constant);
  }
  if (!size || !('field' in size) || !size.field) return () => drawable(constant);

  const { field } = size as EncodingChannel;
  const scale = buildSizeScale(size, spec.data, SIZE_SCALE_DEFAULTS[mark])?.scale;
  return (row) => {
    const value = finiteNumber(row[field]);
    if (value === undefined) return undefined;
    return drawable(scale ? scale(value) : constant);
  };
}
