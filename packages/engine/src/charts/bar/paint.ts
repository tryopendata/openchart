/** Resolve paint for ordinary bars and columns before choosing label ink. */
import type { RectMark, ResolvedTheme } from '@opendata-ai/openchart-core';
import type { NormalizedMarkDef } from '../../compiler/types';
import { stackSeamStroke } from '../utils';

/** Compose authored alpha on the fill, leaving the color or gradient's own alpha intact. */
export function applyBarPaint(
  marks: RectMark[],
  { fillOpacity, opacity }: NormalizedMarkDef,
  theme?: ResolvedTheme,
): void {
  const seam = stackSeamStroke(theme);
  for (const mark of marks) {
    if (fillOpacity !== undefined || opacity !== undefined) {
      mark.fillOpacity = (mark.fillOpacity ?? 1) * (fillOpacity ?? 1) * (opacity ?? 1);
    }
    // Separate stacked segments with a one-pixel seam in the surface color.
    if (mark.stackGroup === undefined) continue;
    mark.stroke = seam;
    mark.strokeWidth = 1;
  }
}
