/**
 * Check a figure legend's `orient` against the color keys the figure draws, including layers that
 * share one legend and channels a breakpoint changes. Reads the copy `readLegendOrients` makes.
 */
import { mergeEncoding } from '../../compile/merge-encoding';
import type { ValidationError } from '../types';
import { isSpecObject } from './collect';
import type { ResolutionLeaf } from './layer-resolution';
import { invalid } from './legend-orient';
import { resolveChannelTypes } from './position-types';

type Input = Record<string, unknown>;

function drawsKey(color: unknown): color is Input {
  if (!isSpecObject(color) || !('field' in color) || color.legend === null) return false;
  return !(isSpecObject(color.legend) && color.legend.show === false);
}

/**
 * Whether a figure legend's `orient` asks for a gradient key on the right. The same `position`
 * falls back to the top, so the alias must not be accepted there.
 */
function rightGradient(legend: unknown, color: unknown): boolean {
  if (!isSpecObject(legend) || legend.orient !== 'right' || legend.show === false) return false;
  return drawsKey(color) && color.type === 'quantitative' && !('condition' in color);
}

function rightGradientError(path: string): ValidationError {
  return invalid(
    `${path}/orient`,
    'A quantitative color legend is a horizontal bar and cannot sit on the right.',
    'Use legend.position: "top" or "bottom".',
  );
}

/** Check a figure legend's `orient` against the color channel of one resolved chart. */
export function checkFigureOrient(spec: Input, errors: ValidationError[]): void {
  const color = isSpecObject(spec.encoding) ? spec.encoding.color : undefined;
  if (rightGradient(spec.legend, color)) errors.push(rightGradientError('/legend'));
}

/** Check a figure legend's `orient` against the color of every layer at every breakpoint. */
export function checkFigureOverLeaves(
  root: Input,
  leaves: ResolutionLeaf[],
  errors: ValidationError[],
): void {
  if (!isSpecObject(root.legend)) return;
  for (const { node, scope, columns } of leaves) {
    const mark = isSpecObject(node.mark) ? node.mark.type : node.mark;
    const base = scope.encoding;
    if (!base || !columns) continue;
    const overrides = isSpecObject(node.overrides) ? Object.values(node.overrides) : [];
    for (const patch of [{}, ...overrides]) {
      if (!isSpecObject(patch)) continue;
      const change = isSpecObject(patch.legend) ? patch.legend : {};
      const encoding = isSpecObject(patch.encoding)
        ? mergeEncoding(base, patch.encoding as Record<string, Input>)
        : base;
      const { color } = resolveChannelTypes(encoding as Input, columns, mark as never);
      if (rightGradient({ ...root.legend, ...change }, color))
        errors.push(rightGradientError('/legend'));
    }
  }
}
