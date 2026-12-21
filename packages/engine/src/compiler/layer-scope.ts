/** Shared channel, data and transform inheritance for authored and checked layer documents. */
export const LEAF_ORIGIN = Symbol('leaf-origin');
export interface LeafOrigin {
  path: string;
  labels: string;
  scope: LayerScope;
}
type Input = Record<string, unknown>;
/** The active fields and their original locations for a single path down a layer tree. */
export type LayerScope = {
  data?: unknown;
  dataPath?: string;
  labelsPath?: string;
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
    labelsPath: input.labels !== undefined ? path : parent?.labelsPath,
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

function isObject(node: unknown): node is Input {
  return node !== null && typeof node === 'object' && !Array.isArray(node);
}

/** Read the root or first leaf theme before a draft has passed validation. */
export function draftLayerTheme(root: unknown): unknown {
  if (isObject(root) && root.theme) return root.theme;
  const seen = new Set<Input>();
  let node: unknown = root;
  while (isObject(node)) {
    if (!Array.isArray(node.layer)) return node.theme;
    if (seen.has(node)) return undefined;
    seen.add(node);
    node = node.layer[0];
  }
  return undefined;
}

/** Compare authored shapes before compiling, without claiming canonical rows or encodings. */
export function layerShapes(root: Input): Input[] {
  const leaves: Input[] = [];
  const ancestors = new Set<Input>();
  function visit(node: unknown, parent?: LayerScope): boolean {
    if (!isObject(node) || ancestors.has(node)) return false;
    const scope = inheritLayer(parent, node, '');
    if (!Array.isArray(node.layer)) {
      if (!node.mark) return false;
      leaves.push({
        mark: node.mark,
        fields: node.fields,
        encoding: scope.encoding,
        transform: scope.transforms,
      });
      return true;
    }
    ancestors.add(node);
    const ok = node.layer.length > 0 && node.layer.every((child) => visit(child, scope));
    ancestors.delete(node);
    return ok;
  }
  return visit(root) ? leaves : [];
}
