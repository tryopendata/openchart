/** Validate a two-layer figure whose layers each have their own x axis. */
import { type Breakpoint, jsonPointer } from '@opendata-ai/openchart-core';
import type { ValidationError } from '../types';
import { isSpecObject } from './collect';
import { type ResolutionLeaf, resolvePosition } from './layer-resolution';

type Input = Record<string, unknown>;

const SIDES = ['bottom', 'top'] as const;
const X_FIELDS = ['x', 'x1', 'x2'] as const;

/** The first leaf owns the bottom axis and the second the top, at every breakpoint. */
function checkSides(leaves: ResolutionLeaf[], errors: ValidationError[]) {
  const reported = new Set<string>();
  for (const [index, leaf] of leaves.entries()) {
    const overrides = isSpecObject(leaf.node.overrides) ? Object.keys(leaf.node.overrides) : [];
    for (const breakpoint of [undefined, ...overrides] as (Breakpoint | undefined)[]) {
      const x = resolvePosition(leaf, 'x', breakpoint);
      const side = isSpecObject(x?.channel.axis) ? x.channel.axis.orient : undefined;
      if (!x || side === undefined || side === SIDES[index]) continue;
      const path = x.path('axis/orient');
      if (reported.has(path)) continue;
      reported.add(path);
      errors.push({
        code: 'INVALID_VALUE',
        path,
        message: `With independent x, the ${index ? 'second' : 'first'} layer (${leaf.path}) draws the ${SIDES[index]} axis, so its axis cannot move to the ${side}.`,
        suggestion: `Use "orient": "${SIDES[index]}" or remove it. To swap the axes, swap the two layers.`,
      });
    }
  }
}

/** The same annotation measured on y alone, when the author gave enough to draw one. */
function withoutX(annotation: Input): string {
  const { type, x: _x, x1: _x1, x2: _x2, text, label, y, y1, y2 } = annotation;
  const name = label ?? text;
  const fix =
    type === 'range' && y1 !== undefined && y2 !== undefined
      ? { type, y1, y2, ...(name === undefined ? {} : { label: name }) }
      : type !== 'range' && y !== undefined
        ? { type: 'refline', y, ...(name === undefined ? {} : { label: name }) }
        : undefined;
  return fix
    ? `Use ${JSON.stringify(fix)}, or draw each layer as its own chart to annotate x.`
    : 'Remove it, or draw each layer as its own chart to annotate x.';
}

/** An annotation has no field naming a layer, so its x value could belong to either axis. */
function checkAnnotations(root: Input, first: ResolutionLeaf, errors: ValidationError[]) {
  const overrides = isSpecObject(first.node.overrides) ? first.node.overrides : {};
  const lists: [unknown, string][] = [
    root.annotations == null
      ? [first.node.annotations, `${first.path}/annotations`]
      : [root.annotations, '/annotations'],
    ...Object.entries(overrides).map(([name, patch]): [unknown, string] => [
      isSpecObject(patch) ? patch.annotations : undefined,
      first.path + jsonPointer('overrides', name, 'annotations'),
    ]),
  ];
  for (const [annotations, path] of lists) {
    if (!Array.isArray(annotations)) continue;
    for (const [index, annotation] of annotations.entries()) {
      if (!isSpecObject(annotation)) continue;
      const field = X_FIELDS.find((name) => annotation[name] !== undefined);
      if (!field) continue;
      errors.push({
        code: 'INVALID_VALUE',
        path: `${path}/${index}/${field}`,
        message: `This annotation's ${field} could belong to either x axis. With independent x, annotations can only use y values.`,
        suggestion: withoutX(annotation),
      });
    }
  }
}

/** Check the two leaves of a figure with `resolve.scale.x: "independent"`. */
export function validateIndependentX(
  root: Input,
  leaves: ResolutionLeaf[],
  errors: ValidationError[],
): void {
  for (const { scope, path } of leaves) {
    if (isSpecObject(scope.encoding?.x)) continue;
    errors.push({
      code: 'INVALID_VALUE',
      path: `${path}/encoding`,
      message: `Independent x gives each layer its own x axis, but ${path} has no x channel.`,
      suggestion: 'Add encoding.x to this layer, or remove resolve.scale.x.',
    });
  }
  checkSides(leaves, errors);
  checkAnnotations(root, leaves[0], errors);
}
