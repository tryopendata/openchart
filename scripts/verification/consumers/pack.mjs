/**
 * Packs staged packages with `npm pack`, which selects files and runs lifecycle
 * scripts the same way `npm publish` does, and reports what each tarball holds.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { RELEASE_PACKAGES } from './stage.mjs';

/**
 * Packs every staged release package into tarballDir.
 *
 * @returns One record per package: its directory name, package name, version,
 *   tarball path and the paths inside the tarball (relative to the package root).
 * @throws {Error} When npm pack fails or prints something other than its JSON report.
 */
export function packStagedPackages(stageRoot, tarballDir) {
  mkdirSync(tarballDir, { recursive: true });
  return RELEASE_PACKAGES.map((dir) => {
    const packageRoot = join(stageRoot, 'packages', dir);
    const run = spawnSync('npm', ['pack', '--json', '--offline', '--pack-destination', tarballDir], {
      cwd: packageRoot,
      encoding: 'utf8',
    });
    if (run.error) throw new Error(`Could not start npm pack in ${packageRoot}`, { cause: run.error });
    if (run.status !== 0) throw new Error(`npm pack exited ${run.status} in ${packageRoot}:\n${run.stderr}`);
    const [report] = parsePackReport(run.stdout, packageRoot);
    return {
      dir,
      name: report.name,
      version: report.version,
      tarball: join(tarballDir, report.filename),
      files: report.files.map((file) => file.path),
    };
  });
}

/** @throws {Error} When npm's stdout isn't the JSON array `npm pack --json` prints. */
function parsePackReport(stdout, packageRoot) {
  try {
    return JSON.parse(stdout);
  } catch (cause) {
    throw new Error(`npm pack in ${packageRoot} printed no JSON report:\n${stdout}`, { cause });
  }
}
