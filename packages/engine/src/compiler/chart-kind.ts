/**
 * Chart-only compile path: validate and normalize a chart or layer spec
 * without the generic dispatch, so a chart bundle carries no other family's
 * validator. It runs the same checks, in the same order, as validateSpec.
 */

import type { ChartSpec, LayerSpec } from '@opendata-ai/openchart-core';
import type { WarningScope } from '../compile/warnings';
import { checkChart, checkLayer } from './authored';
import { normalizeChartFamilySpec, warnAboutAnnotationIds } from './normalize';
import { specFamily, wrongChartFamilyError } from './spec-family';
import type { NormalizedChartSpec, ValidationError } from './types';
import { chartDispatchDiagnostics } from './validation/chart-family';
import {
  collectAuthoredSpecErrors,
  invalidSpecError,
  isSpecObject,
  nonObjectSpecError,
} from './validation/collect';
import { explainChartInput } from './validation/raw-chart';
import { structuralErrors } from './validation/structural';

/**
 * Reject a spec object that names another typed family. Call it before sugar
 * expansion, so another family's sugar never reports an error first.
 *
 * @throws {Error} Naming the compiler for that family, e.g. compileTable.
 */
export function assertChartFamily(spec: unknown): void {
  if (!isSpecObject(spec)) return;
  const family = specFamily(spec);
  if (family !== undefined && family !== 'chart' && family !== 'layer') {
    throw wrongChartFamilyError(family);
  }
}

/**
 * Errors in an authored chart or layer document before any shorthand expansion: its grammar,
 * retired fields, mark options, and the targeted mark and layer dispatch errors.
 */
function chartInputErrors(
  spec: Record<string, unknown>,
  family: 'chart' | 'layer',
): ValidationError[] {
  const check = family === 'layer' ? checkLayer : checkChart;
  const explain = (raw: Record<string, unknown>) => explainChartInput(raw, family);
  return structuralErrors(spec, check, explain, () => chartDispatchDiagnostics(spec, family));
}

/**
 * Every error validateSpec reports for an authored chart or layer document: its grammar and
 * targeted input errors merged with the semantic rules, all at authored JSON Pointers. The
 * semantic rules read the raw document with data wrappers opened, so a field that sugar later
 * moves is still reported where it was written.
 */
export function authoredChartErrors(
  spec: Record<string, unknown>,
  family: 'chart' | 'layer',
): ValidationError[] {
  const inputErrors = chartInputErrors(spec, family);
  return inputErrors.length ? inputErrors : explainChartInput(spec, family);
}

/**
 * Reject an authored chart or layer document before sugar can discard or rewrite a field. This
 * is the only validation a chart compile runs: specs derived from a checked document (layer
 * leaves, playback envelopes, facet panels) are normalized without another pass.
 *
 * @throws {Error} "Invalid spec:" for a non-object or with one line per authored error, including
 *   the unsupported-shape error for an object that names no family; the wrong-compiler error for
 *   another typed family.
 */
export function assertChartInput(spec: unknown): asserts spec is Record<string, unknown> {
  if (!isSpecObject(spec)) throw invalidSpecError([nonObjectSpecError()]);
  assertChartFamily(spec);
  const family = specFamily(spec);
  const errors =
    family === 'chart' || family === 'layer'
      ? authoredChartErrors(spec, family)
      : collectAuthoredSpecErrors(spec, undefined, () => undefined);
  if (errors.length) throw invalidSpecError(errors);
}

/**
 * Normalize a chart or layer spec that `assertChartInput` already accepted, after sugar
 * expansion, or one the engine derived from such a spec.
 */
export function normalizeCheckedChart(
  spec: Record<string, unknown>,
  scope?: WarningScope,
): {
  spec: NormalizedChartSpec;
  /** Source rows, with expanded transforms and fully resolved channel types. */
  expanded: ChartSpec;
  warnings: string[];
} {
  const warnings: string[] = [];
  warnAboutAnnotationIds(spec.annotations, scope ?? warnings);
  const normalized = normalizeChartFamilySpec(
    spec as unknown as ChartSpec | LayerSpec,
    scope ?? warnings,
  );
  return {
    spec: normalized,
    expanded: { ...spec, data: normalized.data, encoding: normalized.encoding } as ChartSpec,
    warnings,
  };
}
