/**
 * Resolves a quantitative map color channel into the one scale its fills, key,
 * tooltips and playback frames all read: classed, or a continuous ramp.
 */

import type {
  EncodingChannel,
  GradientColorStop,
  ResolvedTheme,
} from '@opendata-ai/openchart-core';
import type { ClassScale } from '../legend/continuous';

/** The scale types that color a map along an unbroken ramp. */
export type ContinuousScaleType = 'linear' | 'log' | 'sqrt' | 'pow';

/** A continuous color ramp over a numeric domain. */
export interface ColorRamp {
  type: ContinuousScaleType;
  /** Exponent of a `pow` ramp. Absent for the other types. */
  exponent?: number;
  /** Low and high ends of the ramp, in data units. */
  domain: [number, number];
  /** The value at the ramp's center, when the scale is centered on one. */
  domainMid?: number;
  /**
   * Fraction along the ramp for a value, from 0 at the low end to 1 at the high end.
   * Values outside the domain take the nearer end, and a value that is not finite takes 0.
   */
  position(value: number): number;
  /** Color at a value's position along the ramp. */
  color(value: number): string;
  /** Gradient stops for the key, by position along the ramp. */
  stops: GradientColorStop[];
  /** Values the key labels: both domain ends, with round values between them. */
  ticks: number[];
}

/** The scale a quantitative map color channel resolves to. */
export type MapColorScale =
  | { kind: 'classed'; classes: ClassScale }
  | { kind: 'continuous'; ramp: ColorRamp };

/** Whether a scale type colors along a continuous ramp rather than in classes. */
export function isContinuousScaleType(type: unknown): type is ContinuousScaleType {
  return type === 'linear' || type === 'log' || type === 'sqrt' || type === 'pow';
}

/**
 * Resolve the color scale for a quantitative map channel from the values it covers.
 * A channel with no scale type takes `defaultClassing`.
 *
 * @returns The scale, or undefined when `values` holds no finite number.
 */
export function resolveMapColorScale(
  _values: number[],
  _channel: EncodingChannel,
  _theme: ResolvedTheme,
  _defaultClassing: 'quantize' | 'quantile',
): MapColorScale | undefined {
  throw new Error('not implemented');
}
