/**
 * Compiles published JSON Schema documents into rule nodes: one node per schema object, with
 * references resolved, keywords translated to the runtime's short fields, and children held as
 * node objects. Any keyword the runtime can't enforce stops generation.
 */

import { assertConsumesInput } from './graph.mjs';
import { escapeToken, resolvePointer, UnsupportedSchemaError } from './refs.mjs';

/** JSON type bits, matching TYPE_BITS in packages/engine/src/compiler/authored/rule.ts. */
export const TYPE_BITS = {
  null: 1,
  boolean: 2,
  number: 4 | 8,
  integer: 8,
  string: 16,
  array: 32,
  object: 64,
};

const ANNOTATIONS = new Set([
  '$schema',
  '$comment',
  'definitions',
  'deprecated',
  'description',
  'default',
  'examples',
  'markdownDescription',
  'title',
]);

const ENFORCED = new Set([
  '$ref',
  'type',
  'const',
  'enum',
  'properties',
  'required',
  'additionalProperties',
  'items',
  'minItems',
  'maxItems',
  'minimum',
  'maximum',
  'pattern',
  'anyOf',
  'oneOf',
  'allOf',
  'not',
  'if',
  'then',
  'else',
  'dependencies',
]);

function literalBit(value) {
  if (value === null) return TYPE_BITS.null;
  if (typeof value === 'number') return Number.isInteger(value) ? 8 : 4;
  return TYPE_BITS[typeof value] ?? 0;
}

function typeMask(type, pointer) {
  const names = Array.isArray(type) ? type : [type];
  return names.reduce((mask, name) => {
    if (!Object.hasOwn(TYPE_BITS, name)) throw new UnsupportedSchemaError(pointer, `type "${name}"`);
    return mask | TYPE_BITS[name];
  }, 0);
}

function checkLiteral(value, pointer) {
  if (value === null || ['string', 'number', 'boolean'].includes(typeof value)) return value;
  throw new UnsupportedSchemaError(pointer, 'const and enum values must be primitives');
}

/**
 * Creates a compiler for one schema document. A subschema reached from several places, or through
 * either spelling of its reference, compiles to one shared node; recursion yields a cyclic graph.
 */
export function createCompiler(document) {
  const nodes = new Map();
  // Nodes whose keywords are still being translated. One reached again is a recursive reference.
  const filling = new Set();

  function follow(schema, pointer) {
    const seen = new Set();
    while (schema && typeof schema === 'object' && schema.$ref !== undefined) {
      const extra = Object.keys(schema).filter((key) => key !== '$ref' && !ANNOTATIONS.has(key));
      if (extra.length) throw new UnsupportedSchemaError(pointer, `keywords beside $ref: ${extra}`);
      if (seen.has(schema)) throw new UnsupportedSchemaError(pointer, 'a $ref that only reaches itself');
      seen.add(schema);
      pointer = schema.$ref.slice(1);
      schema = resolvePointer(document, schema.$ref, pointer);
    }
    return { schema, pointer };
  }

  function compile(input, inputPointer) {
    const { schema, pointer } = follow(input, inputPointer);
    if (schema === true) return compile({}, pointer);
    if (schema === null || typeof schema !== 'object' || Array.isArray(schema))
      throw new UnsupportedSchemaError(pointer, 'boolean false or non-object schema');
    if (nodes.has(schema)) return nodes.get(schema);
    const node = {};
    nodes.set(schema, node);
    for (const key of Object.keys(schema))
      if (!ENFORCED.has(key) && !ANNOTATIONS.has(key))
        throw new UnsupportedSchemaError(pointer, `keyword "${key}"`);
    filling.add(node);
    translate(schema, pointer, node);
    filling.delete(node);
    return node;
  }

  function child(schema, pointer, key) {
    return compile(schema, `${pointer}/${escapeToken(key)}`);
  }

  function list(schemas, pointer, key) {
    if (!Array.isArray(schemas) || schemas.length === 0)
      throw new UnsupportedSchemaError(pointer, `"${key}" must be a non-empty array`);
    return schemas.map((schema, index) => child(schema, `${pointer}/${key}`, index));
  }

  function translate(schema, pointer, node) {
    translateLiterals(schema, pointer, node);
    translateObject(schema, pointer, node);
    translateArray(schema, pointer, node);
    if (schema.minimum !== undefined) node.lo = schema.minimum;
    if (schema.maximum !== undefined) node.hi = schema.maximum;
    if (schema.pattern !== undefined) node.re = checkPattern(schema.pattern, pointer);
    if (schema.anyOf) node.o = list(schema.anyOf, pointer, 'anyOf');
    if (schema.oneOf) node.one = list(schema.oneOf, pointer, 'oneOf');
    if (schema.allOf) node.all = list(schema.allOf, pointer, 'allOf');
    if (schema.not !== undefined) node.no = child(schema.not, pointer, 'not');
    if (schema.if !== undefined && (schema.then !== undefined || schema.else !== undefined)) {
      node.f = child(schema.if, pointer, 'if');
      if (schema.then !== undefined) node.y = child(schema.then, pointer, 'then');
      if (schema.else !== undefined) node.z = child(schema.else, pointer, 'else');
    }
  }

  function translateLiterals(schema, pointer, node) {
    if (schema.const !== undefined) node.c = checkLiteral(schema.const, pointer);
    if (schema.enum !== undefined) {
      if (!Array.isArray(schema.enum)) throw new UnsupportedSchemaError(pointer, 'non-array enum');
      node.e = schema.enum.map((value) => checkLiteral(value, pointer));
    }
    if (schema.type === undefined) return;
    const mask = typeMask(schema.type, pointer);
    const literals = node.c !== undefined ? [node.c] : node.e;
    // A literal check already rejects every other type, so the mask would only cost bytes.
    if (!literals || !literals.every((value) => literalBit(value) & mask)) node.t = mask;
  }

  function translateObject(schema, pointer, node) {
    // Defined rather than assigned, so a property named `__proto__` stays a property.
    if (schema.properties)
      node.p = Object.fromEntries(
        Object.entries(schema.properties).map(([key, value]) => [
          key,
          child(value, `${pointer}/properties`, key),
        ]),
      );
    if (schema.required !== undefined && !Array.isArray(schema.required))
      throw new UnsupportedSchemaError(pointer, 'non-array required');
    if (schema.required?.length) node.r = [...new Set(schema.required)];
    const extra = schema.additionalProperties;
    if (extra === false) node.x = 1;
    else if (extra !== undefined && extra !== true) {
      const rule = child(extra, pointer, 'additionalProperties');
      if (Object.keys(rule).length > 0 || isRecursive(rule)) node.a = rule;
    }
    if (schema.dependencies) node.d = translateDependencies(schema.dependencies, pointer);
  }

  function translateArray(schema, pointer, node) {
    if (schema.minItems !== undefined) node.n = schema.minItems;
    if (schema.maxItems !== undefined) node.m = schema.maxItems;
    if (Array.isArray(schema.items)) node.u = list(schema.items, pointer, 'items');
    else if (schema.items !== undefined && schema.items !== true) {
      const rule = child(schema.items, pointer, 'items');
      if (Object.keys(rule).length > 0 || isRecursive(rule)) node.i = rule;
    }
  }

  // An empty rule accepts anything and is dropped, unless it is a recursive reference that is
  // only empty because it is still being filled in.
  function isRecursive(rule) {
    return filling.has(rule);
  }

  return {
    /**
     * Compiles the definition a pointer such as `#/definitions/ChartSpec` names.
     *
     * @throws {UnsupportedSchemaError} When any reachable node uses a keyword or form the runtime
     *   can't enforce, naming that node's pointer.
     */
    compileRoot(ref) {
      const root = compile({ $ref: ref }, '');
      assertConsumesInput(root, ref);
      return root;
    },
  };
}

function checkPattern(pattern, pointer) {
  try {
    new RegExp(pattern, 'u');
  } catch (cause) {
    throw new UnsupportedSchemaError(pointer, `pattern ${JSON.stringify(pattern)}: ${cause.message}`);
  }
  return pattern;
}

function translateDependencies(dependencies, pointer) {
  for (const [key, needs] of Object.entries(dependencies))
    if (!Array.isArray(needs))
      throw new UnsupportedSchemaError(pointer, `schema dependency "${key}" (only key lists)`);
  return Object.fromEntries(Object.entries(dependencies));
}
