/**
 * Predicates for single theme values: authored CSS color expressions, the
 * concrete colors and font lists a host snapshot carries, and numbers within
 * a role's bounds. Each returns a reason the value is rejected, or undefined
 * when it is acceptable, so callers can report it at the value's own path.
 */

import { color } from 'd3-color';
import type { Bounds } from './bounds';

/** Characters that end a declaration, open a block, escape, start markup, a comment or an at-rule. */
const UNSAFE_CHARACTERS = /[;{}\\<>@]|\/\*/;

/** CSS functions that load a resource or run script, allowing whitespace before the paren. */
const RESOURCE_FUNCTION =
  /(?:url|src|image|image-set|-webkit-image-set|cross-fade|element|expression)\s*\(/i;

/** Any CSS function call, which a concrete host value never needs. */
const FUNCTION_CALL = /[\w-]\s*\(/;

/** True when `text` has a control character other than CSS whitespace (tab, line feed, form feed, carriage return). */
function hasControlCharacter(text: string): boolean {
  for (let index = 0; index < text.length; index++) {
    const code = text.charCodeAt(index);
    if (
      (code < 0x20 && code !== 0x09 && code !== 0x0a && code !== 0x0c && code !== 0x0d) ||
      code === 0x7f
    )
      return true;
  }
  return false;
}

/**
 * A reference to a gradient or pattern defined in the same document, such as
 * `url(#area-gradient)`. It fetches nothing, so authored paint may name one.
 */
const LOCAL_PAINT_REFERENCE = /url\(\s*(['"]?)#[A-Za-z_][\w-]*\1\s*\)/gi;

/** Long enough for any real font stack or color expression. */
const MAX_TEXT_LENGTH = 512;

/** One family in a font list: a quoted name or space-separated identifiers. */
const FONT_FAMILY = /^(?:"[^"]*"|'[^']*'|-?[A-Za-z_][\w-]*(?:\s+-?[A-Za-z_][\w-]*)*)$/;

/** Keys that would reach an object's prototype when copied. */
const PROTOTYPE_KEYS = /* @__PURE__ */ new Set(['__proto__', 'constructor', 'prototype']);

/** True for a key that must never be copied into a theme object. */
export function isPrototypeKey(key: string): boolean {
  return PROTOTYPE_KEYS.has(key);
}

/** Why `text` could add declarations or fetch a resource inside CSS, if it could. */
function unsafeCss(text: string): string | undefined {
  if (text.trim() === '') return 'is empty';
  if (text.length > MAX_TEXT_LENGTH) return `is longer than ${MAX_TEXT_LENGTH} characters`;
  if (hasControlCharacter(text)) return 'contains control characters';
  if (UNSAFE_CHARACTERS.test(text)) return 'contains a CSS delimiter such as ; { } < > @ or \\';
  if (RESOURCE_FUNCTION.test(text)) return 'references a resource';
  return undefined;
}

/**
 * Why an authored theme color is unusable. Authored colors keep today's
 * contract: any CSS color expression, including `var()`, `color-mix()` and
 * modern color spaces, as long as it cannot inject CSS or fetch a resource.
 */
export function authoredColorProblem(value: unknown): string | undefined {
  if (typeof value !== 'string') return 'must be a color string';
  return unsafeCss(value.replace(LOCAL_PAINT_REFERENCE, 'local'));
}

/** Why an authored font stack is unusable: unsafe CSS or an unbalanced quote. */
export function authoredFontProblem(value: unknown): string | undefined {
  if (typeof value !== 'string') return 'must be a font list string';
  const unsafe = unsafeCss(value);
  if (unsafe) return unsafe;
  const quotes = value.replace(/"[^"]*"|'[^']*'/g, '');
  return /["']/.test(quotes) ? 'has an unbalanced quote' : undefined;
}

/**
 * Why a host color is unusable. Host values are concrete colors for the
 * selected mode, so expressions such as `var()` or `color-mix()` are refused.
 * An opaque color is required when `opaque` is set (the reference surface).
 */
export function concreteColorProblem(value: unknown, opaque = false): string | undefined {
  if (typeof value !== 'string') return 'must be a concrete color string';
  const unsafe = unsafeCss(value);
  if (unsafe) return unsafe;
  const parsed = /\bvar\s*\(/i.test(value) ? null : color(value);
  if (!parsed || (parsed.opacity !== 0 && !parsed.displayable()))
    return 'is not a concrete sRGB color';
  if (opaque && parsed.opacity < 1) return 'must be opaque';
  return undefined;
}

/** Why a host font list is unusable: it must name families without CSS functions. */
export function concreteFontProblem(value: unknown): string | undefined {
  const authored = authoredFontProblem(value);
  if (authored) return authored;
  const families = (value as string).split(',').map((family) => family.trim());
  if (FUNCTION_CALL.test(value as string) || !families.every((name) => FONT_FAMILY.test(name)))
    return 'must list font families such as "Inter", system-ui, sans-serif';
  return undefined;
}

/** Why a number falls outside `bounds`, or is not a finite number. */
export function numberProblem(value: unknown, bounds: Bounds): string | undefined {
  const { min, max, exclusiveMin } = bounds;
  const range = `${exclusiveMin ? 'greater than' : 'from'} ${min} ${exclusiveMin ? 'and at most' : 'to'} ${max}`;
  if (typeof value !== 'number' || !Number.isFinite(value))
    return `must be a finite number ${range}`;
  if (value < min || value > max || (exclusiveMin && value === min)) return `must be ${range}`;
  return undefined;
}
