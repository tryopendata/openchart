/** Build a minimal containing document for each closed shape in OpenChart's public schemas. */
function resolve(schema, node) {
  if (!node.$ref) return node;
  const name = decodeURIComponent(node.$ref.slice('#/definitions/'.length));
  return schema.definitions[name];
}

/** The tests need structurally valid documents. Rendering and data dependencies are checked separately. */
function sample(schema, rule) {
  const node = resolve(schema, rule);
  if (node.const !== undefined) return node.const;
  if (node.enum) return node.enum[0];
  if (node.allOf) {
    const parts = node.allOf.map(child => resolve(schema, child));
    return sample(schema, {
      type: 'object',
      properties: Object.assign({}, ...parts.map(part => part.properties)),
      required: parts.flatMap(part => part.required ?? []),
    });
  }
  if (node.anyOf && !node.type) return sample(schema, node.anyOf[0]);
  const type = Array.isArray(node.type) ? node.type[0] : node.type;
  switch (type) {
    case 'object': {
      const keys = [...(node.required ?? [])];
      const branch = node.anyOf?.[0] ?? node.oneOf?.[0];
      keys.push(...(branch?.required ?? []));
      const value = {};
      for (const key of keys) if (node.properties[key]) value[key] = sample(schema, node.properties[key]);
      if (node.properties?.steps?.items) value.steps = [sample(schema, node.properties.steps.items)];
      return value;
    }
    case 'array':
      if (Array.isArray(node.items)) return node.items.map(item => sample(schema, item));
      return Array.from({ length: node.minItems ?? 0 }, () => sample(schema, node.items));
    case 'string': return 'a';
    case 'integer':
    case 'number': return node.minimum ?? 0;
    case 'boolean': return false;
    default: return null;
  }
}

/** Yield a positive example with one companion containing an extra key at that exact object. */
export function* closedObjects(schema, definition) {
  const visited = new Set();
  function* cases(rule, path, wrap) {
    const node = resolve(schema, rule);
    if (visited.has(node)) return;
    visited.add(node);
    const value = sample(schema, node);
    if (node.additionalProperties === false) {
      yield { path, valid: wrap(value), invalid: wrap({ ...value, 'bad~/key': 0 }) };
    }
    for (const child of node.allOf ?? []) {
      yield* cases(child, path, next => wrap({ ...value, ...next }));
    }
    if (!node.type) {
      for (const child of node.anyOf ?? []) yield* cases(child, path, wrap);
    }
    for (const [key, child] of Object.entries(node.properties ?? {})) {
      yield* cases(child, path + '/' + key, next => wrap({ ...value, [key]: next }));
    }
    if (node.additionalProperties && typeof node.additionalProperties === 'object') {
      yield* cases(node.additionalProperties, path + '/series', next => wrap({ ...value, series: next }));
    }
    if (node.items) {
      const items = Array.isArray(node.items) ? node.items : [node.items];
      for (const [index, item] of items.entries()) {
        yield* cases(item, path + '/' + index, next => {
          const rows = value.slice();
          rows[index] = next;
          return wrap(rows);
        });
      }
    }
  }
  yield* cases(schema.definitions[definition], '', value => value);
}
