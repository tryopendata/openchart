/** Validate each leaf against the fields visible at its location. */
import { authoredPath, type LayerScope } from '../layer-scope';
import type { ValidationError } from '../types';
import { type ColumnSources, validateChartSpec } from './chart';

type Input = Record<string, unknown>;
/** Validate a complete effective leaf, including inputs inherited across multiple ancestors. */
export function validateLayerLeaf(
  scope: LayerScope,
  leaf: Input,
  path: string,
  errors: ValidationError[],
  sources: ColumnSources,
) {
  if (scope.data === undefined) {
    errors.push({
      path: `${path}/data`,
      code: 'MISSING_FIELD',
      message: 'The layer has no data.',
      suggestion: 'Provide data on this chart or one of its parent layers.',
    });
    return;
  }
  const effective = {
    ...leaf,
    data: scope.data,
    encoding: scope.encoding,
    transform: scope.transforms,
  };
  const problems: ValidationError[] = [];
  const columns = validateChartSpec(effective, problems, { inLayer: true }, sources);
  for (const problem of problems) {
    errors.push({ ...problem, path: authoredPath(scope, path, problem.path) });
  }
  return columns;
}
