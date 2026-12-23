/** Layer spec validation, with errors re-rooted from merged leaves to the authored parent. */
import { jsonPointer, MARK_TYPES } from '@opendata-ai/openchart-core';
import { inheritLayer, type LayerScope } from '../layer-scope';
import type { ValidationError } from '../types';
import { explainSharedArrangement } from './bar-arrangement';
import type { ColumnSources } from './chart';
import { isSpecObject } from './collect';
import { validateSpecDimensions } from './dimensions';
import { validateFrame } from './frame';
import { type PanelModes, panelModes, validateLayerFacets } from './layer-facet';
import { validateIndependentX, validatePanelX } from './layer-independent-x';
import { type ResolutionLeaf, validateSharedPositions } from './layer-resolution';
import { validateLayerLeaf } from './layer-scope';
import { validateSharedSizeUnits } from './layer-size';
import { validateLayerLegends } from './legend';

/** Validate the authored layer hierarchy and inherited inputs before flattening. */
export function validateLayerSpec(spec: Record<string, unknown>, errors: ValidationError[]): void {
  const leaves: ResolutionLeaf[] = [];
  const panels = panelModes(spec);
  validateLayer(spec, errors, '', leaves, panels ? undefined : independentAxis(spec), new Map());
  explainSharedArrangement(leaves, errors);
  validateLayerResolution(spec, leaves, errors, panels);
  validateLayerFacets(spec, leaves, errors);
  validateLayerLegends(spec, leaves, errors);
}

function validateLayer(
  spec: Record<string, unknown>,
  errors: ValidationError[],
  prefix: string,
  leaves: ResolutionLeaf[],
  independent: IndependentAxis,
  sources: ColumnSources,
  parent?: LayerScope,
): void {
  if (prefix) validateResolutionPolicy(spec, prefix, errors, independent);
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
    if (Array.isArray(childObj.layer))
      validateLayer(childObj, errors, path, leaves, independent, sources, scope);
    else {
      const leaf = inheritLayer(scope, childObj, path);
      const columns = validateLayerLeaf(leaf, childObj, path, errors, sources);
      leaves.push({ node: childObj, scope: leaf, path, columns });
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

type IndependentAxis = 'x' | 'y' | undefined;

function scalePolicy(node: Record<string, unknown>) {
  const { x, y } =
    isSpecObject(node.resolve) && isSpecObject(node.resolve.scale) ? node.resolve.scale : {};
  return { x: x === 'independent', y: y === 'independent' };
}

/** The axis a two-leaf figure draws twice. When both are requested, x carries the error. */
function independentAxis(node: Record<string, unknown>): IndependentAxis {
  const { x, y } = scalePolicy(node);
  return y ? 'y' : x ? 'x' : undefined;
}

/** Check each policy where written. A unit facet keeps its own panel resolution. */
function validateResolutionPolicy(
  node: Record<string, unknown>,
  path: string,
  errors: ValidationError[],
  independent?: IndependentAxis,
  panels?: PanelModes,
) {
  if (!isSpecObject(node.resolve)) return;
  for (const group of ['scale', 'axis', 'legend']) {
    const requests = node.resolve[group];
    if (!isSpecObject(requests)) continue;
    for (const [channel, mode] of Object.entries(requests)) {
      if (mode !== 'shared' && mode !== 'independent') continue;
      const position = group !== 'legend' && (channel === 'x' || channel === 'y');
      // Panels choose their own position scales, and their axes follow.
      if (panels && position && group === 'scale' && !path) continue;
      const expected =
        panels && position && !path
          ? panels[channel]
          : position && channel === independent
            ? 'independent'
            : 'shared';
      if (path ? mode === 'shared' && expected === 'shared' : mode === expected) continue;
      errors.push({
        code: 'INVALID_VALUE',
        path: path + jsonPointer('resolve', group, channel),
        message: path
          ? 'Nested layers cannot change the figure resolution.'
          : `Layered figures require a ${expected} ${channel} ${group}.`,
        suggestion: path
          ? 'Set shared scales, independent x or independent y on the root layer only.'
          : `Use "${expected}" or omit this request.`,
      });
    }
  }
}

/** Check the complete tree before comparing effective channels. */
function validateLayerResolution(
  root: Record<string, unknown>,
  leaves: ResolutionLeaf[],
  errors: ValidationError[],
  panels: PanelModes,
) {
  const requested = scalePolicy(root);
  if (!panels && requested.x && requested.y) {
    errors.push({
      code: 'INVALID_VALUE',
      path: '/resolve/scale/x',
      message: 'Layered figures cannot have independent x and independent y scales together.',
      suggestion:
        'Use "scale": { "x": "independent" } or "scale": { "y": "independent" }, or draw each layer as its own chart.',
    });
    return;
  }
  const independent = panels ? undefined : independentAxis(root);
  validateResolutionPolicy(root, '', errors, independent, panels);
  if (independent && leaves.length !== 2)
    errors.push({
      code: 'INVALID_VALUE',
      path: `/resolve/scale/${independent}`,
      message: `Independent ${independent} requires exactly two flattened leaves. Found ${leaves.length}.`,
      suggestion: `Use shared ${independent} or put exactly two marks in this figure.`,
    });
  for (const { node, path, scope } of leaves) {
    if (leaves.length === 1 && ['facet', 'row', 'column'].some((ch) => scope.channels.has(ch)))
      continue;
    validateResolutionPolicy(node, path, errors, independent);
  }
  if (leaves.length < 2 || errors.length) return;
  if (independent === 'x') validateIndependentX(root, leaves, errors);
  if (panels && requested.x) validatePanelX(leaves, errors);
  validateSharedPositions(leaves, independent, errors);
  validateSharedSizeUnits(leaves, errors);
}
