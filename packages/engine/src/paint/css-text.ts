/**
 * The denylist for authored CSS text. It is not a color parser, so modern CSS
 * colors (`oklch()`, `color-mix()`, `var()`) stay accepted; it only refuses text
 * that could add declarations or fetch a resource once written into a style.
 */

/** Characters that end a declaration, open a block, escape, start markup, a comment or an at-rule. */
const UNSAFE_CHARACTERS = /[;{}\\<>@]|\/\*/;

/** CSS functions that load a resource or run script, allowing whitespace before the paren. */
const RESOURCE_FUNCTION =
  /(?:url|src|image|image-set|-webkit-image-set|cross-fade|element|expression)\s*\(/i;

/**
 * A reference to a gradient, pattern or clip defined in the same document,
 * such as `url(#area-gradient)`. It fetches nothing, and the renderers emit the
 * same form for their own defs, so a spec may name one.
 */
const LOCAL_PAINT_REFERENCE = /url\(\s*(['"]?)#[A-Za-z_][\w-]*\1\s*\)/gi;

/** True when the text could add declarations or fetch a resource inside CSS. */
export function containsCssInjection(text: string): boolean {
  const withoutLocalReferences = text.replace(LOCAL_PAINT_REFERENCE, '');
  return (
    UNSAFE_CHARACTERS.test(withoutLocalReferences) || RESOURCE_FUNCTION.test(withoutLocalReferences)
  );
}
