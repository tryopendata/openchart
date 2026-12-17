/**
 * Background rules: whether an authored canvas is dark, which paint a dark
 * mode keeps, and the opaque surface that neutral ink and knockouts mix with.
 */

import { rgb } from 'd3-color';
import { isOpaqueColor } from '../../colors/contrast';
import { ACHROMATIC_RAMP } from '../../colors/palettes';

/** Luminance below which a canvas counts as dark. */
const DARK_CANVAS_LUMINANCE = 0.2;

/** WCAG 2.1 relative luminance of a six-digit hex color, or 0 when unparseable. */
function relativeLuminance(hex: string): number {
  const match = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!match) return 0;
  const channel = (offset: number) => {
    const c = parseInt(match[1].slice(offset, offset + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(0) + 0.7152 * channel(2) + 0.0722 * channel(4);
}

/** Quick weighted brightness of any parseable color, 0 to 1. */
export function perceivedBrightness(color: string): number {
  const c = rgb(color);
  if (c == null) return 0;
  return (0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b) / 255;
}

/**
 * True when an opaque canvas is dark enough that default chrome ink must
 * follow the text color. A transparent canvas has no luminance of its own.
 */
export function isDarkCanvas(background: string): boolean {
  return isOpaqueColor(background) && relativeLuminance(background) < DARK_CANVAS_LUMINANCE;
}

/**
 * Dark-mode paint for a background with no authored dark half: transparent
 * and already-dark canvases stay, anything lighter becomes the dark canvas.
 */
export function darkPaint(background: string): string {
  const keep =
    !isOpaqueColor(background) || perceivedBrightness(background) < DARK_CANVAS_LUMINANCE;
  return keep ? background : ACHROMATIC_RAMP.bg;
}

/**
 * The surface neutral ink is mixed toward. An opaque painted background wins,
 * then the host's reference surface; otherwise the paint itself, which the
 * neutral ramp resolves to the mode's token surface when it is transparent.
 */
export function effectiveSurface(background: string, hostSurface: string | undefined): string {
  if (isOpaqueColor(background)) return background;
  return hostSurface ?? background;
}
