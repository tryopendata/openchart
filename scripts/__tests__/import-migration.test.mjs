/**
 * Behavior of the v10 import audit, driven through its CLI against throwaway projects, and of
 * the examples in docs/migrating-v10.md, audited as ordinary application code.
 */
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import approved from '../verification/api/approved-changes.json' with { type: 'json' };

const repo = fileURLToPath(new URL('../..', import.meta.url));
const auditScript = join(repo, 'scripts/audit-v10-imports.mjs');
const guide = await readFile(join(repo, 'docs/migrating-v10.md'), 'utf8');
const run = promisify(execFile);

const CORE = '@opendata-ai/openchart-core';
const ENGINE = '@opendata-ai/openchart-engine';
const LAYOUT = 'docs/migrating-v10.md#layout-metrics';
const USAGE =
  'Usage: node scripts/audit-v10-imports.mjs [--json] <file-or-directory>...\n       node scripts/audit-v10-imports.mjs --list\n';

/** Writes files into a fresh temporary directory that is removed after the test. */
async function project(t, files) {
  const dir = await mkdtemp(join(tmpdir(), 'oc-v10-imports-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  for (const [path, text] of Object.entries(files)) {
    await mkdir(dirname(join(dir, path)), { recursive: true });
    await writeFile(join(dir, path), text);
  }
  return dir;
}

/** Runs the audit CLI and returns its exit status and both output streams. */
async function audit(cwd, args) {
  try {
    const { stdout, stderr } = await run(process.execPath, [auditScript, ...args], { cwd });
    return { code: 0, stdout, stderr };
  } catch (error) {
    if (typeof error.code !== 'number') throw error;
    return { code: error.code, stdout: error.stdout, stderr: error.stderr };
  }
}

/** Runs the audit with --json and reduces each row to the fields a reader acts on. */
async function auditRows(cwd, paths = ['.']) {
  const result = await audit(cwd, ['--json', ...paths]);
  assert.equal(result.stderr, '');
  const report = JSON.parse(result.stdout);
  return {
    code: result.code,
    scanned: report.scanned,
    findings: report.findings.map((f) =>
      [f.file, f.line, f.kind, f.source, f.name, f.local, f.typeOnly].join(' '),
    ),
    review: report.review.map((r) => `${r.file} ${r.line} ${r.source}`),
  };
}

test('flags changed validation and renderer contracts for manual review without claiming removal', async (t) => {
  const dir = await project(t, {
    'calls.ts': [
      `import { validateSpec as check, registerChartRenderer as register } from '${ENGINE}';`,
      `import * as charts from '@opendata-ai/openchart-react';`,
      'const result = check(input);',
      'if (result.valid) render(result.normalized);',
      'charts.clearRenderers();',
      `export type { ValidationResult } from '${ENGINE}';`,
    ].join('\n'),
  });
  const report = await auditRows(dir);
  assert.deepEqual(report, {
    code: 1, scanned: 1, findings: [],
    review: [`calls.ts 1 ${ENGINE}`, `calls.ts 1 ${ENGINE}`, `calls.ts 5 @opendata-ai/openchart-react`, `calls.ts 6 ${ENGINE}`],
  });
});

test('reports an aliased removed import from a framework root with its local name and guide section', async (t) => {
  const dir = await project(t, {
    'src/axis.tsx':
      "import { TICK_LABEL_OFFSET as tickGap } from '@opendata-ai/openchart-react';\n",
  });
  assert.deepEqual(await audit(dir, ['src']), {
    code: 1,
    stdout:
      'src/axis.tsx:1:10  import: TICK_LABEL_OFFSET from @opendata-ai/openchart-react (as tickGap)\n' +
      `    Read positions from the compiled layout (compileChart: area, axes) or set theme.spacing. See ${LAYOUT}\n` +
      'Scanned 1 file: 1 to migrate, 0 to review. No files were changed.\n',
    stderr: '',
  });
});

test('reports only the legacy names in mixed imports and keeps the retained sizing imports', async (t) => {
  const dir = await project(t, {
    'chart.ts': [
      `import { NARROW_VIEWPORT_MAX, LABEL_GAP_DEFAULT, clarity, type ChartSpec } from '${CORE}';`,
      'import { facetMinHeight, legendGap, refreshConnector, computeArrowheadPoints,',
      `  previewConnectorOffset } from '${ENGINE}';`,
    ].join('\n'),
  });
  assert.deepEqual(await auditRows(dir), {
    code: 1,
    scanned: 1,
    findings: [
      `chart.ts 1 import ${CORE} LABEL_GAP_DEFAULT LABEL_GAP_DEFAULT false`,
      `chart.ts 2 import ${ENGINE} refreshConnector refreshConnector false`,
    ],
    review: [],
  });
});

test('passes a project that only uses supported and retained imports', async (t) => {
  const dir = await project(t, {
    'size.ts': [
      `import { NARROW_VIEWPORT_MAX, clarity, getAxisTitleOffset } from '${CORE}';`,
      `import { facetMinHeight, legendGap, computeArrowheadPoints } from '${ENGINE}';`,
      `import * as engine from '${ENGINE}';`,
      "import { renderStaticSVG } from '@opendata-ai/openchart-vanilla/static';",
      "import { cubicPath } from 'some-geo-library';",
      `export { clarity } from '${CORE}';`,
      'engine.compileChart; const options = { engine: true }; options.engine;',
    ].join('\n'),
    'Chart.vue': `<script setup lang="ts">\nimport { NARROW_VIEWPORT_MAX } from '@opendata-ai/openchart-vue';\n</script>\n`,
  });
  assert.deepEqual(await audit(dir, ['.']), {
    code: 0,
    stdout: 'Scanned 2 files: 0 to migrate, 0 to review. No files were changed.\n',
    stderr: '',
  });
});

test('resolves type-only imports, type queries and re-exports', async (t) => {
  const dir = await project(t, {
    'types.ts': [
      "import type { X_AXIS_BAND_HEIGHT } from '@opendata-ai/openchart-svelte';",
      "import { type HPAD_COMPACT_MIN as Pad } from '@opendata-ai/openchart-vue';",
      `type Gap = typeof import('${CORE}').LABEL_GAP_COMPACT;`,
      `export { cubicPath as curve } from '${ENGINE}';`,
      `export type { TICK_LINE_HEIGHT_FACTOR } from '${CORE}';`,
    ].join('\n'),
  });
  assert.deepEqual(await auditRows(dir), {
    code: 1,
    scanned: 1,
    findings: [
      'types.ts 1 import @opendata-ai/openchart-svelte X_AXIS_BAND_HEIGHT X_AXIS_BAND_HEIGHT true',
      'types.ts 2 import @opendata-ai/openchart-vue HPAD_COMPACT_MIN Pad true',
      `types.ts 3 type-query ${CORE} LABEL_GAP_COMPACT LABEL_GAP_COMPACT true`,
      `types.ts 4 re-export ${ENGINE} cubicPath curve false`,
      `types.ts 5 re-export ${CORE} TICK_LINE_HEIGHT_FACTOR TICK_LINE_HEIGHT_FACTOR true`,
    ],
    review: [],
  });
});

test('follows namespace members and flags namespace uses it cannot resolve', async (t) => {
  const dir = await project(t, {
    'map.ts': [
      `import * as engine from '${ENGINE}';`,
      'engine.flowShapeFromPath(shape); engine.compileChart(spec, size);',
      'type Path = typeof engine.cubicPath;',
      'const { refreshConnector: refresh, legendGap } = engine;',
      'register(engine);',
      'const helper = engine[name];',
    ].join('\n'),
  });
  assert.deepEqual(await auditRows(dir), {
    code: 1,
    scanned: 1,
    findings: [
      `map.ts 2 namespace ${ENGINE} flowShapeFromPath flowShapeFromPath false`,
      `map.ts 3 namespace ${ENGINE} cubicPath cubicPath true`,
      `map.ts 4 namespace ${ENGINE} refreshConnector refresh false`,
    ],
    review: [`map.ts 5 ${ENGINE}`, `map.ts 6 ${ENGINE}`],
  });
});

test('follows dynamic imports and require calls and flags the ones it cannot resolve', async (t) => {
  const dir = await project(t, {
    'lazy.mjs': [
      `const { interpolateAnnotationGeometry } = await import('${ENGINE}');`,
      `const core = await import('${CORE}');`,
      'console.log(core.TICK_LABEL_OFFSET, core.NARROW_VIEWPORT_MAX);',
      `const control = (await import('${ENGINE}')).automaticControlPoint;`,
      `import('${CORE}').then((module) => module);`,
      "export * from '@opendata-ai/openchart-vue';",
    ].join('\n'),
    'legacy.cjs': `const { cubicPath: toPath } = require('${ENGINE}');\n`,
  });
  assert.deepEqual(await auditRows(dir), {
    code: 1,
    scanned: 2,
    findings: [
      `lazy.mjs 1 dynamic ${ENGINE} interpolateAnnotationGeometry interpolateAnnotationGeometry false`,
      `lazy.mjs 3 namespace ${CORE} TICK_LABEL_OFFSET TICK_LABEL_OFFSET false`,
      `lazy.mjs 4 dynamic ${ENGINE} automaticControlPoint automaticControlPoint false`,
      `legacy.cjs 1 dynamic ${ENGINE} cubicPath toPath false`,
    ],
    review: [`lazy.mjs 5 ${CORE}`, 'lazy.mjs 6 @opendata-ai/openchart-vue'],
  });
});

test('reports every import of the internal entries', async (t) => {
  const dir = await project(t, {
    'internal.ts': [
      `import { TICK_LABEL_OFFSET } from '${CORE}/internal';`,
      `const geometry = await import('${ENGINE}/internal');`,
      `type Gap = typeof import('${CORE}/internal').LABEL_GAP_DEFAULT;`,
    ].join('\n'),
  });
  assert.deepEqual(await auditRows(dir), {
    code: 1,
    scanned: 1,
    findings: [
      `internal.ts 1 internal-entry ${CORE}/internal   false`,
      `internal.ts 2 internal-entry ${ENGINE}/internal   false`,
      `internal.ts 3 internal-entry ${CORE}/internal   false`,
    ],
    review: [],
  });
});

test('reads component script blocks at their file lines and skips dependencies and hidden folders', async (t) => {
  const removed = `import { cubicPath } from '${ENGINE}';\n`;
  const dir = await project(t, {
    // A stray backtick in template prose would swallow the script if the whole file were parsed.
    'Axis.vue': `<template><p>Press \` to open</p></template>\n\n<script setup lang="ts">\nimport { HPAD_COMPACT_MIN } from '@opendata-ai/openchart-vue';\n</script>\n`,
    'Axis.svelte': `<script context="module">\nexport const x = 1;\n</script>\n<script lang="ts">\n  import { LABEL_GAP_COMPACT } from '@opendata-ai/openchart-svelte';\n</script>\n<p>{x}</p>\n`,
    'node_modules/dep/index.js': removed,
    '.cache/build.js': removed,
    'notes.md': removed,
  });
  assert.deepEqual(await auditRows(dir), {
    code: 1,
    scanned: 2,
    findings: [
      'Axis.svelte 5 import @opendata-ai/openchart-svelte LABEL_GAP_COMPACT LABEL_GAP_COMPACT false',
      'Axis.vue 4 import @opendata-ai/openchart-vue HPAD_COMPACT_MIN HPAD_COMPACT_MIN false',
    ],
    review: [],
  });
});

test('leaves every input file and directory listing unchanged', async (t) => {
  const dir = await project(t, {
    'src/chart.ts': `import { TICK_LABEL_OFFSET, NARROW_VIEWPORT_MAX } from '${CORE}';\n`,
    'src/Chart.vue': `<script>\nimport { refreshConnector } from '${ENGINE}';\n</script>\n`,
  });
  const snapshot = async () => {
    const files = await readdir(dir, { recursive: true });
    const state = {};
    for (const file of files.sort()) {
      const info = await stat(join(dir, file));
      state[file] = info.isFile() ? [await readFile(join(dir, file), 'utf8'), info.mtimeMs] : 'dir';
    }
    return state;
  };
  const before = await snapshot();
  for (const args of [['src'], ['--json', 'src']]) assert.equal((await audit(dir, args)).code, 1);
  assert.deepEqual(await snapshot(), before);
});

test('rejects invalid usage with exit status 2 and the usage text', async (t) => {
  const dir = await project(t, { 'src/a.ts': '' });
  const cases = [
    [[], 'Pass at least one file or directory to audit.'],
    [['--fix', 'src'], 'Unknown option --fix. The audit only reads files.'],
    [['src', 'missing'], 'Path not found: missing'],
    [['--list', 'src'], '--list takes no paths.'],
  ];
  for (const [args, message] of cases)
    assert.deepEqual(
      await audit(dir, args),
      { code: 2, stdout: '', stderr: `${message}\n${USAGE}` },
      args.join(' '),
    );
});

test('the symbol map matches the approved public API removals and the guide', async (t) => {
  const dir = await project(t, {});
  const listed = await audit(dir, ['--list']);
  assert.equal(listed.code, 0);
  assert.equal(listed.stderr, '');
  const actual = Object.fromEntries(JSON.parse(listed.stdout).map((row) => [row.name, row]));
  const expected = {};
  for (const { change } of approved.changes) {
    const match = /^- @opendata-ai\/openchart-(\w+) value (\w+)/.exec(change);
    if (match) (expected[match[2]] ??= []).push(`@opendata-ai/openchart-${match[1]}`);
  }
  assert.equal(Object.keys(expected).length, 25);
  const packages = Object.fromEntries(
    Object.entries(actual).map(([name, row]) => [name, row.packages]),
  );
  const sorted = (map) =>
    Object.fromEntries(
      Object.entries(map)
        .map(([k, v]) => [k, [...v].sort()])
        .sort(),
    );
  assert.deepEqual(sorted(packages), sorted(expected));
  const headings = new Set(
    [...guide.matchAll(/^#+ (.+)$/gm)].map(([, text]) => text.toLowerCase().replaceAll(' ', '-')),
  );
  for (const row of Object.values(actual)) {
    assert.ok(guide.includes(`\`${row.name}\``), `${row.name} is missing from the guide`);
    assert.ok(headings.has(row.guide.split('#')[1]), `${row.guide} has no heading`);
    assert.doesNotMatch(row.replacement, /internal/);
  }
});

test('the TypeScript examples in the guide use only supported imports', async (t) => {
  const blocks = [...guide.matchAll(/```ts\n([\s\S]*?)```/g)].map(([, code]) => code);
  const files = Object.fromEntries(blocks.map((code, index) => [`example-${index + 1}.mts`, code]));
  const dir = await project(t, files);
  assert.deepEqual(await auditRows(dir), { code: 1, scanned: 10, findings: [], review: [`example-1.mts 2 ${ENGINE}`] });
});

test('distinguishes local names from namespace imports and handles TypeScript import assignments', async (t) => {
  const dir = await project(t, {
    'legacy.cts': [
      `import engine = require('${ENGINE}');`,
      `import * as core from '${CORE}';`,
      'function local(core: { TICK_LABEL_OFFSET: number }) { return core.TICK_LABEL_OFFSET; }',
      'const path = engine.cubicPath;',
      'const gap = core.TICK_LABEL_OFFSET;',
    ].join('\n'),
  });
  assert.deepEqual(await auditRows(dir), {
    code: 1, scanned: 1, review: [],
    findings: [
      `legacy.cts 4 namespace ${ENGINE} cubicPath cubicPath false`,
      `legacy.cts 5 namespace ${CORE} TICK_LABEL_OFFSET TICK_LABEL_OFFSET false`,
    ],
  });
});

test('flags component namespaces whose use in markup or another script cannot be verified', async (t) => {
  const dir = await project(t, {
    'Axis.svelte': '<script>import * as oc from "@opendata-ai/openchart-svelte";</script>\n{oc.TICK_LABEL_OFFSET}',
    'Axis.vue': '<script setup>import * as oc from "@opendata-ai/openchart-vue";</script>\n<template>{{ oc.LABEL_GAP_DEFAULT }}</template>',
    'Blocks.vue': `<script>import * as oc from '${CORE}';</script>\n<script setup>const gap = oc.AXIS_TITLE_GAP;</script>`,
  });
  assert.deepEqual(await auditRows(dir), {
    code: 1, scanned: 3, findings: [],
    review: [
      'Axis.svelte 1 @opendata-ai/openchart-svelte',
      'Axis.vue 1 @opendata-ai/openchart-vue',
      `Blocks.vue 1 ${CORE}`,
    ],
  });
});

test('resolves a namespace member inside JSX in a JavaScript module', async (t) => {
  const dir = await project(t, {
    'App.js': [`import * as oc from '${CORE}';`, 'export const App = () => <div>{oc.AXIS_TITLE_GAP}</div>;'].join('\n'),
  });
  assert.deepEqual(await auditRows(dir), {
    code: 1,
    scanned: 1,
    findings: [`App.js 2 namespace ${CORE} AXIS_TITLE_GAP AXIS_TITLE_GAP false`],
    review: [],
  });
});
