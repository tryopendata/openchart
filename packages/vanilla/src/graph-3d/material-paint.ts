/**
 * Splits CSS paint into the two channels a three.js material keeps apart.
 *
 * `Color.set()` drops the alpha of an `rgba()` or eight-digit hex color, so a
 * translucent palette slot would paint opaque. The renderer takes the alpha
 * out here and multiplies it into the material's opacity alongside the
 * emphasis and entrance factors.
 */
import { formatConcreteColor, parseComputedColor } from '../theme/css/color';

/** A material color without alpha, and the alpha it carried. */
export interface MaterialPaint {
  /** Opaque `#rrggbb`, or the input as given when it is a form three parses itself. */
  readonly color: string;
  /** 0 to 1; 1 for any input without an alpha channel. */
  readonly alpha: number;
}

/**
 * Split hex, `rgb()`/`rgba()` and `color(srgb …)` paint into opaque color and
 * alpha. Named colors and other forms pass through as opaque, which is how
 * three reads them anyway.
 */
export function materialPaint(css: string): MaterialPaint {
  const parsed = parseComputedColor(css);
  if (!parsed) return { color: css, alpha: 1 };
  return { color: formatConcreteColor({ ...parsed, alpha: 1 }), alpha: parsed.alpha };
}
