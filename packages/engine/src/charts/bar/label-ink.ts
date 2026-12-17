/** Value label contrast on the resolved figure surface and on filled bars. */
import {
  findAccessibleColor,
  getRepresentativeColor,
  isOpaqueColor,
  meetsAA,
  pickLabelColor,
  type RectMark,
} from '@opendata-ai/openchart-core';
import { interpolateRgb } from 'd3-interpolate';

/** D3 normalizes translucent CSS paints, including short hex, to rgba(). */
function overSurface(fill: string, surface: string, opacity: number): string {
  if (opacity === 1 && isOpaqueColor(fill)) return fill;
  const normalized = interpolateRgb(fill, fill)(0);
  const alpha = normalized.startsWith('rgba(')
    ? Number(normalized.slice(normalized.lastIndexOf(',') + 1, -1))
    : 1;
  return interpolateRgb(surface, fill)(alpha * opacity);
}

/** Preserve authored ink and qualifying mark colors. A label outside sits on the figure. */
export function barLabelInk(
  mark: RectMark,
  inside: boolean,
  explicit: string | undefined,
  dark: boolean,
  surface?: string,
): string {
  if (explicit !== undefined) return explicit;
  const fill = getRepresentativeColor(mark.fill);
  if (!surface) return inside ? pickLabelColor(fill, dark) : fill;
  const painted = overSurface(fill, surface, mark.fillOpacity ?? 1);
  if (!inside) return meetsAA(painted, surface) ? fill : findAccessibleColor(painted, surface);
  const preferred = pickLabelColor(painted, dark);
  if (meetsAA(preferred, painted)) return preferred;
  return meetsAA('#111111', painted) ? '#111111' : '#000000';
}
