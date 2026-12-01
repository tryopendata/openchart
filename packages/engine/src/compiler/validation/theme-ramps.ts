import { jsonPointer } from '@opendata-ai/openchart-core';
import type { ValidationError } from '../types';

function isObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function isStop(stop: unknown): boolean {
  return (
    typeof stop === 'string' ||
    (isObject(stop) && typeof stop.light === 'string' && typeof stop.dark === 'string')
  );
}

/**
 * Report `theme.colors.sequential` / `diverging` ramps that are not arrays and
 * stops that are neither a color string nor a `{ light, dark }` string pair.
 * `themePath` is the JSON Pointer of the theme object (e.g. `/theme`).
 */
export function validateThemeRamps(
  theme: Record<string, unknown>,
  themePath: string,
  errors: ValidationError[],
): void {
  if (!isObject(theme.colors)) return;
  if (
    theme.colors.defaultSequential !== undefined &&
    typeof theme.colors.defaultSequential !== 'string'
  ) {
    errors.push({
      code: 'INVALID_TYPE',
      path: `${themePath}${jsonPointer('colors', 'defaultSequential')}`,
      message: 'theme.colors.defaultSequential must be a string naming a sequential ramp.',
      suggestion:
        'Use a ramp key such as "blue", or omit defaultSequential to use the first merged sequential ramp.',
    });
  }
  for (const kind of ['sequential', 'diverging'] as const) {
    const ramps = theme.colors[kind];
    if (ramps === undefined) continue;
    const kindPath = `${themePath}${jsonPointer('colors', kind)}`;
    if (!isObject(ramps)) {
      errors.push({
        code: 'INVALID_TYPE',
        path: kindPath,
        message: `theme.colors.${kind} must be an object mapping ramp names to arrays of stops.`,
        suggestion: 'Use { name: ["#fff", { light: "#eef", dark: "#113" }] }, or omit it.',
      });
      continue;
    }
    for (const [name, stops] of Object.entries(ramps)) {
      const rampPath = `${kindPath}${jsonPointer(name)}`;
      if (!Array.isArray(stops)) {
        errors.push({
          code: 'INVALID_TYPE',
          path: rampPath,
          message: `theme.colors.${kind}.${name} must be an array of stops.`,
          suggestion: 'Use an array of color strings or { light, dark } pairs.',
        });
        continue;
      }
      for (const [index, stop] of stops.entries()) {
        if (isStop(stop)) continue;
        errors.push({
          code: 'INVALID_VALUE',
          path: `${rampPath}${jsonPointer(index)}`,
          message: `theme.colors.${kind}.${name}[${index}] must be a color string or a { light, dark } pair of strings.`,
          suggestion: 'Use a color string such as "#336699" or { light: "#eef", dark: "#113" }.',
        });
      }
    }
  }
}
