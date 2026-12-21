import { getBreakpoint } from '../responsive/breakpoints';
import type { Annotation } from '../types/spec';

type Node = Record<string, unknown>;
const object = (value: unknown): Node | undefined =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Node)
    : undefined;

/** Matches layer compilation's parent-or-first-leaf annotation ownership. */
export function annotationSource(spec: unknown): { annotations: Annotation[]; path: string } {
  return activeAnnotationSource(spec);
}

/** Compilation applies the primary chart's breakpoint override after layer ownership. */
export function activeAnnotationSource(
  spec: unknown,
  width?: number,
): { annotations: Annotation[]; path: string } {
  const root = object(spec);
  const parent = Array.isArray(root?.annotations)
    ? { annotations: root.annotations, path: '/annotations' }
    : undefined;
  function firstLeaf(
    node: Node | undefined,
    path: string,
  ): { annotations: Annotation[]; path: string } | undefined {
    if (Array.isArray(node?.layer)) {
      for (const [index, child] of node.layer.entries()) {
        const result = firstLeaf(object(child), `${path}/layer/${index}`);
        if (result) return result;
      }
    } else if (node && 'mark' in node) {
      if (width !== undefined) {
        const breakpoint = getBreakpoint(width);
        const override = object(object(node.overrides)?.[breakpoint]);
        if (Array.isArray(override?.annotations))
          return {
            annotations: override.annotations,
            path: `${path}/overrides/${breakpoint}/annotations`,
          };
      }
      return (
        parent ?? {
          annotations: Array.isArray(node.annotations) ? node.annotations : [],
          path: `${path}/annotations`,
        }
      );
    }
  }
  return firstLeaf(root, '') ?? parent ?? { annotations: [], path: '/annotations' };
}
