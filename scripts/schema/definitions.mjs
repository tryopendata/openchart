/**
 * Reference helpers for the generated `definitions` block.
 *
 * ts-json-schema-generator names generic instantiations with angle brackets
 * (`Encoding<DataRow>`) and percent-encodes them inside `$ref`
 * (`#/definitions/Encoding%3CDataRow%3E`). Every reference a post-processing
 * step writes goes through `definitionRef` so it uses the same spelling.
 */

const DEFINITIONS_PREFIX = '#/definitions/';

/** Returns the `$ref` string for a named definition, encoded the way the generator encodes it. */
export function definitionRef(name) {
  const token = name.replaceAll('~', '~0').replaceAll('/', '~1');
  return `${DEFINITIONS_PREFIX}${encodeURIComponent(token)}`;
}

/** Returns the definition name a local `$ref` points at, or undefined for any other reference. */
export function definitionName(ref) {
  if (!ref.startsWith(DEFINITIONS_PREFIX)) return undefined;
  const token = decodeURIComponent(ref.slice(DEFINITIONS_PREFIX.length));
  return token.replaceAll('~1', '/').replaceAll('~0', '~');
}

/** Collects every `$ref` string in a schema, in document order. */
function collectRefs(node, refs = []) {
  if (Array.isArray(node)) {
    for (const item of node) collectRefs(item, refs);
  } else if (node && typeof node === 'object') {
    if (typeof node.$ref === 'string') refs.push(node.$ref);
    for (const value of Object.values(node)) collectRefs(value, refs);
  }
  return refs;
}

/**
 * Fails generation when a post-processing step leaves a reference to a
 * definition that no longer exists, so a broken schema is never written.
 *
 * @throws {Error} Naming each dangling reference.
 */
export function assertRefsResolve(schema, label) {
  const defs = schema.definitions ?? {};
  const dangling = collectRefs(schema).filter((ref) => {
    const name = definitionName(ref);
    return name === undefined || !Object.hasOwn(defs, name);
  });
  if (dangling.length > 0) {
    const unique = [...new Set(dangling)].join(', ');
    throw new Error(`${label}: references without a definition: ${unique}`);
  }
}

/** Repoints every `$ref` equal to `from` at `to`, in place. */
function replaceRefs(node, from, to) {
  if (Array.isArray(node)) {
    for (const item of node) replaceRefs(item, from, to);
  } else if (node && typeof node === 'object') {
    if (node.$ref === from) node.$ref = to;
    for (const value of Object.values(node)) replaceRefs(value, from, to);
  }
}

/** A definition without its top-level description, for comparing two emitted copies. */
function withoutDescription(definition) {
  const { description: _description, ...rest } = definition;
  return JSON.stringify(rest);
}

/**
 * Folds a generic instantiation the generator emitted beside its canonical
 * definition (`LayerSpec<DataRow>` next to `LayerSpec`) into the canonical
 * one, so the published schema states each shape once. The alias stays as a
 * bare reference so external pointers to it keep resolving. No-op when the
 * alias is absent.
 *
 * @throws {Error} When the two copies differ, since merging would change what one accepts.
 */
export function mergeDuplicateDefinition(schema, alias, canonical) {
  const defs = schema.definitions;
  if (!defs?.[alias]) return;
  if (!defs[canonical] || withoutDescription(defs[alias]) !== withoutDescription(defs[canonical])) {
    throw new Error(`Cannot merge "${alias}" into "${canonical}": the generated shapes differ.`);
  }
  replaceRefs(schema, definitionRef(alias), definitionRef(canonical));
  defs[alias] = { $ref: definitionRef(canonical) };
}
