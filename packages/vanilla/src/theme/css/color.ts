/**
 * Reads the color strings a browser reports as computed values and writes
 * them back as concrete sRGB: `#rrggbb` when opaque, `rgba()` when not.
 * Modern spaces such as oklch() are not converted here; the host reader
 * first asks the browser to mix them into sRGB, which reports `color(srgb …)`.
 */

/** An sRGB color with 0-255 channels and 0-1 alpha. */
export interface SrgbColor {
  readonly r: number;
  readonly g: number;
  readonly b: number;
  readonly alpha: number;
}

const HEX = /^#([\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i;
const FUNCTION = /^(rgba?|color)\(\s*([^()]*)\)$/i;
const NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?%?$/i;

function clamp(value: number, max: number): number {
  return Math.min(max, Math.max(0, value));
}

/** A number or percentage, where 100% is `full`. */
function component(token: string, full: number): number | undefined {
  if (!NUMBER.test(token)) return undefined;
  const value = Number.parseFloat(token);
  return token.endsWith('%') ? (value / 100) * full : value;
}

function fromHex(digits: string): SrgbColor {
  const pairs =
    digits.length <= 4 ? [...digits].map((digit) => digit + digit) : digits.match(/../g);
  const [r, g, b, a = 255] = (pairs ?? []).map((pair) => Number.parseInt(pair, 16));
  return { r, g, b, alpha: a / 255 };
}

/**
 * Parse `rgb()`/`rgba()` in legacy or space syntax, or `color(srgb r g b / a)`.
 * Channels outside sRGB are clipped, since the role paints in sRGB.
 */
function fromFunction(name: string, body: string): SrgbColor | undefined {
  const [channels, alphaPart, extra] = body.includes('/') ? body.split('/') : [body];
  if (extra !== undefined) return undefined;
  const tokens = channels.trim().split(/\s*,\s*|\s+/);
  const isColorFunction = name === 'color';
  if (isColorFunction && tokens.shift()?.toLowerCase() !== 'srgb') return undefined;
  // Legacy rgba(r, g, b, a) carries alpha as a fourth comma item.
  const alphaToken = alphaPart?.trim() ?? (tokens.length === 4 ? tokens.pop() : undefined);
  if (tokens.length !== 3) return undefined;
  const scale = isColorFunction ? 1 : 255;
  const [r, g, b] = tokens.map((token) => component(token, scale));
  const alpha = alphaToken === undefined ? 1 : component(alphaToken, 1);
  if (r === undefined || g === undefined || b === undefined || alpha === undefined)
    return undefined;
  const channel = (value: number) => clamp((value / scale) * 255, 255);
  return { r: channel(r), g: channel(g), b: channel(b), alpha: clamp(alpha, 1) };
}

/** Parse a computed color in hex, `rgb()`, `rgba()` or `color(srgb …)` form, or return undefined. */
export function parseComputedColor(text: string): SrgbColor | undefined {
  const trimmed = text.trim();
  const hex = HEX.exec(trimmed);
  if (hex) return fromHex(hex[1]);
  const call = FUNCTION.exec(trimmed);
  return call ? fromFunction(call[1].toLowerCase(), call[2]) : undefined;
}

function hexPair(channel: number): string {
  return Math.round(channel).toString(16).padStart(2, '0');
}

/** `#rrggbb` for an opaque color, otherwise `rgba(r, g, b, a)` with alpha to three places. */
export function formatConcreteColor({ r, g, b, alpha }: SrgbColor): string {
  if (alpha >= 1) return `#${hexPair(r)}${hexPair(g)}${hexPair(b)}`;
  const rounded = [r, g, b].map(Math.round).join(', ');
  return `rgba(${rounded}, ${Number(alpha.toFixed(3))})`;
}
