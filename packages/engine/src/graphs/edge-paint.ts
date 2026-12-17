/** Signed edge measurements and their sequential stroke scale. */
import {
  findAccessibleColor,
  type GraphEdge,
  type GraphEncoding,
  isOpaqueColor,
  type ResolvedTheme,
} from '@opendata-ai/openchart-core';
import { extent } from 'd3-array';
import { scaleLinear } from 'd3-scale';
import { finiteNumber } from '../data/finite-number';

function edgeRamp(theme: ResolvedTheme): string[] {
  const name = theme.colors.defaultSequential;
  const palette = theme.colors.sequential[name];
  if (!palette?.length) return [theme.colors.axis, theme.colors.axis];
  const endpoints = [palette[0], palette[palette.length - 1]];
  // Selecting a built-in by name and replacing the selected ramp are both
  // explicit choices. An unrelated ramp leaves default contrast intact.
  const colors = theme._authored?.colors;
  if (
    colors &&
    !Array.isArray(colors) &&
    (colors.defaultSequential === name || colors.sequential?.[name]?.length)
  )
    return endpoints;
  const surface = theme.colors.neutral.surface;
  return endpoints.map((color) =>
    isOpaqueColor(color) ? findAccessibleColor(color, surface, 3) : color,
  );
}

/** Map finite values only. Unmeasured edges use neutral ink, independent of renderer fades. */
export function quantitativeEdgePaint(
  edges: GraphEdge[],
  field: string,
  scale: NonNullable<GraphEncoding['edgeColor']>['scale'],
  theme: ResolvedTheme,
): (edge: GraphEdge) => string {
  const [low, high] = extent(edges, (edge) => finiteNumber(edge[field]));
  const domain = scale?.domain?.length === 2 ? (scale.domain as number[]) : [low ?? 0, high ?? 1];
  const range =
    scale?.range && scale.range.length >= 2 ? (scale.range as string[]) : edgeRamp(theme);
  const color = scaleLinear<string>().domain(domain).range(range);
  return (edge) => {
    const value = finiteNumber(edge[field]);
    return value === undefined ? theme.colors.axis : color(value);
  };
}
