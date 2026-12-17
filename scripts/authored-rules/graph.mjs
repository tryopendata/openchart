/** Traversal of compiled rule nodes, shared by compilation checks and emission. */
import { UnsupportedSchemaError } from './refs.mjs';

const SAME_VALUE_EDGES = ['all', 'o', 'one', 'no', 'f', 'y', 'z'];

/**
 * Rejects recursion through allOf, anyOf, oneOf, not and if alone. Those apply to the same value,
 * so such a cycle would recurse forever at runtime without reading deeper into the input.
 *
 * @throws {UnsupportedSchemaError} When a rule reaches itself through those keywords only.
 */
export function assertConsumesInput(root, ref) {
  const done = new Set();
  const active = new Set();
  function walk(node) {
    if (done.has(node)) return;
    if (active.has(node))
      throw new UnsupportedSchemaError(ref, 'a recursive reference that never reads deeper');
    active.add(node);
    for (const edge of SAME_VALUE_EDGES) for (const next of [node[edge] ?? []].flat()) walk(next);
    active.delete(node);
    done.add(node);
  }
  const all = new Set();
  (function collect(node) {
    if (all.has(node)) return;
    all.add(node);
    for (const next of childrenOf(node)) collect(next);
  })(root);
  for (const node of all) walk(node);
}

/** Every child node of a rule node, in a fixed order. */
export function childrenOf(node) {
  return [
    ...Object.values(node.p ?? {}),
    ...[node.a, node.i].filter(Boolean),
    ...(node.u ?? []),
    ...(node.o ?? []),
    ...(node.one ?? []),
    ...(node.all ?? []),
    ...[node.no, node.f, node.y, node.z].filter(Boolean),
  ];
}
