/** Resting graph strokes over the resolved canvas or WebGL surface. */
import { contrastRatio } from '@opendata-ai/openchart-core';
import type { GraphCompilation } from '@opendata-ai/openchart-engine';
import { formatConcreteColor, parseComputedColor } from '../theme/css/color';

/** Keep a single emphasis tier so color does not turn into a second weight encoding. */
export function restingEdgeAlpha({ theme, edges }: GraphCompilation): number {
  const surface = theme.colors.neutral.surface;
  const background = parseComputedColor(surface);
  if (!background) return 1;
  const seen = new Set<string>();
  let tenths = 3;
  for (const { stroke } of edges) {
    if (seen.has(stroke)) continue;
    seen.add(stroke);
    const ink = parseComputedColor(stroke);
    // A translucent stroke already carries its own opacity in both renderers.
    if (!ink || ink.alpha < 1) return 1;
    while (tenths < 10) {
      const alpha = tenths / 10;
      const composite = formatConcreteColor({
        r: ink.r * alpha + background.r * (1 - alpha),
        g: ink.g * alpha + background.g * (1 - alpha),
        b: ink.b * alpha + background.b * (1 - alpha),
        alpha: 1,
      });
      if (contrastRatio(composite, surface) >= 3) break;
      tenths++;
    }
    if (tenths === 10) return 1;
  }
  return tenths / 10;
}
