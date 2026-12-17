/**
 * Chart-only compile path: validate and normalize a chart or layer spec
 * without the generic dispatch, so a chart bundle carries no other family's
 * validator. It runs the same checks, in the same order, as validateSpec.
 */

import type { ChartSpec, LayerSpec } from '@opendata-ai/openchart-core';
import { normalizeChartFamilySpec, warnAboutAnnotationIds } from './normalize';
import { specFamily, wrongChartFamilyError } from './spec-family';
import type { NormalizedChartSpec } from './types';
import { validateChartFamilySpec } from './validation/chart-family';
import {
  collectAuthoredSpecErrors,
  invalidSpecError,
  isSpecObject,
  nonObjectSpecError,
} from './validation/collect';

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
 * Validate and normalize a chart or layer spec after sugar expansion.
 *
 * @throws {Error} The wrong-compiler error for another typed family, or
 *   "Invalid spec:" with one line per validation error.
 */
export function compileChartFamily(spec: unknown): {
  spec: NormalizedChartSpec;
  warnings: string[];
} {
  if (!isSpecObject(spec)) throw invalidSpecError([nonObjectSpecError()]);
  assertChartFamily(spec);
  const family = specFamily(spec) as 'chart' | 'layer' | undefined;
  const errors = collectAuthoredSpecErrors(spec, family, (obj, bodyErrors) =>
    validateChartFamilySpec(obj, family as 'chart' | 'layer', bodyErrors),
  );
  if (errors.length) throw invalidSpecError(errors);

  const warnings: string[] = [];
  warnAboutAnnotationIds(spec.annotations, warnings);
  // The family check and validation establish the authored type.
  return {
    spec: normalizeChartFamilySpec(spec as unknown as ChartSpec | LayerSpec, warnings),
    warnings,
  };
}
