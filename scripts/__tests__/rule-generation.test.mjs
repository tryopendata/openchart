/** The authored rule generator: drift, refused keywords, Ajv agreement and per-family bundle cost. */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';
import Ajv from 'ajv';
import { build } from 'esbuild';
import { UnsupportedSchemaError } from '../authored-rules/refs.mjs';
import { emitRules } from '../authored-rules/emit.mjs';
import { compileFamilies, RULES_PATH, renderAuthoredRules } from '../authored-rules/render.mjs';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const authoredDir = join(repoRoot, 'packages/engine/src/compiler/authored');
const scratch = mkdtempSync(join(tmpdir(), 'authored-rules-'));
after(() => rmSync(scratch, { recursive: true, force: true }));

describe('generated module', () => {
  test('matches a fresh generation from the committed schemas', () => {
    const committed = readFileSync(join(repoRoot, RULES_PATH), 'utf8');
    assert.equal(renderAuthoredRules(repoRoot), committed);
  });

  test('--check exits cleanly while the module is current', () => {
    const run = spawnSync(process.execPath, ['scripts/generate-authored-rules.mjs', '--check'], {
      cwd: repoRoot,
      encoding: 'utf8',
    });
    assert.deepEqual(
      { status: run.status, stdout: run.stdout, stderr: run.stderr },
      { status: 0, stdout: 'Authored rules are up to date.\n', stderr: '' },
    );
  });
});

const CHILD_FIELDS = new Set(['a', 'i', 'no', 'f', 'y', 'z']);
const CHILD_LISTS = new Set(['u', 'o', 'one', 'all']);

// Walks a built rule beside the compiled node it came from, thunks resolved and each pair visited
// once, so recursion ends. Property and required-key order count; so does every absent field.
function assertSameRule(built, compiled, at, visited = new Map()) {
  const rule = typeof built === 'function' ? built() : built;
  if (visited.get(compiled)?.has(rule)) return;
  visited.set(compiled, (visited.get(compiled) ?? new Set()).add(rule));
  assert.deepEqual(Object.keys(rule).sort(), Object.keys(compiled).sort(), at);
  for (const [field, want] of Object.entries(compiled)) {
    const got = rule[field];
    if (CHILD_FIELDS.has(field)) assertSameRule(got, want, `${at}/${field}`, visited);
    else if (CHILD_LISTS.has(field)) {
      assert.equal(got.length, want.length, `${at}/${field}`);
      want.forEach((item, index) => assertSameRule(got[index], item, `${at}/${field}/${index}`, visited));
    } else if (field === 'p') {
      assert.deepEqual(Object.keys(got), Object.keys(want), `${at}/p`);
      for (const key of Object.keys(want)) assertSameRule(got[key], want[key], `${at}/p/${key}`, visited);
    } else if (field === 're') assert.equal(String(got), String(new RegExp(want, 'u')), `${at}/re`);
    else assert.deepEqual(got, want, `${at}/${field}`);
  }
}

describe('committed module', async () => {
  const read = (file) =>
    JSON.parse(readFileSync(join(repoRoot, 'packages/core/schema', `${file}.schema.json`), 'utf8'));
  const compiled = compileFamilies({ vizspec: read('vizspec'), sequence: read('sequence') });
  const result = await build({
    stdin: {
      contents: `export * as rules from ${JSON.stringify(join(repoRoot, RULES_PATH))};`,
      resolveDir: repoRoot,
      loader: 'ts',
    },
    bundle: true,
    format: 'esm',
    platform: 'neutral',
    outfile: join(scratch, 'committed-rules.mjs'),
  });
  assert.deepEqual(result.errors, []);
  const { rules } = await import(pathToFileURL(join(scratch, 'committed-rules.mjs')).href);

  test('builds every rule the published schemas compile to, in the same property order', () => {
    for (const [name, root] of compiled) assertSameRule(rules[name], root, name);
  });
});

const doc = (definitions) => ({ definitions: { Root: { $ref: '#/definitions/Leaf' }, ...definitions } });
const compileRoot = (schema) => compileFamilies({ s: schema }, [['root', 's', 'Root']]);

describe('schemas the runtime cannot enforce', () => {
  for (const [problem, leaf, message] of [
    ['patternProperties', { type: 'object', patternProperties: {} }, 'keyword "patternProperties"'],
    ['propertyNames', { propertyNames: { type: 'string' } }, 'keyword "propertyNames"'],
    ['additionalItems', { items: [{}], additionalItems: false }, 'keyword "additionalItems"'],
    ['exclusiveMinimum', { exclusiveMinimum: 0 }, 'keyword "exclusiveMinimum"'],
    ['format', { type: 'string', format: 'date' }, 'keyword "format"'],
    ['an object const', { const: { a: 1 } }, 'const and enum values must be primitives'],
    ['a schema dependency', { dependencies: { a: { required: ['b'] } } }, 'schema dependency "a"'],
    ['a remote $ref', { $ref: 'other.json#/definitions/X' }, 'non-local $ref'],
    ['a missing $ref', { $ref: '#/definitions/Nope' }, 'unresolvable $ref "#/definitions/Nope"'],
    ['keywords beside $ref', { $ref: '#/definitions/Root', type: 'object' }, 'keywords beside $ref'],
    ['a boolean false schema', { properties: { a: false } }, 'boolean false or non-object schema'],
    ['an unknown type', { type: 'date' }, 'type "date"'],
  ]) {
    test(`refuses ${problem}`, () => {
      assert.throws(
        () => compileRoot(doc({ Leaf: leaf })),
        (error) => error instanceof UnsupportedSchemaError && error.message.includes(message),
      );
    });
  }

  test('refuses recursion that never reads deeper into the value', () => {
    const schema = doc({ Leaf: { anyOf: [{ type: 'string' }, { allOf: [{ $ref: '#/definitions/Leaf' }] }] } });
    assert.throws(() => compileRoot(schema), /recursive reference that never reads deeper/);
  });

  test('names the pointer of the refused node', () => {
    const schema = doc({ Leaf: { properties: { 'a/b': { format: 'uri' } } } });
    assert.throws(() => compileRoot(schema), /at \/definitions\/Leaf\/properties\/a~1b: keyword "format"/);
  });
});

const PAINT = {
  fill: { type: 'string' },
  stroke: { type: 'string' },
  opacity: { type: 'number', minimum: 0, maximum: 1 },
};

// A grammar using every supported keyword, with references spelled raw, percent-encoded and with
// escaped `/` and `~`.
const SYNTHETIC = {
  definitions: {
    'Doc<Root>': {
      type: 'object',
      additionalProperties: false,
      required: ['kind'],
      properties: {
        kind: { type: 'string', const: 'doc' },
        point: {
          type: 'array',
          items: [{ type: 'number' }, { type: 'string', pattern: '\\S' }],
          minItems: 2,
          maxItems: 3,
        },
        tree: { $ref: '#/definitions/Tree' },
        styles: { type: 'object', additionalProperties: { $ref: '#/definitions/a~1b~0c' } },
        rows: { type: 'array', items: { type: 'object', additionalProperties: {} } },
        shape: { anyOf: [{ $ref: '#/definitions/Box<Circle>' }, { $ref: '#/definitions/Square' }] },
        again: { $ref: '#/definitions/Box%3CCircle%3E' },
        base: {
          allOf: [
            {
              type: 'object',
              additionalProperties: false,
              properties: { a: { type: 'integer', minimum: 0, maximum: 9 }, b: {} },
            },
            { properties: { b: { type: 'string', enum: ['x', 'y'] } } },
          ],
        },
        pick: {
          type: 'object',
          properties: { x: { type: 'number' }, y: { type: 'number' } },
          oneOf: [{ required: ['x'] }, { required: ['y'] }],
        },
        range: {
          type: 'object',
          properties: { from: { type: 'number' }, to: { type: 'number' } },
          dependencies: { from: ['to'] },
        },
        mode: {
          type: 'object',
          properties: { style: { enum: ['none', 'fade'] }, ms: { type: 'integer' } },
          if: { properties: { style: { const: 'none' } } },
          then: { properties: { ms: { const: 0 } } },
          else: { properties: { ms: { minimum: 1 } } },
        },
        id: { type: 'string', not: { const: 'reserved' } },
        link: { type: 'string', pattern: '^https?://[^/]+/?$' },
        marks: {
          type: 'array',
          items: { anyOf: [{ $ref: '#/definitions/Dot' }, { $ref: '#/definitions/Bar' }] },
        },
      },
    },
    'a/b~c': { type: 'object', additionalProperties: false, properties: { color: { type: 'string' } } },
    Tree: {
      type: 'object',
      additionalProperties: false,
      properties: {
        label: { type: 'string' },
        children: { type: 'array', items: { $ref: '#/definitions/Tree' } },
      },
    },
    'Box<Circle>': {
      type: 'object',
      additionalProperties: false,
      required: ['type', 'r'],
      properties: { type: { type: 'string', const: 'circle' }, r: { type: 'number' } },
    },
    Square: {
      type: 'object',
      additionalProperties: false,
      required: ['type', 'side'],
      properties: { type: { type: 'string', const: 'square' }, side: { type: 'number' } },
    },
    // Two marks listing the same run of paint properties in the same order, one at its end and
    // one between other properties.
    Dot: {
      type: 'object',
      additionalProperties: false,
      required: ['kind'],
      properties: { kind: { const: 'dot' }, radius: { type: 'number' }, ...PAINT },
    },
    Bar: {
      type: 'object',
      additionalProperties: false,
      required: ['kind'],
      properties: {
        kind: { const: 'bar' },
        width: { type: 'number' },
        ...PAINT,
        title: { type: 'string' },
      },
    },
  },
};

// The emitted module imports its helpers from `../rule`, so it is written one folder below a
// re-export of the real rule runtime.
async function bundleChecker(families) {
  mkdirSync(join(scratch, 'generated'), { recursive: true });
  writeFileSync(join(scratch, 'rule.ts'), `export * from ${JSON.stringify(join(authoredDir, 'rule.ts'))};`);
  const rulesFile = join(scratch, 'generated', `rules-${families.map(([name]) => name).join('-')}.ts`);
  writeFileSync(rulesFile, emitRules(families, 'Synthetic rules for tests.'));
  const entry = `export { checkAuthored } from ${JSON.stringify(join(authoredDir, 'check.ts'))};
export * as rules from ${JSON.stringify(rulesFile)};`;
  const outfile = join(scratch, `${families[0][0]}.mjs`);
  await build({
    stdin: { contents: entry, resolveDir: repoRoot, loader: 'ts' },
    bundle: true,
    format: 'esm',
    platform: 'neutral',
    mainFields: ['module', 'main'],
    outfile,
  });
  return import(pathToFileURL(outfile).href);
}

describe('rules generated from a synthetic grammar', async () => {
  const families = compileFamilies({ s: SYNTHETIC }, [['doc', 's', 'Doc<Root>']]);
  const { checkAuthored, rules } = await bundleChecker(families);
  const check = (value) => checkAuthored(rules.doc, value);
  const accepts = new Ajv({ strict: false }).compile({
    $ref: '#/definitions/Doc%3CRoot%3E',
    definitions: SYNTHETIC.definitions,
  });
  const valid = {
    kind: 'doc',
    point: [1, 'a'],
    tree: { label: 'root', children: [{ label: 'leaf', children: [] }] },
    styles: { 'k/1': { color: 'red' } },
    rows: [{ anything: { deep: [1] }, 'bad~/key': 1 }],
    shape: { type: 'circle', r: 1 },
    again: { type: 'circle', r: 2 },
    base: { a: 1, b: 'x' },
    pick: { x: 1 },
    range: { from: 1, to: 2 },
    mode: { style: 'none', ms: 0 },
    id: 'free',
    link: 'https://example.com/',
    marks: [
      { kind: 'dot', radius: 1, fill: 'red', stroke: 'blue', opacity: 0.5 },
      { kind: 'bar', width: 2, fill: 'red', opacity: 1, title: 'b' },
    ],
  };
  const brief = (report) => ({
    errors: report.errors.map(({ code, path }) => ({ code, path })),
    unknownPaths: report.unknownPaths,
  });

  test('accepts the complete document', () => {
    assert.equal(accepts(valid), true);
    assert.deepEqual(check(valid), { errors: [], unknownPaths: [] });
  });

  // [field, value, errors as code@path, unknown paths]
  const CASES = [
    ['point', [1, 'a', { open: true }], [], []],
    ['point', [1, ' '], ['INVALID_VALUE@/point/1'], []],
    ['point', [1], ['INVALID_VALUE@/point'], []],
    ['point', [1, 'a', 3, 4], ['INVALID_VALUE@/point'], []],
    ['point', ['a', 'b'], ['INVALID_TYPE@/point/0'], []],
    ['tree', { children: [{ labl: 'x' }] }, ['INVALID_VALUE@/tree/children/0/labl'], ['/tree/children/0/labl']],
    ['styles', { 'k/1': { colour: 'red' } }, ['INVALID_VALUE@/styles/k~11/colour'], ['/styles/k~11/colour']],
    ['styles', { k: 5 }, ['INVALID_TYPE@/styles/k'], []],
    ['rows', [5], ['INVALID_TYPE@/rows/0'], []],
    ['shape', { type: 'sqare', side: 1 }, ['INVALID_VALUE@/shape/type'], []],
    ['shape', { type: 'square', side: 1, extra: 1 }, ['INVALID_VALUE@/shape/extra'], ['/shape/extra']],
    ['shape', { type: 'square' }, ['MISSING_FIELD@/shape/side'], []],
    ['shape', null, ['INVALID_TYPE@/shape'], []],
    ['again', { type: 'circle', r: 1, z: 0 }, ['INVALID_VALUE@/again/z'], ['/again/z']],
    ['base', { a: 10 }, ['INVALID_VALUE@/base/a'], []],
    ['base', { a: 1.5 }, ['INVALID_TYPE@/base/a'], []],
    ['base', { b: 'z' }, ['INVALID_VALUE@/base/b'], []],
    ['base', { c: 1 }, ['INVALID_VALUE@/base/c'], ['/base/c']],
    ['pick', { x: 1, y: 2 }, ['INVALID_VALUE@/pick'], []],
    ['pick', {}, ['MISSING_FIELD@/pick/x'], []],
    ['range', { from: 1 }, ['MISSING_FIELD@/range/to'], []],
    ['range', { to: 1 }, [], []],
    ['mode', { style: 'none', ms: 5 }, ['INVALID_VALUE@/mode/ms'], []],
    ['mode', { style: 'fade', ms: 0 }, ['INVALID_VALUE@/mode/ms'], []],
    ['mode', { style: 'fade', ms: 3 }, [], []],
    ['id', 'reserved', ['INVALID_VALUE@/id'], []],
    ['kind', 'dog', ['INVALID_VALUE@/kind'], []],
    ['link', 'https://example.com/a', ['INVALID_VALUE@/link'], []],
    ['marks', [{ kind: 'bar', opacity: 2 }], ['INVALID_VALUE@/marks/0/opacity'], []],
    ['marks', [{ kind: 'bar', fill: 'red', title: 5 }], ['INVALID_TYPE@/marks/0/title'], []],
    ['marks', [{ kind: 'bar', strok: 'red' }], ['INVALID_VALUE@/marks/0/strok'], ['/marks/0/strok']],
  ];
  for (const [field, value, errors, unknownPaths] of CASES) {
    test(`${field} ${JSON.stringify(value)} agrees with Ajv`, () => {
      const document = { ...valid, [field]: value };
      const report = check(document);
      assert.equal(report.errors.length === 0, accepts(document));
      assert.deepEqual(brief(report), {
        errors: errors.map((entry) => {
          const [code, path] = entry.split('@');
          return { code, path };
        }),
        unknownPaths,
      });
    });
  }

  test('reports a cyclic recursive value without recursing forever', () => {
    const tree = { label: 'loop', children: [] };
    tree.children.push(tree);
    const report = check({ ...valid, tree });
    assert.deepEqual(brief(report).errors, [{ code: 'INVALID_VALUE', path: '/tree/children/0' }]);
    assert.equal(report.errors[0].message, 'Circular reference at /tree/children/0');
  });

  test('rejects nonfinite numbers, which JSON cannot carry', () => {
    for (const x of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])
      assert.deepEqual(brief(check({ ...valid, pick: { x } })).errors, [
        { code: 'INVALID_TYPE', path: '/pick/x' },
      ]);
  });

  test('suggests the nearest discriminator and the nearest field', () => {
    const shape = check({ ...valid, shape: { type: 'sqare', side: 1 } }).errors[0];
    assert.match(shape.suggestion, /Did you mean "square"\?/);
    const field = check({ ...valid, styles: { k: { colr: 'red' } } }).errors[0];
    assert.equal(field.message, 'Unknown field "colr" at /styles/k');
    assert.match(field.suggestion, /Did you mean "color"\?/);
  });
});

// Ajv treats a declared `__proto__` property as undeclared, so this grammar is checked on its own.
describe('a __proto__ property inside a shared run', async () => {
  const run = { fill: { type: 'string' }, ['__proto__']: { type: 'string' } };
  const closed = (kind, extra) => ({
    type: 'object',
    additionalProperties: false,
    properties: { kind: { const: kind }, ...run, ...extra },
  });
  const grammar = {
    definitions: {
      Root: {
        type: 'object',
        properties: { a: closed('a', {}), b: closed('b', { tail: { type: 'number' } }) },
      },
    },
  };
  const families = compileFamilies({ p: grammar }, [['proto', 'p', 'Root']]);
  const { checkAuthored, rules } = await bundleChecker(families);
  const errors = (value) =>
    checkAuthored(rules.proto, value).errors.map(({ code, path }) => `${code}@${path}`);

  test('is declared once in the shared run', () => {
    const source = emitRules(families, 'x');
    assert.equal(source.split('["__proto__"]:').length - 1, 1, source);
  });

  test('stays a declared property of every record that uses the run', () => {
    const own = JSON.parse('{"a":{"kind":"a","__proto__":"x"},"b":{"kind":"b","__proto__":"y","tail":1}}');
    assert.deepEqual(errors(own), []);
    const wrong = JSON.parse('{"a":{"kind":"a","__proto__":5},"b":{"kind":"b","__proto__":6}}');
    assert.deepEqual(errors(wrong), ['INVALID_TYPE@/a/__proto__', 'INVALID_TYPE@/b/__proto__']);
  });
});

describe('emitted constants', () => {
  test('share one constant for a definition reached by both reference spellings', () => {
    const [[, root]] = compileFamilies({ s: SYNTHETIC }, [['doc', 's', 'Doc<Root>']]);
    assert.equal(root.p.shape.o[0], root.p.again);
  });

  test('declare a run of properties several records list once', () => {
    const source = emitRules(compileFamilies({ s: SYNTHETIC }, [['doc', 's', 'Doc<Root>']]), 'x');
    assert.equal(source.split('stroke:').length - 1, 1, source);
  });

  test('declare each recursive rule once and reach it through a thunk', () => {
    const source = emitRules(compileFamilies({ s: SYNTHETIC }, [['doc', 's', 'Doc<Root>']]), 'x');
    const [tree, ...copies] = source.split('\n').filter((line) => line.includes('label:'));
    assert.deepEqual(copies, []);
    const name = tree.match(/^const (r\w+): Rule/)[1];
    assert.ok(source.includes(`i:() => ${name}}`), source);
  });
});

describe('bundle cost per family', async () => {
  const index = join(authoredDir, 'index.ts');
  async function measure(names, from = index) {
    const result = await build({
      stdin: { contents: `export { ${names} } from ${JSON.stringify(from)};`, resolveDir: repoRoot, loader: 'ts' },
      bundle: true,
      minify: true,
      format: 'esm',
      platform: 'neutral',
      mainFields: ['module', 'main'],
      write: false,
    });
    const code = result.outputFiles[0].text;
    return { code, minified: code.length, gzip: gzipSync(code).length };
  }
  const all = await measure(
    'checkBarList, checkChart, checkGraph, checkLayer, checkMap, checkRace, checkSankey, checkSequence, checkTable, checkTileMap',
  );

  // Every import pays for the checker itself; the share compared is the rules on top of it.
  const checker = await measure('checkAuthored', join(authoredDir, 'check.ts'));

  for (const name of ['checkTable', 'checkTileMap', 'checkSequence']) {
    test(`${name} alone carries no chart rules`, async (t) => {
      const one = await measure(name);
      t.diagnostic(`${name}: ${one.minified} B min, ${one.gzip} B gzip; all ten: ${all.minified} B min, ${all.gzip} B gzip; checker alone: ${checker.minified} B min`);
      assert.equal(one.code.includes('errorbar'), false);
      assert.ok(all.code.includes('errorbar'));
      const rules = one.minified - checker.minified;
      const allRules = all.minified - checker.minified;
      assert.ok(rules < allRules * 0.35, `${rules} vs ${allRules} bytes of rules`);
    });
  }
});
