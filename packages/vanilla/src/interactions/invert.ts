import type { ChartLayout, ScaleInvert } from '@opendata-ai/openchart-core';

/**
 * The scale an authored annotation's x value goes through. Undefined with two x scales, where an
 * annotation has no way to say which one it means.
 */
export function annotationXInvert(layout: ChartLayout): ScaleInvert | undefined {
  return layout.independentX ? undefined : layout.xInvert;
}

/**
 * Convert a pixel position back to a data value in the form a spec writes it,
 * using the serialized scale inversion anchors from ChartLayout. Edits put the
 * result straight into the spec, so it has to compile back to the same spot.
 *
 * - Band/point scales snap to the nearest domain value.
 * - Time/utc scales return an ISO date string. Their anchors are epoch ms, but
 *   a spec writes dates as strings.
 * - Other continuous scales apply the inverse of the scale transform (log,
 *   pow, sqrt, symlog, or linear).
 */
export function invertScale(invert: ScaleInvert, pixel: number): string | number {
  if (invert.domain && invert.positions && invert.domain.length > 0) {
    return snapToDomain(invert.domain, invert.positions, pixel);
  }
  const value = invertContinuous(invert, pixel);
  if (invert.scaleType === 'time' || invert.scaleType === 'utc') {
    const date = new Date(value);
    if (!Number.isNaN(date.getTime())) return date.toISOString();
  }
  return value;
}

function snapToDomain(
  domain: Array<string | number>,
  positions: number[],
  pixel: number,
): string | number {
  let closest = 0;
  let minDist = Infinity;
  for (let i = 0; i < positions.length; i++) {
    const dist = Math.abs(positions[i] - pixel);
    if (dist < minDist) {
      minDist = dist;
      closest = i;
    }
  }
  return domain[closest];
}

function invertContinuous(invert: ScaleInvert, pixel: number): number {
  // Interpolate in the scale's native space
  const span = invert.bottomPixel - invert.topPixel;
  if (span === 0) return invert.topData;
  const t = (pixel - invert.topPixel) / span;

  const { topData, bottomData, scaleType } = invert;

  if (scaleType === 'log') {
    if (topData <= 0 || bottomData <= 0) return topData + t * (bottomData - topData);
    return Math.exp(Math.log(topData) + t * (Math.log(bottomData) - Math.log(topData)));
  }
  if (scaleType === 'sqrt') {
    const sqrtTop = Math.sqrt(Math.abs(topData)) * Math.sign(topData);
    const sqrtBottom = Math.sqrt(Math.abs(bottomData)) * Math.sign(bottomData);
    const sqrtVal = sqrtTop + t * (sqrtBottom - sqrtTop);
    return sqrtVal * Math.abs(sqrtVal);
  }
  if (scaleType === 'pow') {
    const powTop = Math.sign(topData) * Math.abs(topData) ** 0.5;
    const powBottom = Math.sign(bottomData) * Math.abs(bottomData) ** 0.5;
    const powVal = powTop + t * (powBottom - powTop);
    return Math.sign(powVal) * Math.abs(powVal) ** 2;
  }
  if (scaleType === 'symlog') {
    const symlog = (x: number) => Math.sign(x) * Math.log1p(Math.abs(x));
    const symexp = (x: number) => Math.sign(x) * Math.expm1(Math.abs(x));
    return symexp(symlog(topData) + t * (symlog(bottomData) - symlog(topData)));
  }

  // linear, time, or unspecified
  return topData + t * (bottomData - topData);
}
