/**
 * Resolves a quantitative map color channel into the one scale its fills, key,
 * tooltips and playback frames all read: classed, or a continuous ramp.
 */

import type {
  EncodingChannel,
  GradientColorStop,
  ResolvedTheme,
} from '@opendata-ai/openchart-core';
import { quantileSorted, tickStep } from 'd3-array';
import { interpolateRgb } from 'd3-interpolate';
import {
  buildClassScale,
  type ClassScale,
  classScaleForChannel,
  DEFAULT_BIN_COUNT,
  resolveRampColors,
  tidyBreak,
} from '../legend/continuous';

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
  /** Values the key labels: both domain ends, the authored midpoint and round interior values. */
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
  domainMid,
}: Pick<ColorRamp, 'type' | 'exponent' | 'domain' | 'domainMid'>) {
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
  const center = domainMid === undefined ? start : transform(domainMid);
  const invert = (value: number) =>
    type === 'log' ? Math.exp(value) : signedPower(value, 1 / power) * divisor;
  return {
    position(value: number): number {
      if (!Number.isFinite(value)) return 0;
      if (lo === hi || value === domainMid) return 0.5;
      if (value <= lo) return 0;
      if (value >= hi) return 1;
      const transformed = transform(value);
      if (domainMid === undefined) return rampFraction(transformed, start, end);
      return value < domainMid
        ? rampFraction(transformed, start, center) / 2
        : 0.5 + rampFraction(transformed, center, end) / 2;
    },
    valueAt(position: number): number {
      if (domainMid === undefined) return rampValueAt(position, [lo, hi], [start, end], invert);
      if (position === 0.5) return domainMid;
      return position < 0.5
        ? rampValueAt(position * 2, [lo, domainMid], [start, center], invert)
        : rampValueAt(position * 2 - 1, [domainMid, hi], [center, end], invert);
    },
  };
}

function rampFraction(value: number, start: number, end: number): number {
  const fraction = (value - start) / (end - start);
  return Number.isNaN(fraction) ? 0.5 : Math.max(0, Math.min(1, fraction));
}

function rampValueAt(
  position: number,
  [lo, hi]: ColorRamp['domain'],
  [start, end]: [number, number],
  invert: (value: number) => number,
): number {
  const value = invert(start * (1 - position) + end * position);
  return Number.isFinite(value) ? value : lo * (1 - position) + hi * position;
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
      const value = tidyBreak(10 ** exponent);
      if (lo < value && value < hi) interior.push(value);
    }
  }
  if (!interior.length) {
    const step = tickStep(lo, hi, RAMP_TICK_TARGET);
    const first = Math.floor(lo / step) + 1;
    for (let index = 0, previous = lo; index <= RAMP_TICK_TARGET; index++) {
      const value = tidyBreak((first + index) * step);
      if (previous < value && value < hi) {
        interior.push(value);
        previous = value;
      }
    }
  }
  return [lo, ...interior, hi];
}

function mapRampColors(channel: EncodingChannel, theme: ResolvedTheme): string[] {
  // The shared resolver reverses named schemes itself. Apply reversal uniformly here.
  const colors = resolveRampColors(
    { ...channel, scale: { ...channel.scale, reverse: false } },
    theme,
  );
  return channel.scale?.reverse === true ? [...colors].reverse() : colors;
}

function rampStops(channel: EncodingChannel, theme: ResolvedTheme): GradientColorStop[] {
  const colors = mapRampColors(channel, theme);
  if (colors.length < 2) {
    const color = colors[0] ?? theme.colors.text;
    return [
      { offset: 0, color },
      { offset: 1, color },
    ];
  }
  const last = colors.length - 1;
  return colors.map((color, index) => ({ offset: index / last, color }));
}

function resolveColorDomain(
  values: number[],
  scale: EncodingChannel['scale'],
): ColorRamp['domain'] {
  const authored = mapColorDomain(scale?.domain);
  if (authored) return authored;
  let min = values[0];
  let max = min;
  for (const value of values) {
    min = Math.min(min, value);
    max = Math.max(max, value);
  }
  const { domainMin, domainMax, domainMid } = scale ?? {};
  const lo = domainMin ?? Math.min(min, domainMax ?? min);
  const hi = domainMax ?? Math.max(max, domainMin ?? max);
  return domainMid === undefined ? [lo, hi] : [Math.min(lo, domainMid), Math.max(hi, domainMid)];
}

function buildRamp(
  type: ContinuousScaleType,
  values: number[],
  channel: EncodingChannel,
  theme: ResolvedTheme,
): ColorRamp {
  const { domainMid, exponent } = channel.scale ?? {};
  const domain = resolveColorDomain(values, channel.scale);
  const descriptor = {
    type,
    ...(type === 'pow' ? { exponent: exponent ?? 1 } : {}),
    domain,
    ...(domainMid === undefined ? {} : { domainMid }),
  };
  const { position } = mapRampMapping(descriptor);
  const stops = rampStops(channel, theme);
  const ticks = rampTicks(domain, type);
  if (domainMid !== undefined && !ticks.includes(domainMid)) {
    ticks.push(domainMid);
    ticks.sort((a, b) => a - b);
  }
  return {
    ...descriptor,
    position,
    color: (value) => mapRampColorAtPosition(stops, position(value)),
    stops,
    ticks,
  };
}

function midpointClassStep(
  [lo, hi]: ColorRamp['domain'],
  midpoint: number,
  perSide: number,
): number {
  const span = Math.max(midpoint - lo, hi - midpoint);
  const step = tickStep(0, span, perSide);
  if (Number.isFinite(step) && step > 0) return step;
  if (Number.isFinite(span)) return span / perSide || 1;
  return Math.max(midpoint / perSide - lo / perSide, hi / perSide - midpoint / perSide);
}

function midpointSideBreaks(
  values: number[],
  midpoint: number,
  perSide: number,
  step: number,
  side: -1 | 1,
): number[] {
  values.sort((a, b) => a - b);
  return Array.from({ length: perSide - 1 }, (_, index) => {
    const rank = index + 1;
    const quantile = quantileSorted(values, rank / perSide);
    if (quantile !== undefined && Number.isFinite(quantile)) return quantile;
    const offset = side === -1 ? rank - perSide : rank;
    return Math.max(-Number.MAX_VALUE, Math.min(Number.MAX_VALUE, midpoint + offset * step));
  });
}

function buildMidpointClasses(
  values: number[],
  channel: EncodingChannel,
  theme: ResolvedTheme,
  midpoint: number,
): ClassScale {
  const rangeCount = channel.scale?.range?.length ?? DEFAULT_BIN_COUNT;
  const perSide = Math.max(1, Math.ceil(rangeCount / 2));
  const step = midpointClassStep(resolveColorDomain(values, channel.scale), midpoint, perSide);
  const quantile = channel.scale?.type === 'quantile';
  // The midpoint is already a boundary, and observations at it take the first upper color.
  const lower = quantile ? values.filter((value) => value < midpoint) : [];
  const upper = quantile ? values.filter((value) => value > midpoint) : [];
  const domain = [
    ...midpointSideBreaks(lower, midpoint, perSide, step, -1),
    midpoint,
    ...midpointSideBreaks(upper, midpoint, perSide, step, 1),
  ];
  return buildClassScale(
    values,
    { ...channel, scale: { type: 'threshold', domain } },
    mapRampColors(channel, theme),
  );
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
    return { kind: 'continuous', ramp: buildRamp(type, finite, channel, theme) };
  }
  const range = channel.scale?.range;
  const hasColorRange =
    Array.isArray(range) && range.findIndex((color) => typeof color !== 'string') < 0;
  const classChannel = {
    ...channel,
    scale: {
      ...channel.scale,
      type: type ?? defaultClassing,
      domainMin: undefined,
      domainMax: undefined,
      range: hasColorRange ? range : undefined,
    },
  };
  const midpoint = classChannel.scale.domainMid;
  return {
    kind: 'classed',
    classes:
      midpoint === undefined
        ? classScaleForChannel(finite, classChannel, theme)
        : buildMidpointClasses(finite, classChannel, theme, midpoint),
  };
}
