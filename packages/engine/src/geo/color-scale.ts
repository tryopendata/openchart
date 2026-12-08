/**
 * Resolves a quantitative map color channel into the one scale its fills, key,
 * tooltips and playback frames all read: classed, or a continuous ramp.
 */

import type {
  EncodingChannel,
  GradientColorStop,
  ResolvedTheme,
} from '@opendata-ai/openchart-core';
import { tickStep } from 'd3-array';
import { interpolateRgb } from 'd3-interpolate';
import { type ClassScale, classScaleForChannel, resolveRampColors } from '../legend/continuous';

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

/** Returns an authored domain when it consists of two finite numbers. */
export function mapColorDomain(domain: unknown): [number, number] | undefined {
  if (!Array.isArray(domain) || domain.length !== 2) return undefined;
  const [lo, hi] = domain;
  return typeof lo === 'number' &&
    Number.isFinite(lo) &&
    typeof hi === 'number' &&
    Number.isFinite(hi)
    ? [lo, hi]
    : undefined;
}

/** Builds the mapping between data values and unit positions for a ramp or its descriptor. */
export function mapRampMapping({
  type,
  exponent = 1,
  domain: [lo, hi],
}: Pick<ColorRamp, 'type' | 'exponent' | 'domain'>) {
  const power = type === 'sqrt' ? 0.5 : type === 'pow' ? exponent : 1;
  // A common divisor cancels in the fraction and avoids overflowing large domains.
  const divisor =
    (power > 0 && power !== 1) || hi - lo === Infinity
      ? Math.max(Math.abs(lo), Math.abs(hi)) || 1
      : 1;
  const transform =
    type === 'log' ? Math.log : (value: number) => signedPower(value / divisor, power);
  const start = transform(lo);
  const end = transform(hi);
  return {
    position(value: number): number {
      if (!Number.isFinite(value)) return 0;
      if (lo === hi) return 0.5;
      if (value <= lo) return 0;
      if (value >= hi) return 1;
      const position = (transform(value) - start) / (end - start);
      return Number.isNaN(position) ? 0.5 : Math.max(0, Math.min(1, position));
    },
    valueAt(position: number): number {
      const transformed = start * (1 - position) + end * position;
      const value =
        type === 'log' ? Math.exp(transformed) : signedPower(transformed, 1 / power) * divisor;
      return Number.isFinite(value) ? value : lo * (1 - position) + hi * position;
    },
  };
}

function signedPower(value: number, power: number): number {
  return value < 0 ? -((-value) ** power) : value ** power;
}

/** Samples the ramp stops in RGB at a unit position. */
export function mapRampColorAtPosition(stops: ColorRamp['stops'], position: number): string {
  const segment = position * (stops.length - 1);
  const index = Math.floor(segment);
  const color = stops[index].color;
  return segment === index ? color : interpolateRgb(color, stops[index + 1].color)(segment - index);
}

/** Returns the paint function shared by mark compilation and playback. */
export function mapColorPaint(scale: MapColorScale): ColorRamp['color'] {
  return scale.kind === 'continuous' ? scale.ramp.color : scale.classes.color;
}

const RAMP_TICK_TARGET = 4;

function rampTicks([lo, hi]: ColorRamp['domain'], type: ContinuousScaleType): number[] {
  if (lo === hi) return [lo];
  const interior: number[] = [];
  if (type === 'log' && lo > 0) {
    const first = Math.ceil(Math.log10(lo));
    const last = Math.floor(Math.log10(hi));
    const step = Math.max(1, Math.ceil((last - first) / RAMP_TICK_TARGET));
    for (let exponent = first; exponent <= last; exponent += step) {
      const value = 10 ** exponent;
      if (lo < value && value < hi) interior.push(value);
    }
  }
  if (!interior.length) {
    const step = tickStep(lo, hi, RAMP_TICK_TARGET);
    const first = Math.floor(lo / step) + 1;
    for (let index = 0, previous = lo; index <= RAMP_TICK_TARGET; index++) {
      const value = (first + index) * step;
      if (previous < value && value < hi) {
        interior.push(value);
        previous = value;
      }
    }
  }
  return [lo, ...interior, hi];
}

function rampStops(channel: EncodingChannel, theme: ResolvedTheme): GradientColorStop[] {
  // The shared resolver reverses named schemes itself. Apply reversal uniformly here.
  const colors = resolveRampColors(
    { ...channel, scale: { ...channel.scale, reverse: false } },
    theme,
  );
  if (colors.length < 2) {
    const color = colors[0] ?? theme.colors.text;
    return [
      { offset: 0, color },
      { offset: 1, color },
    ];
  }
  const last = colors.length - 1;
  const reverse = channel.scale?.reverse === true;
  return colors.map((color, index) => ({
    offset: index / last,
    color: reverse ? colors[last - index] : color,
  }));
}

function buildRamp(
  type: ContinuousScaleType,
  extent: [number, number],
  channel: EncodingChannel,
  theme: ResolvedTheme,
): ColorRamp {
  const { domainMin, domainMax, exponent } = channel.scale ?? {};
  const lo = domainMin ?? Math.min(extent[0], domainMax ?? extent[0]);
  const hi = domainMax ?? Math.max(extent[1], domainMin ?? extent[1]);
  const descriptor: Pick<ColorRamp, 'type' | 'domain' | 'exponent'> = {
    type,
    ...(type === 'pow' ? { exponent: exponent ?? 1 } : {}),
    domain: mapColorDomain(channel.scale?.domain) ?? [lo, hi],
  };
  const { position } = mapRampMapping(descriptor);
  const stops = rampStops(channel, theme);
  return {
    ...descriptor,
    position,
    color: (value) => mapRampColorAtPosition(stops, position(value)),
    stops,
    ticks: rampTicks(descriptor.domain, type),
  };
}

/**
 * Resolve the color scale for a quantitative map channel from the values it covers.
 * A channel with no scale type takes `defaultClassing`.
 *
 * @returns The scale, or undefined when `values` holds no finite number.
 */
export function resolveMapColorScale(
  values: number[],
  channel: EncodingChannel,
  theme: ResolvedTheme,
  defaultClassing: 'quantize' | 'quantile',
): MapColorScale | undefined {
  const finite = values.filter(Number.isFinite);
  if (!finite.length) return undefined;
  const type = channel.scale?.type;
  if (isContinuousScaleType(type)) {
    let lo = Infinity;
    let hi = -Infinity;
    for (const value of finite) {
      lo = Math.min(lo, value);
      hi = Math.max(hi, value);
    }
    return { kind: 'continuous', ramp: buildRamp(type, [lo, hi], channel, theme) };
  }
  return {
    kind: 'classed',
    classes: classScaleForChannel(
      finite,
      { ...channel, scale: { ...channel.scale, type: type ?? defaultClassing } },
      theme,
    ),
  };
}
