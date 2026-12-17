/** Track inherited chart inputs and their authored paths while descending through layers. */
import type { ValidationError } from '../types';
import { validateChartSpec } from './chart';

type Input = Record<string, unknown>;
type Scope = {
  data?: unknown;
  dataPath?: string;
  encoding?: Input;
  channels: Map<string, string>;
  transforms: unknown[];
  transformPaths: string[];
};

/** Extend a layer's effective data and encoding without modifying shared parent properties. */
export function inheritLayer(parent: Scope | undefined, child: Input, path: string): Scope {
  const channels = new Map(parent?.channels);
  const encoding = child.encoding as Input | undefined;
  for (const key of Object.keys(encoding ?? {})) channels.set(key, path);
  const transforms = Array.isArray(child.transform) ? child.transform : [];
  return {
    data: child.data ?? parent?.data,
    dataPath: child.data !== undefined ? path : parent?.dataPath,
    encoding:
      encoding && parent?.encoding
        ? { ...parent.encoding, ...encoding }
        : (encoding ?? parent?.encoding),
    channels,
    transforms: [...(parent?.transforms ?? []), ...transforms],
    transformPaths: [
      ...(parent?.transformPaths ?? []),
      ...transforms.map((_, i) => `${path}/transform/${i}`),
    ],
  };
}

/** Attribute inherited channel, transform and data errors to their nearest author. */
function authoredPath(scope: Scope, leaf: string, path: string): string {
  const [, field, key, ...tail] = path.split('/');
  if (field === 'data') return (scope.dataPath ?? leaf) + path;
  if (field === 'encoding' && key !== undefined) {
    const channel = key.replace(/~1/g, '/').replace(/~0/g, '~');
    return (scope.channels.get(channel) ?? leaf) + path;
  }
  if (field === 'transform' && scope.transformPaths[Number(key)]) {
    return [scope.transformPaths[Number(key)], ...tail].join('/');
  }
  return leaf + path;
}

/** Validate a complete effective leaf, including inputs inherited across multiple ancestors. */
export function validateLayerLeaf(
  parent: Scope,
  leaf: Input,
  path: string,
  errors: ValidationError[],
): void {
  const scope = inheritLayer(parent, leaf, path);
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
  validateChartSpec(effective, problems, { inLayer: true });
  for (const problem of problems) {
    errors.push({ ...problem, path: authoredPath(scope, path, problem.path) });
  }
}
