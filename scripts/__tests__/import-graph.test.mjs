/** Check import direction and cycles in throwaway workspaces that have no built packages. */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { checkImportGraph } from '../import-graph/check.mjs';

const repo = join(import.meta.dirname, '..', '..');
const command = join(repo, 'scripts/check-product-boundary.mjs');

/** A workspace with the real manifests and compiler options, holding only `sources`. */
function workspace(t, sources) {
  const root = mkdtempSync(join(tmpdir(), 'import-graph-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const copy = (path) => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    copyFileSync(join(repo, path), join(root, path));
  };
  copy('tsconfig.base.json');
  for (const name of ['core', 'engine', 'vanilla', 'react', 'vue', 'svelte']) {
    copy(`packages/${name}/package.json`);
    copy(`packages/${name}/tsconfig.json`);
    mkdirSync(join(root, 'packages', name, 'src'));
  }
  copy('packages/vanilla/src/static.ts');
  for (const [path, code] of Object.entries(sources)) {
    mkdirSync(dirname(join(root, 'packages', path)), { recursive: true });
    writeFileSync(join(root, 'packages', path), code);
  }
  return root;
}

const FRAMEWORK_ADVICE =
  '  Instead: import from @opendata-ai/openchart-core, @opendata-ai/openchart-engine, @opendata-ai/openchart-vanilla. Move code both packages need into vanilla or lower.';
const ENGINE_ADVICE =
  '  Instead: import from @opendata-ai/openchart-core. Move code both packages need into core or lower.';
const CYCLE_ADVICE =
  "  Instead: move what they share into a module that imports none of them, or use 'import type' where only types cross.";

const violations = [
  {
    name: 'an engine import of vanilla',
    sources: {
      'engine/src/chart.ts': "\nimport { createChart } from '@opendata-ai/openchart-vanilla';",
    },
    problem: [
      'package-direction: engine must not import vanilla',
      "  packages/engine/src/chart.ts:2 imports '@opendata-ai/openchart-vanilla'",
      ENGINE_ADVICE,
    ],
  },
  {
    name: 'a re-export from another framework, through a subpath',
    sources: { 'react/src/graph.tsx': "export * from '@opendata-ai/openchart-vue/graph-3d';" },
    problem: [
      'package-direction: react must not import vue',
      "  packages/react/src/graph.tsx:1 imports '@opendata-ai/openchart-vue/graph-3d'",
      FRAMEWORK_ADVICE,
    ],
  },
  {
    name: 'a type-only import of a higher package',
    sources: {
      'core/src/types.ts': "export type Layout = import('@opendata-ai/openchart-engine').Layout;",
    },
    problem: [
      'package-direction: core must not import engine',
      "  packages/core/src/types.ts:1 imports '@opendata-ai/openchart-engine' (type-only)",
      '  Instead: core imports no OpenChart package. Move this code up to the package it needs, or move what it needs into core.',
    ],
  },
  {
    name: 'a dynamic import of a higher package',
    sources: { 'engine/src/lazy.ts': "const load = () => import('@opendata-ai/openchart-react');" },
    problem: [
      'package-direction: engine must not import react',
      "  packages/engine/src/lazy.ts:1 imports '@opendata-ai/openchart-react' (dynamic)",
      ENGINE_ADVICE,
    ],
  },
  {
    name: 'a require() of a higher package',
    sources: { 'engine/src/legacy.ts': "const lib = require('@opendata-ai/openchart-vanilla');" },
    problem: [
      'package-direction: engine must not import vanilla',
      "  packages/engine/src/legacy.ts:1 imports '@opendata-ai/openchart-vanilla'",
      ENGINE_ADVICE,
    ],
  },
  {
    name: 'an import assignment of a higher package',
    sources: { 'engine/src/legacy.ts': "import lib = require('@opendata-ai/openchart-vanilla');" },
    problem: [
      'package-direction: engine must not import vanilla',
      "  packages/engine/src/legacy.ts:1 imports '@opendata-ai/openchart-vanilla'",
      ENGINE_ADVICE,
    ],
  },
  {
    name: 'production code that loads a fixture, which could hide a forbidden import',
    sources: {
      'engine/src/chart.ts': "import './__test-fixtures__/host';",
      'engine/src/__test-fixtures__/host.ts': "import '@opendata-ai/openchart-vanilla';",
    },
    problem: [
      'test-source: production code must not load a test or fixture file',
      "  packages/engine/src/chart.ts:1 imports './__test-fixtures__/host'",
      '    -> packages/engine/src/__test-fixtures__/host.ts',
      '  Instead: move what both need into a production module. The check does not read test files.',
    ],
  },
  {
    name: 'a relative path into a package the importer may use',
    sources: {
      'core/src/color.ts': 'export const ink = 1;',
      'vanilla/src/deep/paint.ts': "import { ink } from './../../../core/src/color';",
    },
    problem: [
      'package-crossing: vanilla must not reach outside packages/vanilla by path',
      "  packages/vanilla/src/deep/paint.ts:1 imports './../../../core/src/color'",
      '    -> packages/core/src/color.ts',
      "  Instead: import it from '@opendata-ai/openchart-core', which must export it.",
    ],
  },
  {
    name: 'a relative path into unbuilt output of a forbidden package',
    sources: { 'engine/src/draw.ts': "export { draw } from '../../vanilla/dist/index.js';" },
    problem: [
      'package-crossing: engine must not reach outside packages/engine by path',
      "  packages/engine/src/draw.ts:1 imports '../../vanilla/dist/index.js'",
      '    -> packages/vanilla/dist/index.js',
      ENGINE_ADVICE,
    ],
  },
  {
    name: 'a package importing itself by name',
    sources: { 'core/src/self.ts': "import { ink } from '@opendata-ai/openchart-core';" },
    problem: [
      'own-package-name: core must not import itself by package name',
      "  packages/core/src/self.ts:1 imports '@opendata-ai/openchart-core'",
      '  Instead: import the module by its relative path inside packages/core/src.',
    ],
  },
  {
    name: 'a Svelte script block, reported at its line in the component',
    sources: {
      'svelte/src/Chart.svelte': [
        '<!-- Wraps the chart. -->',
        '<script module lang="ts">',
        'export const id = 1;',
        '</script>',
        '<script lang="ts" generics="T extends Array<string>">',
        "import { Chart } from '@opendata-ai/openchart-react';",
        '</script>',
        '<Chart />',
      ].join('\n'),
    },
    problem: [
      'package-direction: svelte must not import react',
      "  packages/svelte/src/Chart.svelte:6 imports '@opendata-ai/openchart-react'",
      FRAMEWORK_ADVICE,
    ],
  },
  {
    name: 'a runtime cycle through a re-export, at its shortest',
    sources: {
      'engine/src/a.ts': "import { b } from './b';\nimport { c } from './c';",
      'engine/src/b.ts': "export * from './c';",
      'engine/src/c.ts': "import type { T } from './b';\nexport { a } from './a';",
    },
    problem: [
      'runtime-cycle: these modules import one another at startup, the shortest cycle among 3 modules',
      '  packages/engine/src/a.ts:2 ->',
      '  packages/engine/src/c.ts:2 ->',
      '  packages/engine/src/a.ts',
      CYCLE_ADVICE,
    ],
  },
  {
    name: 'a cycle kept by verbatimModuleSyntax in the svelte package',
    sources: {
      'svelte/src/a.ts': "import { type B } from './b.js';",
      'svelte/src/b.ts': "import { a } from './a.js';",
    },
    problem: [
      'runtime-cycle: these modules import one another at startup',
      '  packages/svelte/src/a.ts:1 ->',
      '  packages/svelte/src/b.ts:1 ->',
      '  packages/svelte/src/a.ts',
      CYCLE_ADVICE,
    ],
  },
];

for (const { name, sources, problem } of violations)
  test(`the import check reports ${name}`, (t) => {
    const { problems, notices } = checkImportGraph(workspace(t, sources));
    assert.deepEqual({ problems, notices }, { problems: [problem.join('\n')], notices: [] });
  });

const allowed = {
  'imports that point down the package order': {
    'engine/src/a.ts': "import { x } from '@opendata-ai/openchart-core/internal';",
    'vanilla/src/a.ts':
      "export * from '@opendata-ai/openchart-core';\nimport '@opendata-ai/openchart-engine';",
    'react/src/a.tsx': "import { x } from '@opendata-ai/openchart-vanilla/static';\n<x />;",
    'vue/src/a.ts': "import type { X } from '@opendata-ai/openchart-engine';",
    'svelte/src/A.svelte': "<script>import '@opendata-ai/openchart-core';</script>",
  },
  'type-only local cycles': {
    'engine/src/a.ts': "import type { B } from './b';\nimport { c } from './c';",
    'engine/src/b.ts': "import { a } from './a';",
    'engine/src/c.ts': "import { type A } from './a';\ntype B = import('./b').B;",
  },
  'optional peers loaded on demand': {
    'vanilla/src/gif.ts': "export const load = () => import('gifenc');",
    'vanilla/src/three.ts': "import * as THREE from 'three';",
  },
  'comments and strings that look like imports': {
    'core/src/a.ts':
      "// import '@opendata-ai/openchart-engine';\n/** import('../../vue/src/x') */\nexport const s = \"import '@opendata-ai/openchart-vue'\";",
    'svelte/src/A.svelte':
      "<!-- <script>import '@opendata-ai/openchart-vue';</script> -->\n<script>// from '@opendata-ai/openchart-react'\n</script>",
  },
  'test and fixture sources': {
    'core/src/__tests__/a.ts': "import '@opendata-ai/openchart-vanilla';",
    'core/src/__test-fixtures__/a.ts': "import '@opendata-ai/openchart-vanilla';",
    'core/src/__typechecks__/a.ts': "import '@opendata-ai/openchart-vanilla';",
    'core/src/a.test.ts': "import '@opendata-ai/openchart-vanilla';",
    'core/src/a.test-support.ts': "import '@opendata-ai/openchart-vanilla';",
    'core/src/a.bench.ts': "import '@opendata-ai/openchart-vanilla';",
  },
};

for (const [name, sources] of Object.entries(allowed))
  test(`the import check accepts ${name}`, (t) => {
    const { problems, notices } = checkImportGraph(workspace(t, sources));
    assert.deepEqual({ problems, notices }, { problems: [], notices: [] });
  });

test('a cycle that closes through import() is a notice, not a failure', (t) => {
  const { problems, notices } = checkImportGraph(
    workspace(t, {
      'vanilla/src/a.ts': "export const load = () => import('./b');",
      'vanilla/src/b.ts': "import { load } from './a';",
    }),
  );
  assert.deepEqual(problems, []);
  assert.deepEqual(notices, [
    [
      'dynamic-cycle: closes through an import(), so it loads on demand',
      '  packages/vanilla/src/a.ts:1 ->',
      '  packages/vanilla/src/b.ts:1 ->',
      '  packages/vanilla/src/a.ts',
    ].join('\n'),
  ]);
});

test('a package without an import rule stops the check', (t) => {
  assert.throws(() => checkImportGraph(workspace(t, { 'solid/src/index.ts': '' })), {
    message:
      'No import rule for packages/solid. Add it to ALLOWED in scripts/import-graph/check.mjs.',
  });
});

test('check:boundaries prints every import problem and fails without built packages', (t) => {
  const { sources, problem } = violations[0];
  const second = violations[1];
  const cwd = workspace(t, { ...sources, ...second.sources });
  const run = () => spawnSync(process.execPath, [command], { cwd, encoding: 'utf8' });
  const failed = run();
  assert.deepEqual(
    { status: failed.status, stdout: failed.stdout, stderr: failed.stderr },
    {
      status: 1,
      stdout: '',
      stderr: `${problem.join('\n')}\n\n${second.problem.join('\n')}\n`,
    },
  );
  for (const path of ['engine/src/chart.ts', 'react/src/graph.tsx']) rmSync(join(cwd, 'packages', path));
  const passed = run();
  assert.equal(passed.status, 0, passed.stderr);
});

test('this repository passes the import check', () => {
  const { problems } = checkImportGraph(repo);
  assert.deepEqual(problems, []);
});

for (const order of [
  ['geo/compile-geo-map', 'tilemap/compile-tilemap', 'playback/map-playback'],
  ['tilemap/compile-tilemap', 'geo/compile-geo-map', 'playback/map-playback'],
  ['playback/map-playback', 'tilemap/compile-tilemap', 'geo/compile-geo-map'],
])
  test(`the engine compiles both maps when a fresh process loads ${order[0]} first`, () => {
    const load = [...order, 'compile'].map((path) => `await import('./packages/engine/src/${path}');`);
    const compile = `
      const { compileGeoMap, compileTileMap } = await import('./packages/engine/src/compile');
      const size = { width: 600, height: 400 };
      const time = { field: 'year', type: 'quantitative' };
      const data = [{ id: 'CA', year: 2020, v: 1 }, { id: 'CA', year: 2021, v: 3 }];
      const value = { field: 'v', type: 'quantitative' };
      const square = [[[-120, 34], [-118, 36], [-116, 34], [-120, 34]]];
      const features = { type: 'FeatureCollection', features: [
        { type: 'Feature', id: 'CA', properties: {}, geometry: { type: 'Polygon', coordinates: square } },
      ] };
      const geo = compileGeoMap({ type: 'map', geo: { features }, data,
        encoding: { key: { field: 'id', type: 'nominal' }, color: value, time } }, size);
      const tile = compileTileMap({ type: 'tilemap', data,
        encoding: { state: { field: 'id', type: 'nominal' }, value, time } }, size);
      console.log(JSON.stringify([geo.features.map((f) => f.data.v),
        tile.tiles.filter((t) => t.hasData).map((t) => t.valueLabel.text)]));`;
    const run = spawnSync('bun', ['-e', load.join('\n') + compile], { cwd: repo, encoding: 'utf8' });
    assert.equal(run.status, 0, run.stderr);
    assert.deepEqual(JSON.parse(run.stdout), [[3], ['3']]);
  });

for (const [name, alias, target] of [
  ['another package', '#draw/*', '../vanilla/src/*'],
  ['a component of another package', '#chart', '../vue/src/Chart.vue'],
  ['another package under an allowed name', '@opendata-ai/openchart-core', '../vue/src/index.ts'],
])
  test(`refuses a tsconfig alias into ${name}`, (t) => {
    const root = workspace(t, {
      'engine/tsconfig.json': JSON.stringify({
        extends: '../../tsconfig.base.json',
        compilerOptions: { paths: { [alias]: [target] } },
      }),
    });
    assert.throws(() => checkImportGraph(root), {
      message: `${join(root, 'packages/engine/tsconfig.json')} maps '${alias}' to '${target}', outside the package. Remove the alias and import the sibling package by name.`,
    });
  });

test('accepts a tsconfig alias inside the package', (t) => {
  const root = workspace(t, {
    'engine/tsconfig.json': JSON.stringify({
      extends: '../../tsconfig.base.json',
      compilerOptions: { paths: { '#data/*': ['./src/data/*'] } },
    }),
    'engine/src/data/rows.ts': 'export const rows = 1;',
    'engine/src/chart.ts': "import { rows } from '#data/rows';",
  });
  assert.deepEqual(checkImportGraph(root).problems, []);
});
