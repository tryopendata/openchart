/** Check authored placements against the chart's color and size guide geometry. */

import { inferFieldType, jsonPointer } from '@opendata-ai/openchart-core';
import { hasSizeKey } from '../../compile/channel-legend';
import type { Columns } from '../../transforms/columns';
import { describeValue } from '../authored/issues';
import type { ValidationError } from '../types';
import { isSpecObject } from './collect';
import { checkFigureOrient, checkFigureOverLeaves } from './figure-legend-orient';
import type { ResolutionLeaf } from './layer-resolution';
import { resolveChannelTypes } from './position-types';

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
  checkFigureOrient(spec, errors);
  if (!isSpecObject(spec.encoding)) return;
  for (const [name, channel] of Object.entries(spec.encoding)) {
    if (!isSpecObject(channel) || !isSpecObject(channel.legend)) continue;
    const key = channel.legend;
    const path = jsonPointer('encoding', name, 'legend');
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

function colorType(color: Input, columns: Columns | undefined, mark: unknown): unknown {
  if (color.type !== undefined || !columns) return color.type;
  const name = isSpecObject(mark) ? mark.type : mark;
  return (resolveChannelTypes({ color }, columns, name as never).color as Input).type;
}

/** Check the single color position shared by visible layer keys at each channel's author. */
export function validateLayerLegends(
  root: Input,
  leaves: ResolutionLeaf[],
  errors: ValidationError[],
): void {
  checkFigureOverLeaves(root, leaves, errors);
  const figure = isSpecObject(root.legend) ? root.legend : undefined;
  if (figure?.show === false) return;
  const shared: Input = { position: figure?.position, offset: figure?.offset };
  let gradient = false;
  for (const { node, scope, path, columns } of leaves) {
    const color = scope.encoding?.color;
    if (!isSpecObject(color) || color.legend === null) continue;
    const key = isSpecObject(color.legend) ? color.legend : undefined;
    const leaf = isSpecObject(node.legend) ? node.legend : undefined;
    if (key?.show === false || leaf?.show === false) continue;
    if (key) {
      const owner = scope.channels.get('color') ?? path;
      checkSharedPlacement(key, shared, `${owner}/encoding/color/legend`, errors);
      if (gradient && key.orient !== undefined && shared.position === undefined)
        invalid(
          errors,
          `${owner}/encoding/color/legend/orient`,
          'An earlier layer places the shared quantitative color legend.',
          'Set legend.position on the figure.',
        );
    }
    gradient ||= colorType(color, columns, node.mark) === 'quantitative';
    shared.position ??= leaf?.position ?? key?.position;
    shared.offset ??= leaf?.offset ?? key?.offset;
  }
}
