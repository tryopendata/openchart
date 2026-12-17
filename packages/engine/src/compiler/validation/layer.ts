/** Layer spec validation, with errors re-rooted from merged leaves to the authored parent. */
import { jsonPointer, MARK_TYPES } from '@opendata-ai/openchart-core';
import type { ValidationError } from '../types';
import { validateSpecDimensions } from './dimensions';
import { validateFrame } from './frame';
import { inheritLayer, validateLayerLeaf } from './layer-scope';

/** Validate the authored layer hierarchy and inherited inputs before flattening. */
export function validateLayerSpec(spec: Record<string, unknown>, errors: ValidationError[]): void {
  validateLayer(spec, errors, '');
}

function validateLayer(
  spec: Record<string, unknown>,
  errors: ValidationError[],
  prefix: string,
  parent?: ReturnType<typeof inheritLayer>,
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
    if (!child || typeof child !== 'object' || Array.isArray(child)) {
      errors.push({
        message: `Spec error: layer[${i}] must be an object`,
        path: `${prefix}${jsonPointer('layer', i)}`,
        code: 'INVALID_TYPE',
        suggestion:
          'Each layer must be a chart spec (with mark) or a nested layer spec (with layer)',
      });
      continue;
    }

    const childObj = child as Record<string, unknown>;
    if (childObj.type === 'race') {
      errors.push({
        code: 'INVALID_VALUE',
        path: `${prefix}${jsonPointer('layer', i, 'type')}`,
        message: 'Race specs cannot be layered.',
        suggestion: 'Render the race in its own container.',
      });
      continue;
    }
    const isNestedLayer = 'layer' in childObj && Array.isArray(childObj.layer);
    const isChildChart = 'mark' in childObj;

    if (!isNestedLayer && !isChildChart) {
      errors.push({
        message: `Spec error: layer[${i}] must have a "mark" field or a "layer" array`,
        path: `${prefix}${jsonPointer('layer', i)}`,
        code: 'MISSING_FIELD',
        suggestion:
          'Each layer must be a chart spec (with mark + encoding) or a nested layer spec (with layer array)',
      });
      continue;
    }

    if (isNestedLayer) {
      validateLayer(childObj, errors, prefix + jsonPointer('layer', i), scope);
    } else if (isChildChart) {
      // Validate mark type
      const mark = childObj.mark;
      let markValue: string | undefined;
      if (typeof mark === 'string') {
        markValue = mark;
      } else if (mark && typeof mark === 'object' && !Array.isArray(mark)) {
        markValue = (mark as Record<string, unknown>).type as string | undefined;
      }

      if (!markValue || !MARK_TYPES.has(markValue)) {
        errors.push({
          message: `Spec error: layer[${i}].mark "${markValue ?? String(mark)}" is not a valid mark type`,
          path: `${prefix}${jsonPointer('layer', i, 'mark')}`,
          code: 'INVALID_VALUE',
          suggestion: `Change mark to one of: ${[...MARK_TYPES].join(', ')}`,
        });
        continue;
      }

      validateLayerLeaf(scope, childObj, prefix + jsonPointer('layer', i), errors);
    }
  }
}
