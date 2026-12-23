/** Packs the built release and installs it, with the mixed app and its Vite, outside the repository. */
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { installPackedRelease } from '../install.mjs';
import { packStagedPackages } from '../pack.mjs';
import { rewriteForRelease, stagePackages } from '../stage.mjs';

const FIXTURE = join(import.meta.dirname, '../fixtures/mixed-app');

/**
 * Needs `bun run build` first. Call `remove` when done.
 *
 * @throws {PackedReleaseError} When the tarballs can't be installed as built.
 * @throws {Error} When packing or the app's own install fails.
 */
export function installMixedConsumer(repoRoot) {
  const work = realpathSync(mkdtempSync(join(tmpdir(), 'openchart-mixed-')));
  const remove = () => rmSync(work, { recursive: true, force: true });
  try {
    const [stage, consumerRoot, toolsRoot] = ['stage', 'consumer', 'tools'].map((name) => join(work, name));
    mkdirSync(toolsRoot);
    stagePackages(repoRoot, stage);
    rewriteForRelease(stage, join(repoRoot, '.github/workflows/release.yml'));
    const packed = packStagedPackages(stage, join(work, 'tarballs'));
    installPackedRelease(packed, consumerRoot, { repoRoot, optionalPeers: true });
    installMixedApp(consumerRoot, toolsRoot);
    return { consumerRoot, toolsRoot, remove };
  } catch (error) {
    remove();
    throw error;
  }
}

/**
 * Copies the app into a consumer that already holds the packed release and installs its Vite.
 *
 * @throws {Error} When the frozen install fails, for example offline with a cold Bun cache.
 */
function installMixedApp(consumerRoot, toolsRoot) {
  cpSync(join(FIXTURE, 'src'), join(consumerRoot, 'src'), { recursive: true });
  cpSync(join(FIXTURE, 'page.html'), join(consumerRoot, 'page.html'));
  // The tools sit outside the consumer, so Vite's dependencies can't satisfy a missing one of ours.
  for (const file of ['package.json', 'bun.lock']) cpSync(join(FIXTURE, file), join(toolsRoot, file));
  const run = spawnSync('bun', ['install', '--frozen-lockfile'], { cwd: toolsRoot, encoding: 'utf8' });
  if (run.error) throw new Error('Could not start bun for the mixed consumer', { cause: run.error });
  if (run.status !== 0) throw new Error(`Installing the mixed consumer's Vite exited ${run.status}:\n${run.stderr}`);
}
