/**
 * Sanitizes authored continuous color ramps (`colors.sequential` and
 * `colors.diverging`) so malformed input degrades instead of throwing.
 */

import type { TokenValue } from '../types/theme';

/** True for a stop the theme can use: a color string or a `{ light, dark }` string pair. */
export function isRampStop(stop: unknown): stop is TokenValue {
  if (typeof stop === 'string') return true;
  if (!stop || typeof stop !== 'object') return false;
  const pair = stop as { light?: unknown; dark?: unknown };
  return typeof pair.light === 'string' && typeof pair.dark === 'string';
}

/**
 * Keep only well-formed ramps and stops. A ramp that is not an array, or has
 * no usable stop left, is dropped so the default ramp of that name (if any)
 * stays in force. Dropped input is reported through `console.warn` when
 * `warn` is set; callers that sanitize the same input twice warn once.
 */
export function sanitizeRamps(
  kind: 'sequential' | 'diverging',
  ramps: Record<string, unknown>,
  warn: boolean,
): Record<string, TokenValue[]> {
  const clean: Record<string, TokenValue[]> = {};
  for (const [name, stops] of Object.entries(ramps)) {
    const usable = Array.isArray(stops) ? stops.filter(isRampStop) : [];
    if (warn && (!Array.isArray(stops) || usable.length !== stops.length)) {
      console.warn(
        `[openchart] colors.${kind}.${name}: ramps must be arrays of color strings or { light, dark } pairs; ignoring invalid ${Array.isArray(stops) ? 'stops' : 'ramp'}.`,
      );
    }
    if (usable.length > 0) clean[name] = usable;
  }
  return clean;
}
