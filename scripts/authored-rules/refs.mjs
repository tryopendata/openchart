/**
 * Resolves local JSON Schema references and names the schema node behind a generation failure.
 */

/** A schema the generator can't turn into rules, with the JSON pointer of the offending node. */
export class UnsupportedSchemaError extends Error {
  constructor(pointer, problem) {
    super(`Unsupported schema at ${pointer || '#'}: ${problem}`);
    this.name = 'UnsupportedSchemaError';
  }
}

/**
 * Resolves a local `$ref`, URI-decoding then JSON-pointer-unescaping each token, so both
 * `ChartSpec%3CDataRow%3E` and `ChartSpec<DataRow>` reach the same definition.
 */
export function resolvePointer(document, ref, pointer) {
  if (!ref.startsWith('#')) throw new UnsupportedSchemaError(pointer, `non-local $ref "${ref}"`);
  const tokens = ref.slice(1).split('/').slice(1);
  let node = document;
  for (const raw of tokens) {
    let token;
    try {
      token = decodeURIComponent(raw);
    } catch (cause) {
      throw new UnsupportedSchemaError(pointer, `malformed $ref "${ref}": ${cause.message}`);
    }
    token = token.replace(/~1/g, '/').replace(/~0/g, '~');
    if (node === null || typeof node !== 'object' || !Object.hasOwn(node, token))
      throw new UnsupportedSchemaError(pointer, `unresolvable $ref "${ref}"`);
    node = node[token];
  }
  return node;
}

/** Escapes one JSON pointer token: `~` becomes `~0`, then `/` becomes `~1`. */
export function escapeToken(token) {
  return String(token).replace(/~/g, '~0').replace(/\//g, '~1');
}
