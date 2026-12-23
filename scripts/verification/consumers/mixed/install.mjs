/** Packs the built release and installs it, with the mixed app and its Vite, outside the repository. */
import { mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { installPackedRelease } from '../install.mjs';
import { packStagedPackages } from '../pack.mjs';
import { rewriteForRelease, stagePackages } from '../stage.mjs';
import { installMixedApp } from './build.mjs';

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
