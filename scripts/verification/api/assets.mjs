/**
 * Inventories the public names inside stylesheet and JSON schema entries: the custom
 * properties a stylesheet declares or reads, and the definitions a schema publishes.
 */
import { readFileSync } from 'node:fs';
import { digest } from './declarations.mjs';
import { compareText } from './entries.mjs';

/** Schema keys that carry prose; editing them must not count as a shape change. */
const PROSE_KEYS = new Set(['description', 'markdownDescription', '$comment']);

const DECLARED_PROPERTY = /(?:^|[;{\s])(--[A-Za-z0-9_-]+)\s*:/g;
const READ_PROPERTY = /var\(\s*(--[A-Za-z0-9_-]+)/g;

/**
 * Lists a stylesheet's custom properties. `css-token` names are declared by the sheet (and
 * may also be read); `css-input` names are only read, so a publisher has to supply them.
 *
 * @throws {Error} When the stylesheet can't be read.
 */
export function inventoryStylesheet(file) {
  const css = stripCssComments(readText(file));
  const declared = new Set([...css.matchAll(DECLARED_PROPERTY)].map((match) => match[1]));
  const read = new Set([...css.matchAll(READ_PROPERTY)].map((match) => match[1]));
  const inputs = [...read].filter((name) => !declared.has(name));
  return {
    names: {
      'css-input': inputs.sort(compareText),
      'css-token': [...declared].sort(compareText),
    },
  };
}

/**
 * Lists a schema's definitions with a digest of each one's shape, and the definition its
 * root `$ref` points at.
 *
 * @param schemaKey - Prefix for the digest keys, such as `core:chart.schema.json`.
 * @throws {Error} When the file is not valid JSON.
 */
export function inventorySchema(file, schemaKey) {
  let schema;
  try {
    schema = JSON.parse(readText(file));
  } catch (cause) {
    throw new Error(`Schema ${file} is not valid JSON`, { cause });
  }
  const definitions = schema.definitions ?? schema.$defs ?? {};
  const digests = new Map();
  const texts = new Map();
  for (const [name, definition] of Object.entries(definitions)) {
    const text = canonicalJson(withoutProse(definition));
    digests.set(`${schemaKey}#${name}`, digest(text));
    texts.set(`${schemaKey}#${name}`, text);
  }
  return {
    root: schema.$ref ?? null,
    names: { definition: Object.keys(definitions).sort(compareText) },
    digests,
    texts,
  };
}

function readText(file) {
  try {
    return readFileSync(file, 'utf8');
  } catch (cause) {
    throw new Error(`Cannot read ${file}`, { cause });
  }
}

function stripCssComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

/** Schema keywords whose value maps names to subschemas, so its keys are never prose. */
const NAMED_SUBSCHEMAS = new Set(['properties', 'patternProperties', 'definitions', '$defs']);

/** Schema keywords whose value is instance data, kept verbatim. */
const LITERAL_KEYWORDS = new Set(['const', 'enum', 'default', 'examples']);

/** Drops prose keywords from a schema node while keeping properties that happen to share a name. */
function withoutProse(node) {
  if (Array.isArray(node)) return node.map(withoutProse);
  if (node === null || typeof node !== 'object') return node;
  return Object.fromEntries(
    Object.entries(node)
      .filter(([key]) => !PROSE_KEYS.has(key))
      .map(([key, child]) => [key, keywordValue(key, child)]),
  );
}

function keywordValue(keyword, value) {
  if (LITERAL_KEYWORDS.has(keyword)) return value;
  if (NAMED_SUBSCHEMAS.has(keyword)) return mapValues(value);
  return withoutProse(value);
}

function mapValues(namedSchemas) {
  return Object.fromEntries(
    Object.entries(namedSchemas).map(([name, schema]) => [name, withoutProse(schema)]),
  );
}

/** Serializes JSON with sorted keys so key order in the generator never changes a digest. */
function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  const keys = Object.keys(value).sort(compareText);
  return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(',')}}`;
}
