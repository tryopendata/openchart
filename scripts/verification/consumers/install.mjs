/**
 * Installs packed tarballs into a fresh consumer directory with npm's
 * node_modules layout. Third-party packages are linked from the workspace's
 * installed node_modules instead of fetched, so the check runs offline against
 * the versions the frozen lockfile pins. Nothing links back to a workspace
 * package: the consumer only reaches OpenChart through the extracted tarballs.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { mismatchedSiblingPins, thirdPartyRequirements } from './dependencies.mjs';
import { missingEntryTargets } from './packed-files.mjs';

/** The packed release can't be installed as built: a consumer would get a broken or stale package. */
export class PackedReleaseError extends Error {
  /** @param problems - One readable line per defect. */
  constructor(problems) {
    super(`Packed release cannot be installed:\n${problems.map((problem) => `  - ${problem}`).join('\n')}`);
    this.name = 'PackedReleaseError';
    this.problems = problems;
  }
}

/**
 * Extracts each tarball into consumerRoot/node_modules, checks the packed
 * manifests, then links the third-party packages they need.
 *
 * @param packed - Records from packStagedPackages.
 * @param options.optionalPeers - Also install optional peers (three, gifenc, the static PNG stack).
 * @param options.consumerPackages - Packages the consumer itself depends on, such as type packages.
 * @throws {PackedReleaseError} When a tarball lacks an entry target or pins a sibling at a
 *   version other than the one packed.
 * @throws {Error} When tar fails, or a third-party package isn't installed in the workspace.
 */
export function installPackedRelease(packed, consumerRoot, { repoRoot, optionalPeers, consumerPackages = [] }) {
  const modules = join(consumerRoot, 'node_modules');
  mkdirSync(modules, { recursive: true });
  writeFileSync(
    join(consumerRoot, 'package.json'),
    `${JSON.stringify({ name: 'openchart-packed-consumer', private: true, type: 'module' }, null, 2)}\n`,
  );
  const manifests = packed.map((record) => extractTarball(record, modules));
  const scope = manifests[0].name.slice(0, manifests[0].name.indexOf('/') + 1);
  const problems = [
    ...mismatchedSiblingPins(manifests, scope),
    ...packed.flatMap((record, index) => missingEntryTargets(manifests[index], record.files)),
  ];
  if (problems.length > 0) throw new PackedReleaseError(problems);

  const links = new Map(consumerPackages.map((name) => [name, repoRoot]));
  packed.forEach((record, index) => {
    for (const name of thirdPartyRequirements(manifests[index], scope, { optionalPeers })) {
      if (!links.has(name)) links.set(name, join(repoRoot, 'packages', record.dir));
    }
  });
  for (const [name, resolveFrom] of links) {
    const linkPath = join(modules, name);
    mkdirSync(dirname(linkPath), { recursive: true });
    symlinkSync(installedPackageDir(name, resolveFrom), linkPath, 'dir');
  }
}

/** @throws {Error} When tar can't extract the tarball. */
function extractTarball(record, modules) {
  const destination = join(modules, record.name);
  mkdirSync(destination, { recursive: true });
  const run = spawnSync('tar', ['-xzf', record.tarball, '-C', destination, '--strip-components=1'], {
    encoding: 'utf8',
  });
  if (run.error) throw new Error(`Could not start tar for ${record.tarball}`, { cause: run.error });
  if (run.status !== 0) throw new Error(`tar exited ${run.status} extracting ${record.tarball}:\n${run.stderr}`);
  return JSON.parse(readFileSync(join(destination, 'package.json'), 'utf8'));
}

/**
 * Finds a package the way Node would from `from`: the nearest node_modules/<name> above it.
 *
 * @throws {Error} When no ancestor has it installed.
 */
function installedPackageDir(name, from) {
  for (let dir = from; ; dir = dirname(dir)) {
    const candidate = join(dir, 'node_modules', name);
    if (existsSync(join(candidate, 'package.json'))) return candidate;
    if (dirname(dir) === dir) {
      throw new Error(`${name} is not installed above ${from}; run bun install --frozen-lockfile`);
    }
  }
}
