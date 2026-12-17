/**
 * Text substitution for CSS references in an authored paint expression:
 * `var()` with or without a fallback, and `currentColor`. Everything else in
 * the expression (`color-mix()`, `oklch()`, named colors) is kept as written.
 * No DOM: the caller's scope says what each name resolves to.
 */

/** What a reference resolves to, for one substitution. */
export interface ReferenceScope {
  /** True for a registered OpenChart paint role such as `--oc-text`. */
  isRole(name: string): boolean;
  /** A role's concrete value, or undefined when it cannot resolve (a cycle). */
  role(name: string): string | undefined;
  /**
   * Keep unknown variables and `currentColor` in place, for a resolver that can
   * read the page, instead of falling back. A kept `var()` still has its
   * fallback substituted.
   */
  keepExternal: boolean;
}

/** The substituted text, and whether it still holds references only a page can resolve. */
export interface Substitution {
  text: string;
  external: boolean;
}

/** These CSS functions need a browser before interpolation or material painting. */
export function needsColorConversion(text: string): boolean {
  return /^\s*(?:(?:oklch|oklab|lch|lab|hwb|color|color-mix|light-dark)\(|(?:rgba?|hsla?)\([^,]*\)\s*$)/i.test(
    text,
  );
}

const REFERENCE = /var\(|\bcurrentcolor\b/i;

/** True when the text names a CSS variable or `currentColor`. */
export function hasPaintReference(text: string): boolean {
  return REFERENCE.test(text);
}

/** Index of the `)` closing the `(` at `open`, or -1 when the parentheses don't balance. */
function closingParen(text: string, open: number): number {
  let depth = 0;
  for (let index = open; index < text.length; index++) {
    if (text[index] === '(') depth++;
    else if (text[index] === ')' && --depth === 0) return index;
  }
  return -1;
}

/** Split `var()` arguments at the first top-level comma into the name and an optional fallback. */
function splitArguments(inner: string): { name: string; fallback?: string } {
  let depth = 0;
  for (let index = 0; index < inner.length; index++) {
    const char = inner[index];
    if (char === '(') depth++;
    else if (char === ')') depth--;
    else if (char === ',' && depth === 0)
      return { name: inner.slice(0, index).trim(), fallback: inner.slice(index + 1).trim() };
  }
  return { name: inner.trim() };
}

function substituteVar(
  name: string,
  fallback: string | undefined,
  scope: ReferenceScope,
): Substitution | undefined {
  const fromFallback = () => (fallback === undefined ? undefined : substitute(fallback, scope));
  if (scope.isRole(name)) {
    const value = scope.role(name);
    return value === undefined ? fromFallback() : { text: value, external: false };
  }
  if (!scope.keepExternal) return fromFallback();
  if (fallback === undefined) return { text: `var(${name})`, external: true };
  // A fallback that cannot resolve here is left for the page to try.
  return { text: `var(${name}, ${fromFallback()?.text ?? fallback})`, external: true };
}

/**
 * Replace each reference in `text` from `scope`. Returns undefined when a
 * reference has no value and no usable fallback, or the parentheses don't
 * balance.
 */
export function substitute(text: string, scope: ReferenceScope): Substitution | undefined {
  let output = '';
  let rest = text;
  let external = false;
  for (let match = REFERENCE.exec(rest); match; match = REFERENCE.exec(rest)) {
    output += rest.slice(0, match.index);
    if (match[0].length > 4) {
      // currentColor
      if (!scope.keepExternal) return undefined;
      output += match[0];
      external = true;
      rest = rest.slice(match.index + match[0].length);
      continue;
    }
    const open = match.index + 3;
    const close = closingParen(rest, open);
    if (close < 0) return undefined;
    const { name, fallback } = splitArguments(rest.slice(open + 1, close));
    const replaced = substituteVar(name, fallback, scope);
    if (!replaced) return undefined;
    output += replaced.text;
    external ||= replaced.external;
    rest = rest.slice(close + 1);
  }
  return { text: output + rest, external };
}
