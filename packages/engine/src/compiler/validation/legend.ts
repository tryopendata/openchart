/** Check authored placements against the chart's color and size guide geometry. */

import { inferFieldType, jsonPointer } from '@opendata-ai/openchart-core';
import { hasSizeKey } from '../../compile/channel-legend';
import { describeValue } from '../authored/issues';
import { inheritLayer, type LayerScope } from '../layer-scope';
import type { ValidationError } from '../types';
import { isSpecObject } from './collect';

type Input = Record<string, unknown>;

function invalid(errors: ValidationError[], path: string, message: string, suggestion: string) {
  errors.push({ code: 'INVALID_VALUE', path, message, suggestion });
}

function colorPositions(spec: Input, color: Input): string[] {
  const type =
    color.type ??
    (typeof color.field === 'string' && Array.isArray(spec.data)
      ? inferFieldType(spec.data, color.field)
      : undefined);
  return type === 'quantitative' ? ['top', 'bottom'] : ['top', 'bottom', 'right', 'bottom-right'];
}

function checkSizePlacement(spec: Input, key: Input, path: string, errors: ValidationError[]) {
  const mark = isSpecObject(spec.mark) ? spec.mark.type : spec.mark;
  if (key.position !== undefined && !hasSizeKey(mark)) {
    invalid(
      errors,
      `${path}/position`,
      'This mark does not draw a size key.',
      'Remove the placement or use a point or beeswarm mark.',
    );
  } else if (typeof key.position === 'string' && key.position !== 'right') {
    invalid(
      errors,
      `${path}/position`,
      `The size key cannot be placed at ${describeValue(key.position)}.`,
      'Use encoding.size.legend.position: "right" or omit the position.',
    );
  }
  if (key.offset !== undefined) {
    invalid(
      errors,
      `${path}/offset`,
      'The size key has a fixed gutter and cannot be offset.',
      'Remove encoding.size.legend.offset.',
    );
  }
}

function checkSharedPlacement(key: Input, figure: Input, path: string, errors: ValidationError[]) {
  const { position, offset } = key;
  if (
    typeof position === 'string' &&
    typeof figure.position === 'string' &&
    position !== figure.position
  ) {
    invalid(
      errors,
      `${path}/position`,
      `The shared color legend cannot be both ${describeValue(figure.position)} and ${describeValue(position)}.`,
      'Set legend.position once on the figure or use matching color positions.',
    );
  }
  if (
    isSpecObject(offset) &&
    isSpecObject(figure.offset) &&
    ((offset.dx ?? 0) !== (figure.offset.dx ?? 0) || (offset.dy ?? 0) !== (figure.offset.dy ?? 0))
  ) {
    invalid(
      errors,
      `${path}/offset`,
      'The shared color legend cannot use different offsets.',
      'Set legend.offset once on the figure or use matching color offsets.',
    );
  }
}

function checkColorPlacement(
  spec: Input,
  channel: Input,
  key: Input,
  path: string,
  errors: ValidationError[],
) {
  if (typeof key.position === 'string') {
    const positions = colorPositions(spec, channel);
    if (!positions.includes(key.position)) {
      invalid(
        errors,
        `${path}/position`,
        `This color key cannot be placed at ${describeValue(key.position)}.`,
        `Use encoding.color.legend.position with one of ${positions.join(', ')}.`,
      );
      return;
    }
  }
  if (isSpecObject(spec.legend)) checkSharedPlacement(key, spec.legend, path, errors);
}

/** Check channel settings on one effective leaf before expanding its shorthand. */
export function validateChannelLegends(spec: Input, errors: ValidationError[]): void {
  if (!isSpecObject(spec.encoding)) return;
  for (const [name, channel] of Object.entries(spec.encoding)) {
    if (!isSpecObject(channel) || !isSpecObject(channel.legend)) continue;
    const key = channel.legend;
    const path = jsonPointer('encoding', name, 'legend');
    if ('orient' in key) {
      invalid(
        errors,
        `${path}/orient`,
        'Unknown legend option "orient".',
        `Use encoding.${name}.legend.position instead.`,
      );
    }
    if (name === 'size') checkSizePlacement(spec, key, path, errors);
    else if (name === 'color') checkColorPlacement(spec, channel, key, path, errors);
    else if (typeof key.position === 'string' || key.offset !== undefined) {
      const property = key.position === undefined ? 'offset' : 'position';
      invalid(
        errors,
        `${path}/${property}`,
        `The ${name} channel has no positionable legend.`,
        'Set legend.position on the figure or a color or size channel.',
      );
    }
  }
}

/** Check the single color position shared by visible layer keys at each channel's author. */
export function validateLayerLegends(root: Input, errors: ValidationError[]): void {
  const figure = isSpecObject(root.legend) ? root.legend : undefined;
  if (figure?.show === false) return;
  const shared: Input = { position: figure?.position, offset: figure?.offset };
  function visit(node: Input, path: string, parent?: LayerScope) {
    const scope = inheritLayer(parent, node, path);
    if (Array.isArray(node.layer)) {
      node.layer.forEach((child, index) => {
        if (isSpecObject(child)) visit(child, path + jsonPointer('layer', index), scope);
      });
      return;
    }
    const color = scope.encoding?.color;
    if (!isSpecObject(color) || color.legend === null) return;
    const key = isSpecObject(color.legend) ? color.legend : undefined;
    const leaf = isSpecObject(node.legend) ? node.legend : undefined;
    if (key?.show === false || leaf?.show === false) return;
    if (key) {
      const owner = scope.channels.get('color') ?? path;
      checkSharedPlacement(key, shared, `${owner}/encoding/color/legend`, errors);
    }
    shared.position ??= leaf?.position ?? key?.position;
    shared.offset ??= leaf?.offset ?? key?.offset;
  }
  visit(root, '');
}
