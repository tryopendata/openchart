/**
 * Deprecation markers in the generated schemas.
 *
 * ts-json-schema-generator copies an `@deprecated` tag's text into `deprecated`.
 * JSON Schema 2019-09 and later require a boolean there, so a validator that
 * checks a schema against its meta-schema would reject the text.
 */

/** Sets `deprecated: true` in place and appends the tag's text to the description. */
export function normalizeDeprecations(node) {
  if (Array.isArray(node)) {
    for (const item of node) normalizeDeprecations(item);
  } else if (node && typeof node === 'object') {
    if (typeof node.deprecated === 'string') {
      node.description = [node.description, `Deprecated. ${node.deprecated}`]
        .filter(Boolean)
        .join(' ');
      node.deprecated = true;
    }
    for (const value of Object.values(node)) normalizeDeprecations(value);
  }
}
