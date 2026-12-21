/** Layer spec validation, with errors re-rooted from merged leaves to the authored parent. */
import { jsonPointer, MARK_TYPES } from '@opendata-ai/openchart-core';
import { inheritLayer, type LayerScope } from '../layer-scope';
import type { ValidationError } from '../types';
import { validateSpecDimensions } from './dimensions';
import { validateFrame } from './frame';
import { validateLayerLeaf } from './layer-scope';
import { validateLayerLegends } from './legend';

/** Validate the authored layer hierarchy and inherited inputs before flattening. */
export function validateLayerSpec(spec: Record<string, unknown>, errors: ValidationError[]): void {
  const leaves: LayerScope[] = [];
  validateLayer(spec, errors, '', leaves);
  validateLayerLegends(spec, errors);
  if (leaves.length < 2) return;
  for (const leaf of leaves) {
    for (const channel of ['facet', 'row', 'column']) {
      const owner = leaf.channels.get(channel);
      if (owner !== undefined)
        errors.push({
          path: owner + jsonPointer('encoding', channel),
          code: 'INVALID_VALUE',
          message: 'Faceted panels cannot render more than one layer.',
          suggestion: 'Use one faceted mark or split the layers into separate figures.',
        });
    }
  }
}

function validateLayer(
  spec: Record<string, unknown>,
  errors: ValidationError[],
  prefix: string,
  leaves: LayerScope[],
  parent?: LayerScope,
): void {
  const scope = inheritLayer(parent, spec, prefix);
  validateSpecDimensions(spec, errors, prefix);
  validateFrame(spec, errors, prefix);
  const layer = spec.layer as unknown[];

  if (layer.length === 0) {
    errors.push({
      message: 'Spec error: "layer" must be a non-empty array',
      path: `${prefix}/layer`,
      code: 'EMPTY_DATA',
      suggestion: 'Add at least one layer with a mark and encoding',
    });
    return;
  }

  for (let i = 0; i < layer.length; i++) {
    const child = layer[i];
    const path = prefix + jsonPointer('layer', i);
    const error = layerChildError(child, i, prefix);
    if (error) {
      errors.push(error);
      continue;
    }
    const childObj = child as Record<string, unknown>;
    if (Array.isArray(childObj.layer)) validateLayer(childObj, errors, path, leaves, scope);
    else {
      const leaf = inheritLayer(scope, childObj, path);
      leaves.push(leaf);
      validateLayerLeaf(leaf, childObj, path, errors);
    }
  }
}

function markTypeOf(mark: unknown): string | undefined {
  if (typeof mark === 'string') return mark;
  if (mark && typeof mark === 'object' && !Array.isArray(mark)) {
    return (mark as Record<string, unknown>).type as string | undefined;
  }
  return undefined;
}

/**
 * The error for a layer entry that is neither a chart with a known mark nor a nested layer, or
 * undefined when it is one of those. `prefix` is the pointer of the layer that holds it.
 */
export function layerChildError(
  child: unknown,
  index: number,
  prefix: string,
): ValidationError | undefined {
  const path = prefix + jsonPointer('layer', index);
  if (!child || typeof child !== 'object' || Array.isArray(child)) {
    return {
      message: `Spec error: layer[${index}] must be an object`,
      path,
      code: 'INVALID_TYPE',
      suggestion: 'Each layer must be a chart spec (with mark) or a nested layer spec (with layer)',
    };
  }
  const childObj = child as Record<string, unknown>;
  if (childObj.type === 'race') {
    return {
      code: 'INVALID_VALUE',
      path: `${path}/type`,
      message: 'Race specs cannot be layered.',
      suggestion: 'Render the race in its own container.',
    };
  }
  if (Array.isArray(childObj.layer)) return undefined;
  if (!('mark' in childObj)) {
    return {
      message: `Spec error: layer[${index}] must have a "mark" field or a "layer" array`,
      path,
      code: 'MISSING_FIELD',
      suggestion:
        'Each layer must be a chart spec (with mark + encoding) or a nested layer spec (with layer array)',
    };
  }
  const markValue = markTypeOf(childObj.mark);
  if (markValue && MARK_TYPES.has(markValue)) return undefined;
  return {
    message: `Spec error: layer[${index}].mark "${markValue ?? String(childObj.mark)}" is not a valid mark type`,
    path: `${path}/mark`,
    code: 'INVALID_VALUE',
    suggestion: `Change mark to one of: ${[...MARK_TYPES].join(', ')}`,
  };
}
