/**
 * Check a figure legend's `orient` against the color keys the figure draws, including layers that
 * share one legend and channels a breakpoint changes. Reads the copy `readLegendOrients` makes.
 */
import { jsonPointer } from '@opendata-ai/openchart-core';
import { mergeEncoding } from '../../compile/merge-encoding';
import { describeValue } from '../authored/issues';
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

// The figure's legend replaces a layer's, so check it against every layer at every breakpoint.
function checkFigureOverLeaves(root: Input, leaves: ResolutionLeaf[], errors: ValidationError[]) {
  if (!isSpecObject(root.legend)) return;
  for (const { node, scope, path, columns } of leaves) {
    const mark = isSpecObject(node.mark) ? node.mark.type : node.mark;
    const base = scope.encoding;
    if (!base || !columns) continue;
    const overrides = isSpecObject(node.overrides) ? Object.entries(node.overrides) : [];
    for (const [name, patch] of [['', {}], ...overrides] as [string, unknown][]) {
      if (!isSpecObject(patch)) continue;
      const change = isSpecObject(patch.legend) ? patch.legend : {};
      const encoding = isSpecObject(patch.encoding)
        ? mergeEncoding(base, patch.encoding as Record<string, Input>)
        : base;
      const { color } = resolveChannelTypes(encoding as Input, columns, mark as never);
      if (!rightGradient({ ...root.legend, ...change }, color)) continue;
      const authored = change.orient !== undefined;
      errors.push(
        rightGradientError(
          authored ? `${path}${jsonPointer('overrides', name)}/legend` : '/legend',
        ),
      );
    }
  }
}

/** Report a layer's `orient` that another legend setting in the figure would discard. */
function checkDiscardedOrients(root: Input, leaves: ResolutionLeaf[], errors: ValidationError[]) {
  const figure = isSpecObject(root.legend) ? root.legend : undefined;
  if (figure?.show === false) return;
  const scale = isSpecObject(root.resolve) ? root.resolve.scale : undefined;
  const independent = isSpecObject(scale) && scale.y === 'independent';
  let first: { legend: Input; path: string } | undefined;
  for (const { node, scope, path } of leaves) {
    const { legend } = node;
    if (!isSpecObject(legend) || legend.position === undefined) continue;
    if (figure) {
      if (legend.orient !== undefined && legend.position !== figure.position)
        errors.push(
          invalid(
            `${path}/legend/orient`,
            "The figure's legend settings replace this layer's.",
            `Set legend.position: ${describeValue(legend.position)} on the figure and remove this one.`,
          ),
        );
      continue;
    }
    // Independent y scales draw one key per layer.
    if (independent || legend.show === false || !drawsKey(scope.encoding?.color)) continue;
    first ??= { legend, path };
    if (legend.position === first.legend.position) continue;
    const owner = legend.orient !== undefined ? { legend, path } : first;
    if (owner.legend.orient === undefined) continue;
    errors.push(
      invalid(
        `${owner.path}/legend/orient`,
        `The layers share one color legend, which cannot be both ${describeValue(first.legend.position)} and ${describeValue(legend.position)}.`,
        'Set legend.position once on the figure.',
      ),
    );
  }
}

/** Check each `orient` in a layer document against the one legend the figure draws. */
export function checkLayerOrients(
  root: Input,
  leaves: ResolutionLeaf[],
  errors: ValidationError[],
): void {
  checkFigureOverLeaves(root, leaves, errors);
  checkDiscardedOrients(root, leaves, errors);
}
