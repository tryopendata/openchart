/** Public validation dispatch across all visualization families. */
import type { VizInput } from '@opendata-ai/openchart-core';
import { visualizationChecks } from './authored/visualization';
import { authoredChartErrors } from './chart-kind';
import { specFamily, type TypedSpecFamily } from './spec-family';
import type { ValidationError, ValidationResult } from './types';
import { validateBarListSpec } from './validation/barlist';
import { collectAuthoredSpecErrors, isSpecObject, nonObjectSpecError } from './validation/collect';
import { validateGeoMapSpec } from './validation/geo-map';
import { validateGraphSpec } from './validation/graph';
import { validateRaceSpec } from './validation/race';
import { validateSankeySpec } from './validation/sankey';
import { structuralErrors } from './validation/structural';
import { validateTableSpec } from './validation/table';
import { tableColumnDiagnostics } from './validation/table-columns';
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

// The authored grammar first; semantic rules read only structurally sound input.
function typedSpecErrors(
  family: TypedSpecFamily | undefined,
  spec: Record<string, unknown>,
): ValidationError[] {
  const semantic = (raw: Record<string, unknown>) =>
    collectAuthoredSpecErrors(raw, family, (obj, bodyErrors) => {
      validateTypedSpecBody(family as TypedSpecFamily, obj, bodyErrors);
      return undefined;
    });
  if (family === undefined) return semantic(spec);
  const structural = structuralErrors(
    spec,
    visualizationChecks[family],
    semantic,
    undefined,
    family === 'table' ? tableColumnDiagnostics : undefined,
  );
  return structural.length ? structural : semantic(spec);
}

/**
 * Validate a spec at runtime, dispatching on its family. Checks the authored grammar of the raw
 * document, then required fields, encoding rules, data shape, field type compatibility and mark
 * contracts. Errors carry the authored JSON Pointers. The spec is never modified.
 */
export function validateSpec(spec: unknown): ValidationResult {
  if (!isSpecObject(spec)) {
    return { valid: false, errors: [nonObjectSpecError()], spec: null };
  }
  const family = specFamily(spec);
  const errors =
    family === 'chart' || family === 'layer'
      ? authoredChartErrors(spec, family)
      : typedSpecErrors(family, spec);
  return errors.length
    ? { valid: false, errors, spec: null }
    : { valid: true, errors: [], spec: spec as unknown as VizInput };
}
