/** Check source imports without touching the workspace packages. */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';

const command = join(import.meta.dirname, '..', 'check-product-boundary.mjs');

function workspace(t) {
  const root = mkdtempSync(join(tmpdir(), 'renderer-boundaries-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const name of ['core', 'engine', 'vanilla', 'react', 'vue', 'svelte']) {
    const path = join('packages', name, 'package.json');
    mkdirSync(join(root, dirname(path), 'src'), { recursive: true });
    copyFileSync(path, join(root, path));
  }
  copyFileSync('packages/vanilla/src/static.ts', join(root, 'packages/vanilla/src/static.ts'));
  return root;
}

test('only sibling renderer code can use the internal entries', t => {
  const cwd = workspace(t);
  const check = () => spawnSync(process.execPath, [command], { cwd, encoding: 'utf8' });
  const core = "import { TICK_LABEL_OFFSET } from '@opendata-ai/openchart-core/internal';";
  const engine = "export * from '@opendata-ai/openchart-engine/internal';";
  writeFileSync(join(cwd, 'packages/engine/src/chart.ts'), core);
  writeFileSync(join(cwd, 'packages/vanilla/src/chart.ts'), engine);
  const clean = check();
  assert.equal(clean.status, 0, clean.stderr);
  for (const [file, code] of [
    ['react/src/Axis.tsx', core],
    ['vue/src/Chart.ts', engine],
    ['svelte/src/Chart.svelte', `<script>${core}</script>`],
    ['core/src/metrics.ts', "const methods = import('@opendata-ai/openchart-engine/internal')"],
  ]) {
    const target = join(cwd, 'packages', file);
    writeFileSync(target, code);
    const failure = check();
    assert.equal(failure.status, 1, file);
    assert.ok(failure.stderr.includes('Internal renderer import in packages/' + file), failure.stderr);
    rmSync(target);
  }
});
