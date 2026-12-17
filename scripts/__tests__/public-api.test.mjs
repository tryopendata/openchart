/**
 * Public API gate: the built packages must match the committed export inventory plus the
 * approved changes. The other cases change a copy of the built core package the way a real
 * regression would and check that the gate names the change. Run after `bun run build`.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  appendFileSync,
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { checkPublicApi } from '../verification/api/check.mjs';
import { PACKAGE_NAMES } from '../verification/api/entries.mjs';
import { buildInventory } from '../verification/api/inventory.mjs';
import { readInventory, writeInventory } from '../verification/api/inventory-file.mjs';
import { formatReport } from '../verification/api/report.mjs';
import { probeRuntime } from '../verification/api/runtime.mjs';
import { createModuleScanner } from '../verification/api/static-exports.mjs';

const REPO_ROOT = join(import.meta.dirname, '..', '..');
const CORE = '@opendata-ai/openchart-core';
const NO_FINDINGS = { problems: [], unapproved: [], stale: [] };

function findings({ problems, unapproved, stale }) {
  return { problems, unapproved, stale };
}

/**
 * Lays out a consumer workspace whose node_modules links the built packages, with core
 * copied so a test can change its build output. The directory sits inside the repo so the
 * copy still resolves its own dependencies from the root node_modules.
 */
function coreWorkspace(t, changeCore) {
  const root = mkdtempSync(join(import.meta.dirname, 'public-api-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const scope = join(root, 'node_modules', '@opendata-ai');
  mkdirSync(scope, { recursive: true });
  for (const name of PACKAGE_NAMES) {
    const source = realpathSync(
      join(REPO_ROOT, 'node_modules', '@opendata-ai', `openchart-${name}`),
    );
    const target = join(scope, `openchart-${name}`);
    if (name !== 'core') {
      symlinkSync(source, target, 'dir');
      continue;
    }
    for (const part of ['package.json', 'dist', 'schema']) {
      cpSync(join(source, part), join(target, part), { recursive: true });
    }
  }
  const coreDir = join(scope, 'openchart-core');
  changeCore({
    append(relativePath, source) {
      appendFileSync(join(coreDir, relativePath), `\n${source}\n`);
    },
    edit(relativePath, from, to) {
      // tsup shares declarations between the public and renderer entries.
      if (relativePath === 'dist/*.d.ts') {
        const matches = readdirSync(join(coreDir, 'dist'))
          .filter(name => name.endsWith('.d.ts'))
          .filter(name => readFileSync(join(coreDir, 'dist', name), 'utf8').includes(from));
        assert.equal(matches.length, 1, `Expected one declaration chunk for ${from}`);
        relativePath = join('dist', matches[0]);
      }
      const file = join(coreDir, relativePath);
      const text = readFileSync(file, 'utf8');
      const occurrences = text.split(from).length - 1;
      assert.equal(occurrences, 1, `${relativePath} should contain ${JSON.stringify(from)} once`);
      writeFileSync(file, text.replace(from, to));
    },
  });
  return root;
}

function approvalsFile(t, changes) {
  const dir = mkdtempSync(join(import.meta.dirname, 'public-api-approvals-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const path = join(dir, 'approved-changes.json');
  writeFileSync(path, JSON.stringify({ changes }));
  return path;
}

// The injected faults start from the current build. Keep them independent of
// approved release changes, even when a fault removes an entire entry point.
const coreControl = buildInventory({ root: REPO_ROOT, packages: ['core'] }).inventory;

/** Checks only core, the package these cases change, against the given approvals. */
function checkCore(t, root, approvals = []) {
  const approvalsPath = approvalsFile(t, approvals);
  const inventoryPath = join(approvalsPath, '..', 'control.json');
  writeInventory(inventoryPath, coreControl);
  return checkPublicApi({ root, packages: ['core'], inventoryPath, approvalsPath });
}

const committedDigest = (key) => coreControl.declarations[key];

const DROP_FORMAT_NUMBER_JS = ['dist/index.js', '  formatNumber,\n', ''];
const DROP_FORMAT_NUMBER_DTS = ['dist/index.d.ts', ' formatNumber,', ''];
// Introduce a private helper in the fixture instead of assuming that tsup
// placed a specific unexported helper in this entry rather than a shared chunk.
const LEAK_JS = ['dist/index.js', 'export function fixtureLuminance(color) { return 0; }'];

test('the built packages match the committed inventory and approved changes', () => {
  const result = checkPublicApi({ root: REPO_ROOT });
  assert.deepEqual(findings(result), NO_FINDINGS, formatReport(result, result.texts));
});

test('a supported export removed from the build is reported as an unapproved removal', (t) => {
  const root = coreWorkspace(t, ({ edit }) => {
    edit(...DROP_FORMAT_NUMBER_JS);
    edit(...DROP_FORMAT_NUMBER_DTS);
  });
  assert.deepEqual(findings(checkCore(t, root)), {
    problems: [],
    unapproved: [`- ${CORE} value formatNumber`],
    stale: [],
  });
});

test('an internal helper leaked into the public barrel is reported as an unapproved addition', (t) => {
  const root = coreWorkspace(t, ({ append }) => {
    append(...LEAK_JS);
    append('dist/index.d.ts', 'export declare function fixtureLuminance(color: string): number;');
  });
  assert.deepEqual(findings(checkCore(t, root)), {
    problems: [],
    unapproved: [`+ ${CORE} value fixtureLuminance`],
    stale: [],
  });
});

test('a runtime export missing from the declarations is a broken entry', (t) => {
  const root = coreWorkspace(t, ({ append }) => append(...LEAK_JS));
  assert.deepEqual(findings(checkCore(t, root)), {
    problems: [
      `undeclared export: ${CORE} exports fixtureLuminance at runtime but its declarations don't`,
    ],
    unapproved: [],
    stale: [],
  });
});

test('a declared value the runtime no longer exports is a stale declaration', (t) => {
  const root = coreWorkspace(t, ({ edit }) => edit(...DROP_FORMAT_NUMBER_JS));
  assert.deepEqual(findings(checkCore(t, root)), {
    problems: [
      `stale declaration: ${CORE} declares value formatNumber but the runtime doesn't export it`,
    ],
    unapproved: [],
    stale: [],
  });
});

test('a value re-exported with export type is inventoried as a type, not a stale value', (t) => {
  const root = coreWorkspace(t, ({ edit }) => {
    edit(...DROP_FORMAT_NUMBER_JS);
    edit('dist/index.d.ts', ' formatNumber,', ' type formatNumber,');
  });
  assert.deepEqual(findings(checkCore(t, root)), {
    problems: [],
    unapproved: [`+ ${CORE} type formatNumber`, `- ${CORE} value formatNumber`],
    stale: [],
  });
});

test('an entry whose import throws is a broken entry', (t) => {
  const root = coreWorkspace(t, ({ edit }) =>
    edit(
      'dist/index.js',
      'import { format as d3Format } from "d3-format";',
      'import { format as d3Format } from "d3-formats";',
    ),
  );
  const { problems, unapproved, stale } = checkCore(t, root);
  assert.deepEqual({ unapproved, stale }, { unapproved: [], stale: [] });
  assert.equal(problems.length, 1, problems.join('\n'));
  assert.match(
    problems[0],
    /^import failed: @opendata-ai\/openchart-core: Error: Cannot find package 'd3-formats' imported from /,
  );
});

test('a changed signature is reported with the new declaration, while doc edits are not', (t) => {
  const root = coreWorkspace(t, ({ edit }) => {
    edit(
      'dist/index.d.ts',
      ' * Format a number with locale-appropriate separators.',
      ' * Formats a number.',
    );
    edit(
      'dist/index.d.ts',
      'declare function formatNumber(value: number, locale?: string): string;',
      'declare function formatNumber(value: number, locale: string): string;',
    );
  });
  const result = checkCore(t, root);
  const [change, ...others] = result.unapproved;
  assert.deepEqual(others, []);
  assert.match(
    change,
    new RegExp(
      `^~ declaration core:formatNumber ${committedDigest('core:formatNumber')} -> [0-9a-f]{12}$`,
    ),
  );
  assert.ok(
    formatReport(result, result.texts).includes(
      `  ${change}\n    now declared as:\n      function formatNumber(value: number, locale: string): string;\n`,
    ),
    formatReport(result, result.texts),
  );
});

test('an exports-map subpath whose files were never built is a broken target', (t) => {
  const root = coreWorkspace(t, ({ edit }) =>
    edit(
      'package.json',
      '"./styles.css": "./dist/styles.css",',
      '"./styles.css": "./dist/styles.css",\n    "./missing": { "types": "./dist/missing.d.ts", "import": "./dist/missing.js" },',
    ),
  );
  assert.deepEqual(findings(checkCore(t, root)), {
    problems: [
      `broken target: ${CORE}/missing "import" -> ./dist/missing.js does not exist`,
      `broken target: ${CORE}/missing "types" -> ./dist/missing.d.ts does not exist`,
    ],
    unapproved: [],
    stale: [],
  });
});

test('an exports-map target Node refuses to resolve is a broken entry', (t) => {
  const root = coreWorkspace(t, ({ edit }) =>
    edit(
      'package.json',
      '"./styles.css": "./dist/styles.css"',
      '"./styles.css": "dist/styles.css"',
    ),
  );
  const { problems, unapproved, stale } = checkCore(t, root);
  assert.deepEqual({ unapproved, stale }, { unapproved: [], stale: [] });
  assert.equal(problems.length, 1, problems.join('\n'));
  assert.match(
    problems[0],
    /^unresolved: @opendata-ai\/openchart-core\/styles\.css: Error: Invalid "exports" target "dist\/styles\.css"/,
  );
});

test('a condition that sends Node to another file than the inventoried one is a broken entry', (t) => {
  const root = coreWorkspace(t, ({ edit }) =>
    edit(
      'package.json',
      '"./styles.css": "./dist/styles.css"',
      '"./styles.css": { "node": "./dist/node.css", "default": "./dist/styles.css" }',
    ),
  );
  const { problems, unapproved, stale } = checkCore(t, root);
  assert.deepEqual(
    { unapproved, stale },
    {
      unapproved: [`~ ${CORE}/styles.css conditions: ["import"] -> ["default","node"]`],
      stale: [],
    },
  );
  assert.equal(problems.length, 1, problems.join('\n'));
  assert.match(
    problems[0],
    /^resolution mismatch: @opendata-ai\/openchart-core\/styles\.css resolves to \S+\/dist\/node\.css, not \S+\/dist\/styles\.css$/,
  );
});

test('a types target TypeScript cannot use drops the entry instead of listing every name', (t) => {
  const root = coreWorkspace(t, ({ edit }) =>
    edit('package.json', '"types": "./dist/index.d.ts"', '"types": "dist/index.d.ts"'),
  );
  const { problems, unapproved, stale } = checkCore(t, root);
  const [removed, ...dependent] = unapproved;
  assert.equal(removed, `- entry ${CORE}`);
  assert.deepEqual(stale, []);
  // Types on the missing entry are now private dependencies of the surviving
  // internal declarations. Only those declarations can change their digests.
  const internal = new Set(Object.values(coreControl.entries[`${CORE}/internal`].names).flat());
  for (const change of dependent) {
    const match = /^~ declaration core:(\w+) ([0-9a-f]{12}) -> [0-9a-f]{12}$/.exec(change);
    assert.ok(match && internal.has(match[1]), change);
    assert.equal(match[2], committedDigest(`core:${match[1]}`));
  }
  assert.equal(problems.length, 1, problems.join('\n'));
  // TypeScript skips the invalid target and keeps searching enclosing node_modules, which in
  // this nested workspace finds the repo's own core; in a consumer it finds nothing.
  assert.match(problems[0], /^types (mismatch|unresolved): @opendata-ai\/openchart-core /);
});

test('a declaration that no longer compiles is a broken entry', (t) => {
  const root = coreWorkspace(t, ({ edit }) =>
    edit(
      'dist/index.d.ts',
      'declare function formatNumber(value: number, locale?: string): string;',
      'declare function formatNumber(value: number, locale?: string): FormattedNumber;',
    ),
  );
  const { problems, unapproved, stale } = checkCore(t, root);
  assert.equal(problems.length, 1, problems.join('\n'));
  assert.match(
    problems[0],
    /^declaration error: .*openchart-core\/dist\/index\.d\.ts:\d+ Cannot find name 'FormattedNumber'\.$/,
  );
  assert.equal(unapproved.length, 1, unapproved.join('\n'));
  assert.match(unapproved[0], /^~ declaration core:formatNumber /);
  assert.deepEqual(stale, []);
});

test('a renamed stylesheet token and a narrowed schema definition are reported, schema prose is not', (t) => {
  const root = coreWorkspace(t, ({ edit }) => {
    edit('dist/styles.css', '--oc-font-mono:"J', '--oc-font-code:"J');
    edit(
      'schema/chart.schema.json',
      '"description": "Chart display mode.',
      '"description": "Display mode.',
    );
    edit(
      'schema/chart.schema.json',
      '"full",\n        "sparkline"\n      ],\n      "description": "Display',
      '"full"\n      ],\n      "description": "Display',
    );
  });
  const { problems, unapproved, stale } = checkCore(t, root);
  assert.deepEqual({ problems, stale }, { problems: [], stale: [] });
  assert.equal(unapproved.length, 3, unapproved.join('\n'));
  assert.deepEqual(unapproved.slice(0, 2), [
    `+ ${CORE}/styles.css css-token --oc-font-code`,
    `- ${CORE}/styles.css css-token --oc-font-mono`,
  ]);
  assert.match(
    unapproved[2],
    new RegExp(
      `^~ declaration core:chart\\.schema\\.json#Display ${committedDigest('core:chart.schema.json#Display')} -> [0-9a-f]{12}$`,
    ),
  );
});

test('an approval accepts exactly its change and an approval for nothing is stale', (t) => {
  const root = coreWorkspace(t, ({ edit }) => {
    edit(...DROP_FORMAT_NUMBER_JS);
    edit(...DROP_FORMAT_NUMBER_DTS);
  });
  const result = checkCore(t, root, [
    { change: `- ${CORE} value formatNumber`, reason: 'Replaced by formatRawNumber' },
    { change: `- ${CORE} value formatPercent`, reason: 'Never removed' },
    { change: '- @opendata-ai/openchart-react value Chart', reason: 'Outside this run' },
  ]);
  assert.deepEqual(findings(result), {
    problems: [],
    unapproved: [],
    stale: [`- ${CORE} value formatPercent`],
  });
});

test('an approval without a reason is refused', (t) => {
  assert.throws(
    () => checkCore(t, REPO_ROOT, [{ change: `- ${CORE} value formatNumber`, reason: ' ' }]),
    {
      message:
        /changes\[0\] \(- @opendata-ai\/openchart-core value formatNumber\) needs a "reason"$/,
    },
  );
});

test('the check command exits 1 with the change and how to approve it', (t) => {
  const root = coreWorkspace(t, ({ edit }) => {
    edit(...DROP_FORMAT_NUMBER_JS);
    edit(...DROP_FORMAT_NUMBER_DTS);
  });
  const run = () =>
    execFileSync(
      process.execPath,
      [join(REPO_ROOT, 'scripts/verification/api/cli.mjs'), 'check', '--root', root],
      {
        encoding: 'utf8',
        stdio: 'pipe',
      },
    );
  assert.throws(run, (error) => {
    assert.equal(error.status, 1);
    assert.equal(error.stdout, '');
    assert.equal(
      error.stderr,
      [
        '1 unapproved public API change:',
        `  - ${CORE} value formatNumber`,
        'To accept a change on purpose, add it to scripts/verification/api/approved-changes.json as',
        '  { "change": "<the line above>", "reason": "<why, and the replacement for a removal>" }',
        '',
      ].join('\n'),
    );
    return true;
  });
});

test('the written inventory reads back as the same full inventory', (t) => {
  const { inventory } = buildInventory({ root: REPO_ROOT });
  const dir = mkdtempSync(join(import.meta.dirname, 'public-api-write-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const path = join(dir, 'inventory.json');
  writeInventory(path, inventory);
  const { packages: _scope, ...expected } = inventory;
  assert.deepEqual(readInventory(path), expected);
});

test('reading exports from built files agrees with importing them', () => {
  const headless = [
    CORE,
    '@opendata-ai/openchart-engine',
    '@opendata-ai/openchart-vanilla',
    '@opendata-ai/openchart-vanilla/static',
    '@opendata-ai/openchart-vanilla/story',
    '@opendata-ai/openchart-react',
  ];
  const imported = probeRuntime(REPO_ROOT, [], headless);
  const scanner = createModuleScanner();
  for (const [specifier, { file, names, error }] of imported) {
    assert.equal(error, undefined, specifier);
    assert.deepEqual(scanner.exportNames(file), [...names].sort(), specifier);
  }
});

for (const [base, target] of [
  ['interface BaseChartSpec<TData extends DataRow = DataRow>', 'ChartSpec'],
  ['interface AnnotationBase', 'TextAnnotation'],
]) {
  test(`a newly required field inherited by ${target} changes its published signature`, (t) => {
    const root = coreWorkspace(t, ({ edit }) => {
      edit('dist/*.d.ts', base + ' {', base + ' { mandatoryNewField: number;');
    });
    const result = checkCore(t, root);
    assert.deepEqual(result.problems, []);
    assert.match(
      result.unapproved.join('\n'),
      new RegExp(`^~ declaration core:${target} ${committedDigest('core:' + target)} -> [0-9a-f]{12}$`, 'm'),
    );
    assert.match(result.texts.get('core:' + target), /mandatoryNewField: number;/);
  });
}

test('an unrelated export with the same name cannot hide a private base type', (t) => {
  const root = coreWorkspace(t, ({ append }) => {
    append('dist/internal.d.ts', 'export interface AnnotationBase { extra: string }');
  });
  const result = checkCore(t, root);
  assert.deepEqual(result.problems, []);
  assert.deepEqual(result.unapproved, ['+ @opendata-ai/openchart-core/internal type AnnotationBase']);
  assert.match(result.texts.get('core:TextAnnotation'), /interface AnnotationBase/);
});
