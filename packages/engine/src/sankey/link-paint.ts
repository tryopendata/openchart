/** Sankey ribbon colors and contrast across the source-to-target gradient. */
import { isOpaqueColor, type ResolvedTheme } from '@opendata-ai/openchart-core';
import { interpolateRgb } from 'd3-interpolate';
import { markOpacity } from '../design/mark-opacity';
import type { NormalizedSankeySpec } from './types';

/** Keep an authored neutral paint, otherwise use axis ink for data-bearing links. */
function neutralFlowInk(theme: ResolvedTheme): string {
  const colors = theme._authored?.colors;
  return colors && !Array.isArray(colors) && colors.gridline !== undefined
    ? theme.colors.gridline
    : theme.colors.axis;
}

function linkColors(style: string, sourceColor: string, targetColor: string, theme: ResolvedTheme) {
  switch (style) {
    case 'source':
      return { sourceColor, targetColor: sourceColor };
    case 'target':
      return { sourceColor: targetColor, targetColor };
    case 'neutral': {
      const neutral = neutralFlowInk(theme);
      return { sourceColor: neutral, targetColor: neutral };
    }
    default:
      return { sourceColor, targetColor };
  }
}

function ribbonOpacity(source: string, target: string, theme: ResolvedTheme): number {
  const preferred = theme.isDark ? 0.6 : 0.5;
  if (!isOpaqueColor(source) || !isOpaqueColor(target)) return preferred;
  const surface = theme.colors.neutral.surface;
  const opacity = (ink: string) => markOpacity(ink, surface, preferred, preferred + 0.02);
  if (source === target) return opacity(source);
  const gradient = interpolateRgb(source, target);
  return Math.max(
    opacity(source),
    opacity(gradient(0.25)),
    opacity(gradient(0.5)),
    opacity(gradient(0.75)),
    opacity(target),
  );
}

/** Resolve the actual ribbon paint before choosing its opacity. */
export function linkPaint(
  spec: NormalizedSankeySpec,
  theme: ResolvedTheme,
  source: string,
  target: string,
) {
  const colors = linkColors(spec.linkStyle, source, target, theme);
  const fillOpacity =
    spec.linkOpacity == null
      ? ribbonOpacity(colors.sourceColor, colors.targetColor, theme)
      : Math.max(0, Math.min(1, spec.linkOpacity));
  return { ...colors, fillOpacity };
}
