/** Density and contrast policy for point fills. */
import type { GradientDef, Mark, ResolvedTheme } from '@opendata-ai/openchart-core';
import type { NormalizedChartSpec } from '../../compiler/types';
import { markOpacity } from '../../design/mark-opacity';
import { hasExplicitColorRange } from '../utils';

const DENSE_LAYER_POINTS = 200;

/** Baseline opacity for a layer or the largest period of a playback run. */
export function pointFillOpacity(pointCount: number): number {
  return pointCount < DENSE_LAYER_POINTS ? 0.85 : 0.6;
}

/** Resolve one opacity per categorical ink without remapping a continuous scale. */
export function pointOpacityFor(
  spec: NormalizedChartSpec,
  theme?: ResolvedTheme,
): (fill: string | GradientDef) => number {
  const explicit = spec.markDef.fillOpacity ?? spec.markDef.opacity;
  if (explicit != null) return () => Math.max(0, Math.min(1, explicit));
  const preferred = pointFillOpacity(spec.data.length);
  const color = spec.encoding.color;
  if (
    !theme ||
    spec.data.length < DENSE_LAYER_POINTS ||
    spec.markDef.fill != null ||
    hasExplicitColorRange(spec) ||
    (color && 'field' in color && (color.type === 'quantitative' || color.scale?.scheme))
  )
    return () => preferred;
  const surface = theme.colors.neutral.surface;
  const opacities = new Map<string, number>();
  return (fill) => {
    if (typeof fill !== 'string') return preferred;
    const known = opacities.get(fill);
    if (known !== undefined) return known;
    const opacity = markOpacity(fill, surface, preferred, 0.72);
    opacities.set(fill, opacity);
    return opacity;
  };
}

/** Keep one opacity across periods, including inks that only appear in later frames. */
export function playbackPointOpacity(
  spec: NormalizedChartSpec,
  marks: readonly Mark[],
  largestPeriod: number,
): number {
  const explicit = spec.markDef.fillOpacity ?? spec.markDef.opacity;
  if (explicit != null) return Math.max(0, Math.min(1, explicit));
  let opacity = pointFillOpacity(largestPeriod);
  // The envelope contains all periods at once. It can be dense when no single frame is.
  if (largestPeriod < DENSE_LAYER_POINTS) return opacity;
  for (const mark of marks) {
    if (mark.type === 'point') opacity = Math.max(opacity, mark.fillOpacity ?? opacity);
  }
  return opacity;
}
