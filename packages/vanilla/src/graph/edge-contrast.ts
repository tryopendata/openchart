/** Resting graph strokes over the resolved canvas or WebGL surface. */
import { contrastRatio } from '@opendata-ai/openchart-core';
import type { GraphCompilation } from '@opendata-ai/openchart-engine';
import { rgb } from 'd3-color';
import { formatConcreteColor, parseComputedColor } from '../theme/css/color';

function edgeColor(css: string) {
  const value = parseComputedColor(css);
  if (value) return value;
  const { r, g, b, opacity } = rgb(css);
  return [r, g, b].every(Number.isFinite) ? { r, g, b, alpha: opacity } : undefined;
}

/** Keep a single emphasis tier so color does not turn into a second weight encoding. */
export function restingEdgeAlpha({ theme, edges }: GraphCompilation): number {
  const surface = theme.colors.neutral.surface;
  const background = edgeColor(surface);
  const fallback = theme.isDark ? 0.25 : 0.3;
  if (!background) return fallback;
  const seen = new Set<string>();
  let tenths = 3;
  for (const { stroke } of edges) {
    if (seen.has(stroke)) continue;
    seen.add(stroke);
    const ink = edgeColor(stroke);
    if (!ink) continue;
    // A translucent stroke already carries its own opacity in both renderers.
    if (ink.alpha < 1) return 1;
    while (tenths < 10) {
      const alpha = tenths / 10;
      const composite = formatConcreteColor({
        r: ink.r * alpha + background.r * (1 - alpha),
        g: ink.g * alpha + background.g * (1 - alpha),
        b: ink.b * alpha + background.b * (1 - alpha),
        alpha: 1,
      });
      if (contrastRatio(composite, formatConcreteColor(background)) >= 3) break;
      tenths++;
    }
    if (tenths === 10) return 1;
  }
  return tenths / 10;
}
