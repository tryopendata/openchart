/**
 * Writes rule nodes as a TypeScript module of plain constants. Structurally identical nodes become
 * one constant, nodes used once are inlined into their parent, and a reference that reaches a
 * constant before its declaration (recursion) becomes a thunk. Every constant is a pure literal,
 * so a bundler keeps only what the imported roots reach.
 */
import { childrenOf } from './graph.mjs';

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

function fieldText(node, field, ref) {
  const value = node[field];
  if (CHILD_FIELDS.has(field)) return ref(value);
  if (CHILD_LISTS.has(field)) return `[${value.map(ref).join(',')}]`;
  if (field === 'p') return objectText(value, ref);
  if (field === 'd') return objectText(value, (keys) => JSON.stringify(keys));
  if (field === 're') return regexLiteral(value);
  return JSON.stringify(value);
}

function literal(node, ref) {
  const parts = FIELDS.filter((field) => node[field] !== undefined).map(
    (field) => `${field}:${fieldText(node, field, ref)}`,
  );
  return `{${parts.join(',')}}`;
}

function objectText(record, valueText) {
  const entries = Object.entries(record).map(([key, value]) => `${propertyKey(key)}:${valueText(value)}`);
  return `{${entries.join(',')}}`;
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

/** Counts references to each representative; roots count once more for their export. */
function countReferences(roots, canon) {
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
  return counts;
}

/** Orders the constants so each follows the ones it uses, recursion aside. */
function declarationOrder(roots, canon, inline) {
  const order = [];
  const visited = new Set();
  function place(node) {
    if (visited.has(node)) return;
    visited.add(node);
    for (const child of childrenOf(node)) place(canon.get(child));
    if (!inline(node)) order.push(node);
  }
  for (const root of roots) place(root);
  return order;
}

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
  const counts = countReferences(reps, canon);
  const exported = new Set(reps);
  const inline = (node) => !exported.has(node) && !cyclic.has(node) && counts.get(node) === 1;
  const order = declarationOrder(reps, canon, inline);
  const position = new Map(order.map((node, index) => [node, index]));
  const name = (node) => `r${position.get(node).toString(36)}`;
  const declarations = order.map((node, at) => {
    const ref = (child) => {
      const rep = canon.get(child);
      if (inline(rep)) return literal(rep, ref);
      return position.get(rep) < at ? name(rep) : `() => ${name(rep)}`;
    };
    return `const ${name(node)}: Rule = ${literal(node, ref)};`;
  });
  const exports = roots.map(([exportName, node]) => `${name(canon.get(node))} as ${exportName}`);
  return [
    `/** ${header} */`,
    "import type { Rule } from '../rule';",
    '',
    ...declarations,
    '',
    `export { ${exports.join(', ')} };`,
    '',
  ].join('\n');
}
