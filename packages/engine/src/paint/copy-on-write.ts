/**
 * Path-anchored replacement on plain JSON trees. Only the containers along an
 * edited path are copied; every other branch, data rows included, keeps its
 * identity, and the input is never modified.
 */
import type { PaintPath } from './fields';

/** One replacement at a path from the root. */
export interface PaintEdit {
  path: PaintPath;
  value: string;
}

type Container = Record<string | number, unknown>;

/** Keep untouched getters unread and allow edits even when the source is frozen. */
export function shallowCopy(node: unknown): Container {
  const copy = Array.isArray(node) ? [] : {};
  for (const key of Object.keys(node as object)) {
    const descriptor = Object.getOwnPropertyDescriptor(node, key)!;
    descriptor.configurable = true;
    if ('value' in descriptor) descriptor.writable = true;
    Object.defineProperty(copy, key, descriptor);
  }
  return copy as Container;
}

/** Replace a checked leaf without invoking a getter or setter on the copy. */
export function replaceField(node: Container, key: string | number, value: unknown) {
  Object.defineProperty(node, key, { value, enumerable: true, writable: true, configurable: true });
}

/**
 * Return `root` with each edit applied, or `root` itself when there are none.
 * Every edit path must lead through objects or arrays that exist in `root`.
 */
export function withEdits<T>(root: T, edits: readonly PaintEdit[]): T {
  if (!edits.length) return root;
  const copies = new Set<unknown>();
  const top = shallowCopy(root);
  copies.add(top);
  for (const { path, value } of edits) {
    let node = top;
    for (const segment of path.slice(0, -1)) {
      let child = node[segment];
      if (!copies.has(child)) {
        child = shallowCopy(child);
        copies.add(child);
        replaceField(node, segment, child);
      }
      node = child as Container;
    }
    replaceField(node, path[path.length - 1], value);
  }
  return top as T;
}
