/**
 * Which channels each map overlay takes, and the error for one written away from its layer that
 * contradicts what the layer already sets.
 */
import {
  type GeoMapLinesLayer,
  type GeoMapPointsLayer,
  jsonPointer,
} from '@opendata-ai/openchart-core';
import type { ValidationError } from '../types';

/** An authored object whose values are not checked yet. */
export type Channels = Record<string, unknown>;
/** A map layer with its own rows and channels. */
export type Layer = 'points' | 'lines';

const POINT_CHANNELS: readonly string[] = [
  'longitude',
  'latitude',
  'feature',
  'size',
  'color',
  'shape',
  'key',
  'text',
  'textPriority',
  'tooltip',
  'time',
  'opacity',
] satisfies (keyof GeoMapPointsLayer)[];

const LINE_CHANNELS: readonly string[] = [
  'longitude',
  'latitude',
  'feature',
  'longitude2',
  'latitude2',
  'feature2',
  'size',
  'color',
  'key',
  'text',
  'textPriority',
  'tooltip',
  'curve',
  'arrow',
  'bundle',
  'opacity',
] satisfies (keyof GeoMapLinesLayer)[];

/** Coordinate channels, which only overlays take. */
export const COORDINATES: readonly string[] = ['longitude', 'latitude', 'longitude2', 'latitude2'];

/** The value as a plain object, or undefined for anything else. */
export function object(value: unknown): Channels | undefined {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Channels)
    : undefined;
}

/** Every channel and setting the layer takes besides `data`. */
export function layerChannels(layer: Layer): readonly string[] {
  return layer === 'points' ? POINT_CHANNELS : LINE_CHANNELS;
}

function sameValue(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every(
      (key) => Object.hasOwn(b, key) && sameValue((a as Channels)[key], (b as Channels)[key]),
    )
  );
}

/** Object members that paste into JSON or JavaScript. */
export function members(channels: Channels): string {
  return Object.entries(channels)
    .map(([name, value]) => `${JSON.stringify(name)}: ${JSON.stringify(value)}`)
    .join(', ');
}

/** An INVALID_VALUE error with the validator's message prefix. */
export function invalid(path: string, message: string, suggestion: string): ValidationError {
  return { code: 'INVALID_VALUE', path, message: `Spec error: ${message}`, suggestion };
}

/** The channels that place the same end of a mark another way: region instead of coordinates. */
function rivalAnchors(name: string): string[] {
  const end = name.endsWith('2') ? '2' : '';
  if (name === `feature${end}`) return [`longitude${end}`, `latitude${end}`];
  return COORDINATES.includes(name) ? [`feature${end}`] : [];
}

/** The error for a misplaced channel the layer already sets differently, naming both choices. */
export function conflictError(
  layer: Layer,
  flat: Channels,
  from: readonly string[],
  name: string,
  source: Channels,
): ValidationError | undefined {
  const authored = `${from.join('.')}.${name}`;
  const path = jsonPointer(...from, name);
  if (flat[name] !== undefined)
    return sameValue(flat[name], source[name])
      ? undefined
      : invalid(
          path,
          `${authored} is ${JSON.stringify(source[name])}, but ${layer}.${name} is ${JSON.stringify(flat[name])}`,
          `Keep one. For the ${layer}.${name} value, delete ${authored}. For the other, delete ${authored} and set on ${layer}: ${members({ [name]: source[name] })}`,
        );
  const rivals = rivalAnchors(name).filter((rival) => flat[rival] !== undefined);
  if (!rivals.length) return undefined;
  const kept = rivals.map((rival) => `${layer}.${rival}`).join(' and ');
  // Both halves of a coordinate pair, so either error's suggestion replaces the region.
  const placement = Object.fromEntries(
    Object.entries(source).filter(([key]) => rivalAnchors(key).includes(rivals[0])),
  );
  return invalid(
    path,
    `${authored} cannot be combined with ${kept}`,
    `Keep one way to place this end. For ${kept}, delete ${authored}. For the other, delete ${kept} and set on ${layer}: ${members(placement)}`,
  );
}
