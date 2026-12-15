/** Two continuous scales, in the same units. Keep data anchors in plot space. */
import type { ScaleInvert } from '@opendata-ai/openchart-core';
export function mix(a: number, b: number, p: number): number {
  return a + (b - a) * p;
}
export function project(axis: ScaleInvert, value: number): number {
  const span = axis.bottomData - axis.topData;
  return mix(axis.topPixel, axis.bottomPixel, span === 0 ? 0.5 : (value - axis.topData) / span);
}
/** Project a pixel at one endpoint into the other endpoint's coordinate space. */
export function reproject(pixel: number, from: ScaleInvert, to: ScaleInvert): number {
  return project(
    to,
    mix(
      from.topData,
      from.bottomData,
      (pixel - from.topPixel) / (from.bottomPixel - from.topPixel),
    ),
  );
}
