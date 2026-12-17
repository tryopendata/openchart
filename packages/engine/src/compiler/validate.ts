/** Public validation dispatch across all visualization families. */
import type { VizSpec } from '@opendata-ai/openchart-core';
import { specFamily, type TypedSpecFamily } from './spec-family';
import type { ValidationError, ValidationResult } from './types';
import { validateBarListSpec } from './validation/barlist';
import { validateChartFamilySpec } from './validation/chart-family';
import { collectAuthoredSpecErrors, isSpecObject, nonObjectSpecError } from './validation/collect';
import { validateGeoMapSpec } from './validation/geo-map';
import { validateGraphSpec } from './validation/graph';
import { validateRaceSpec } from './validation/race';
import { validateSankeySpec } from './validation/sankey';
import { validateTableSpec } from './validation/table';
import { validateTileMapSpec } from './validation/tilemap';

function validateTypedSpecBody(
  family: TypedSpecFamily,
  spec: Record<string, unknown>,
  errors: ValidationError[],
): void {
  switch (family) {
    case 'table':
      validateTableSpec(spec, errors);
      break;
    case 'graph':
      validateGraphSpec(spec, errors);
      break;
    case 'sankey':
      validateSankeySpec(spec, errors);
      break;
    case 'tilemap':
      validateTileMapSpec(spec, errors);
      break;
    case 'map':
      validateGeoMapSpec(spec, errors);
      break;
    case 'barlist':
      validateBarListSpec(spec, errors);
      break;
    case 'race':
      validateRaceSpec(spec, errors);
      break;
  }
}

/**
 * Validate a spec at runtime, dispatching on its family. Checks structure,
 * required fields, encoding rules, data shape and field type compatibility,
 * and authored mark contracts before any sugar transformation.
 */
export function validateSpec(spec: unknown): ValidationResult {
  if (!isSpecObject(spec)) {
    return { valid: false, errors: [nonObjectSpecError()], normalized: null };
  }
  const family = specFamily(spec);
  const errors = collectAuthoredSpecErrors(spec, family, (obj, bodyErrors) => {
    if (family === 'chart' || family === 'layer') {
      return validateChartFamilySpec(obj, family, bodyErrors);
    }
    validateTypedSpecBody(family as TypedSpecFamily, obj, bodyErrors);
    return undefined;
  });
  return errors.length
    ? { valid: false, errors, normalized: null }
    : { valid: true, errors: [], normalized: spec as unknown as VizSpec };
}
