/**
 * Data transform pipeline.
 *
 * Runs an ordered sequence of transforms (filter, bin, calculate, timeUnit)
 * against a data array. Each transform produces a new array, feeding into
 * the next transform in sequence.
 */

import type { DataRow, Transform } from '@opendata-ai/openchart-core';
import { runAggregate } from './aggregate';
import { runBin } from './bin';
import { runDensity } from './density';
import { runDownsample } from './downsample';
import { runFilter } from './filter';
import { runFold } from './fold';
import { runJoinAggregate } from './joinaggregate';
import { calculateMeasured, measuredPredicate, nullStatisticFields } from './sample-statistics';
import { runTimeUnit } from './timeunit';
import { runWindow } from './window';

export { runAggregate } from './aggregate';
export { runBin } from './bin';
export { runCalculate } from './calculate';
export { isConditionalValueDef, resolveConditionalValue } from './conditional';
export { runDensity, silvermanBandwidth } from './density';
export { runDownsample } from './downsample';
export { runFilter } from './filter';
export { runFold } from './fold';
export { runJoinAggregate } from './joinaggregate';
export { evaluatePredicate, isRelativeTimeRef } from './predicates';
export { runTimeUnit } from './timeunit';
export { runWindow } from './window';

/**
 * Run a sequence of transforms against a data array.
 *
 * Each transform is applied in order, producing a new data array
 * that feeds into the next transform. The original data is not mutated.
 *
 * @param data - Input data rows.
 * @param transforms - Ordered array of transform definitions.
 * @returns Transformed data rows.
 * @throws {Error} Invalid window offsets have JSON Pointers relative to the transform array.
 */
export function runTransforms(data: DataRow[], transforms: Transform[]): DataRow[] {
  return continueTransforms(data, transforms, new Set());
}

/**
 * Run the later part of a pipeline whose earlier steps already ran.
 *
 * @param nullStatistics - `nullStatisticFields` of the steps that already ran.
 * @throws {Error} Invalid window offsets have JSON Pointers relative to the transform array.
 */
export function continueTransforms(
  data: DataRow[],
  transforms: Transform[],
  nullStatistics: ReadonlySet<string>,
): DataRow[] {
  let result = data;
  let unknowns = nullStatistics;

  for (const [index, transform] of transforms.entries()) {
    if ('filter' in transform) {
      result = runFilter(result, measuredPredicate(transform.filter, unknowns));
    } else if ('bin' in transform) {
      result = runBin(result, transform);
    } else if ('calculate' in transform) {
      result = calculateMeasured(result, transform, unknowns);
    } else if ('timeUnit' in transform) {
      result = runTimeUnit(result, transform);
    } else if ('aggregate' in transform) {
      result = runAggregate(result, transform);
    } else if ('joinaggregate' in transform) {
      result = runJoinAggregate(result, transform);
    } else if ('density' in transform) {
      result = runDensity(result, transform);
    } else if ('fold' in transform) {
      result = runFold(result, transform);
    } else if ('downsample' in transform) {
      result = runDownsample(result, transform);
    } else if ('window' in transform) {
      result = runWindow(result, transform, `/${index}`, unknowns);
    }
    unknowns = nullStatisticFields([transform], unknowns);
  }

  return result;
}
