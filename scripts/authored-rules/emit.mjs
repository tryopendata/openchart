/**
 * Writes rule nodes as a TypeScript module of plain constants. Structurally identical nodes become
 * one constant, nodes used once are inlined into their parent, and a reference that reaches a
 * constant before its declaration (recursion) becomes a thunk. Property runs and required lists
 * several rules repeat are declared once (see share.mjs), and object rules are built by the small
 * helpers in rule.ts. Every constant is a literal or a `@__PURE__` call of literals, so a bundler
 * keeps only what the imported roots reach.
 */
import { TYPE_BITS } from './compile.mjs';
import { childrenOf } from './graph.mjs';
import { planSharing } from './share.mjs';

const FIELDS = ['t', 'c', 'e', 'p', 'r', 'x', 'a', 'i', 'u', 'n', 'm', 'lo', 'hi', 're', 'o', 'one', 'all', 'no', 'f', 'y', 'z', 'd'];
const CHILD_FIELDS = new Set(['a', 'i', 'no', 'f', 'y', 'z']);
const CHILD_LISTS = new Set(['u', 'o', 'one', 'all']);
const IDENTIFIER = /^[A-Za-z_$][\w$]*$/;

/** Tarjan's strongly connected components, children first, so each SCC follows those it uses. */
function components(roots) {
  const index = new Map();
  const low = new Map();
  const stack = [];
  const onStack = new Set();
  const found = [];
  function connect(node) {
    index.set(node, index.size);
    low.set(node, index.get(node));
    stack.push(node);
    onStack.add(node);
    for (const next of childrenOf(node)) {
      if (!index.has(next)) {
        connect(next);
        low.set(node, Math.min(low.get(node), low.get(next)));
      } else if (onStack.has(next)) low.set(node, Math.min(low.get(node), index.get(next)));
    }
    if (low.get(node) !== index.get(node)) return;
    const members = [];
    let member;
    do {
      member = stack.pop();
      onStack.delete(member);
      members.push(member);
    } while (member !== node);
    found.push(members);
  }
  for (const root of roots) if (!index.has(root)) connect(root);
  return found;
}

/** Writes each node as one object literal in full, the form canonicalization compares. */
const IN_FULL = {
  objectHelpers: false,
  properties: (node, ref) => objectText(Object.entries(node.p), ref),
  required: (keys) => JSON.stringify(keys),
};

// The helper in rule.ts that builds a node with an object type, declared properties, an optional
// required list and no other keys but `additionalProperties: false`, or null for other nodes.
function objectHelper(node, fields) {
  if (node.t !== TYPE_BITS.object || node.p === undefined) return null;
  if (!fields.every((field) => ['t', 'p', 'r', 'x'].includes(field))) return null;
  return node.x === 1 ? 'closedObject' : 'openObject';
}

function fieldText(node, field, ref, write) {
  const value = node[field];
  if (CHILD_FIELDS.has(field)) return ref(value);
  if (CHILD_LISTS.has(field)) return `[${value.map(ref).join(',')}]`;
  if (field === 'p') return write.properties(node, ref);
  if (field === 'r') return write.required(value);
  if (field === 'd') return objectText(Object.entries(value), (keys) => JSON.stringify(keys));
  if (field === 're') return regexLiteral(value);
  return JSON.stringify(value);
}

function literal(node, ref, write = IN_FULL) {
  const fields = FIELDS.filter((field) => node[field] !== undefined);
  const text = (field) => fieldText(node, field, ref, write);
  const helper = write.objectHelpers && objectHelper(node, fields);
  if (helper) {
    write.uses.add(helper);
    return `/* @__PURE__ */ ${helper}(${[text('p'), ...(node.r ? [text('r')] : [])]})`;
  }
  return `{${fields.map((field) => `${field}:${text(field)}`).join(',')}}`;
}

function objectText(entries, valueText) {
  return `{${entries.map(([key, value]) => `${propertyKey(key)}:${valueText(value)}`).join(',')}}`;
}

// A bare or quoted `__proto__` key in a literal sets the prototype; a computed one is a property.
function propertyKey(key) {
  if (key === '__proto__') return '["__proto__"]';
  return IDENTIFIER.test(key) ? key : JSON.stringify(key);
}

// Escapes what would end a regex literal early; everything else is kept as written.
function regexLiteral(source) {
  let body = '';
  for (let index = 0; index < source.length; index++) {
    const char = source[index];
    if (char === '\\') body += char + source[++index];
    else if (char === '/') body += '\\/';
    else if (char === '\n') body += '\\n';
    else if (char === '\r') body += '\\r';
    else body += char;
  }
  return `/${body}/u`;
}

/** Maps every node to one representative per structure, leaving recursive nodes distinct. */
function canonicalize(sccs) {
  const canon = new Map();
  const cyclic = new Set();
  const ids = new Map();
  const byKey = new Map();
  for (const members of sccs) {
    const [only] = members;
    if (members.length > 1 || childrenOf(only).includes(only)) {
      for (const member of members) {
        canon.set(member, member);
        cyclic.add(member);
        ids.set(member, ids.size);
      }
      continue;
    }
    const key = literal(only, (child) => `#${ids.get(canon.get(child))}`);
    if (!byKey.has(key)) {
      byKey.set(key, only);
      ids.set(only, ids.size);
    }
    canon.set(only, byKey.get(key));
  }
  return { canon, cyclic };
}

/**
 * Counts how often the module names each representative: roots once more for their export, and a
 * child of a shared property run once for the run rather than once per record that uses it.
 */
function countReferences(roots, canon, sharing) {
  const counts = new Map(roots.map((root) => [root, 1]));
  const seen = new Set();
  const pending = [...roots];
  while (pending.length) {
    const node = pending.pop();
    if (seen.has(node)) continue;
    seen.add(node);
    for (const child of childrenOf(node).map((next) => canon.get(next))) {
      counts.set(child, (counts.get(child) ?? 0) + 1);
      pending.push(child);
    }
  }
  for (const [fragment, uses] of sharing.fragmentUses)
    for (const [, child] of fragment.entries) counts.set(child, counts.get(child) - (uses - 1));
  return counts;
}

/** Every representative the roots reach, each after the ones it uses, recursion aside. */
function postOrder(roots, canon) {
  const order = [];
  const visited = new Set();
  function place(node) {
    if (visited.has(node)) return;
    visited.add(node);
    for (const child of childrenOf(node)) place(canon.get(child));
    order.push(node);
  }
  for (const root of roots) place(root);
  return order;
}

/**
 * Writes properties and required lists through the sharing plan. A shared run or list is declared
 * on first use, just before the constant that needs it, so its references resolve the way that
 * constant's do.
 */
function sharedWriter(sharing, declare) {
  const uses = new Set();
  const fragmentName = (fragment, ref) => {
    uses.add('type RuleProperties');
    return declare(fragment, 's', 'RuleProperties', () => objectText(fragment.entries, ref));
  };
  return {
    objectHelpers: true,
    uses,
    properties(node, ref) {
      const parts = sharing.segmentsOf
        .get(node)
        .map((part) => (part.fragment ? fragmentName(part.fragment, ref) : objectText(part.entries, ref)));
      if (parts.length === 1) return parts[0];
      uses.add('joinProperties');
      return `/* @__PURE__ */ joinProperties(${parts.join(',')})`;
    },
    required(keys) {
      const text = JSON.stringify(keys);
      return sharing.lists.has(text) ? declare(text, 's', 'readonly string[]', () => text) : text;
    },
  };
}

/** Everything the module may import from the rule runtime, in the order Biome sorts them. */
const RUNTIME_IMPORTS = ['closedObject', 'joinProperties', 'openObject', 'type Rule', 'type RuleProperties'];

/**
 * Renders the rules module.
 *
 * @param roots - [export name, root node] pairs, in output order.
 * @param header - The module's opening doc comment text.
 */
export function emitRules(roots, header) {
  const rootNodes = roots.map(([, node]) => node);
  const { canon, cyclic } = canonicalize(components(rootNodes));
  const reps = rootNodes.map((node) => canon.get(node));
  const emitted = postOrder(reps, canon);
  const sharing = planSharing(emitted, canon);
  const counts = countReferences(reps, canon, sharing);
  const exported = new Set(reps);
  const inline = (node) => !exported.has(node) && !cyclic.has(node) && counts.get(node) === 1;
  const order = emitted.filter((node) => !inline(node));
  const position = new Map(order.map((node, index) => [node, index]));
  const name = (node) => `r${position.get(node).toString(36)}`;
  const declarations = [];
  const sharedNames = new Map();
  const declare = (shared, prefix, type, text) => {
    if (!sharedNames.has(shared)) {
      sharedNames.set(shared, `${prefix}${sharedNames.size.toString(36)}`);
      declarations.push(`const ${sharedNames.get(shared)}: ${type} = ${text()};`);
    }
    return sharedNames.get(shared);
  };
  const write = sharedWriter(sharing, declare);
  order.forEach((node, at) => {
    const ref = (child) => {
      const rep = canon.get(child);
      if (inline(rep)) return literal(rep, ref, write);
      return position.get(rep) < at ? name(rep) : `() => ${name(rep)}`;
    };
    declarations.push(`const ${name(node)}: Rule = ${literal(node, ref, write)};`);
  });
  const exports = roots.map(([exportName, node]) => `${name(canon.get(node))} as ${exportName}`);
  return [
    `/** ${header} */`,
    `import { ${RUNTIME_IMPORTS.filter((name) => name === 'type Rule' || write.uses.has(name)).join(', ')} } from '../rule';`,
    '',
    ...declarations,
    '',
    `export { ${exports.join(', ')} };`,
    '',
  ].join('\n');
}
