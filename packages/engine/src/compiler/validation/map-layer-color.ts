/** Shared `color` rule for geo map overlay layers (`points`, `lines`). */
import { jsonPointer } from '@opendata-ai/openchart-core';
import type { ValidationError } from '../types';
import { fieldNameCode } from './map-channel';

function object(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

/**
 * Validate `points.color` or `lines.color`: exactly one of a field channel or a
 * fixed `value` color. Empty values are caught here because the CSS denylist
 * skips them.
 */
export function validateMapLayerColor(
  layer: 'points' | 'lines',
  color: unknown,
  errors: ValidationError[],
): void {
  if (color === undefined) return;
  const channel = object(color);
  if (!channel) {
    errors.push({
      message: `Spec error: ${layer}.color must be an object: { field } or { value }`,
      path: jsonPointer(layer, 'color'),
      code: 'INVALID_VALUE',
      suggestion:
        'Use color: { value: "#c00" } for one fixed color, or color: { field: "myField" }',
    });
    return;
  }
  const hasField = typeof channel.field === 'string' && channel.field.trim() !== '';
  const hasValue = typeof channel.value === 'string' && channel.value.trim() !== '';
  const hasBoth = 'field' in channel && 'value' in channel;
  if (hasBoth || hasField === hasValue) {
    errors.push({
      message: `Spec error: ${layer}.color must have a "field" string or a "value" color`,
      path: jsonPointer(layer, 'color', hasBoth || 'value' in channel ? 'value' : 'field'),
      code: hasBoth
        ? 'INVALID_VALUE'
        : fieldNameCode(channel, 'value' in channel ? 'value' : 'field'),
      suggestion: hasBoth
        ? 'Keep one: color: { field: "myField" } for a scale, or color: { value: "#c00" } for one fixed color'
        : 'Add a field name, e.g. color: { field: "myField" }, or a fixed color, e.g. color: { value: "#c00" }',
    });
  }
}
