import type { TextStyle } from '../types/layout';
import type { ChromeTextAlign } from '../types/spec';

/** Resolve the text anchor and x coordinate inside a chrome row. */
export function alignChromeText(
  align: ChromeTextAlign | undefined,
  width: number,
  padding: number,
  dx = 0,
): { x: number; textAnchor: TextStyle['textAnchor'] } {
  if (align === 'center') return { x: width / 2 + dx, textAnchor: 'middle' };
  if (align === 'right') return { x: width - padding + dx, textAnchor: 'end' };
  return { x: padding + dx, textAnchor: 'start' };
}

/** Keep a display prefix separate from authored text, avoiding duplicate prefixes. */
export function chromePrefix(text: string, prefix: string | undefined): { prefix?: string } {
  return typeof prefix === 'string' &&
    prefix &&
    !text.trimStart().toLowerCase().startsWith(prefix.trim().toLowerCase())
    ? { prefix }
    : {};
}
