import type { ScaleConfig } from '@opendata-ai/openchart-core';

/**
 * Apply fixed ends after fitting and nicing a quantitative domain. An explicit
 * domain wins. If one fixed end crosses the fitted open end, extend the open
 * end by max(abs(fixed) * 0.1, 1) to keep the domain increasing.
 */
export function applyDomainEnds(
  fitted: [number, number],
  scale: ScaleConfig | undefined,
): [number, number] {
  if (scale?.domain || (scale?.domainMin === undefined && scale?.domainMax === undefined))
    return fitted;
  const min = scale.domainMin ?? fitted[0];
  const max = scale.domainMax ?? fitted[1];
  if (min < max) return [min, max];
  if (scale.domainMin === undefined) return [max - Math.max(Math.abs(max) * 0.1, 1), max];
  if (scale.domainMax === undefined) return [min, min + Math.max(Math.abs(min) * 0.1, 1)];
  return [min, max];
}
