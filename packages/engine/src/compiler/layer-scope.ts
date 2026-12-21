/** Shared channel, data and transform inheritance for authored and checked layer documents. */
type Input = Record<string, unknown>;
/** The active fields and their original locations for a single path down a layer tree. */
export type LayerScope = {
  data?: unknown;
  dataPath?: string;
  encoding?: Input;
  channels: Map<string, string>;
  transforms: unknown[];
  transformPaths: string[];
};

/** Extend a layer's effective data and encoding without modifying shared parent properties. */
export function inheritLayer(
  parent: LayerScope | undefined,
  child: object,
  path: string,
): LayerScope {
  const input = child as Input;
  const channels = new Map(parent?.channels);
  const encoding = input.encoding as Input | undefined;
  for (const key of Object.keys(encoding ?? {})) channels.set(key, path);
  const transforms = Array.isArray(input.transform) ? input.transform : [];
  return {
    data: input.data ?? parent?.data,
    dataPath: input.data !== undefined ? path : parent?.dataPath,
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
export function authoredPath(scope: LayerScope, leaf: string, path: string): string {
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
