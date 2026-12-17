/**
 * Expands each package's `exports` map into the public entry points the inventory covers.
 *
 * Packages are read from `<root>/node_modules/@opendata-ai/openchart-<name>`, the path a
 * consumer resolves, so a test workspace can point any package at a modified copy.
 */
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';

/** The six published packages, in build order. */
export const PACKAGE_NAMES = ['core', 'engine', 'vanilla', 'react', 'vue', 'svelte'];

const SCOPE = '@opendata-ai';

/** Export-map conditions whose targets the inventory checks, in the order they are reported. */
const CHECKED_CONDITIONS = ['types', 'svelte', 'import', 'default'];

/**
 * Returns the npm name of a package from its short name.
 *
 * @param shortName - One of PACKAGE_NAMES, such as `core`.
 */
export function packageId(shortName) {
  return `${SCOPE}/openchart-${shortName}`;
}

/**
 * Reads the manifest and real directory of each requested package.
 *
 * @throws {Error} When a package isn't installed under the root or its manifest can't be parsed.
 */
export function readPackages(root, shortNames) {
  return shortNames.map((shortName) => {
    const linkPath = join(root, 'node_modules', SCOPE, `openchart-${shortName}`);
    if (!existsSync(linkPath)) {
      throw new Error(`${packageId(shortName)} is not installed at ${linkPath}; run bun install`);
    }
    const dir = realpathSync(linkPath);
    const manifestPath = join(dir, 'package.json');
    let manifest;
    try {
      manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
    } catch (cause) {
      throw new Error(`Cannot read ${manifestPath}`, { cause });
    }
    return { shortName, dir, manifest };
  });
}

/**
 * Classifies an entry by what its export targets are.
 * A target with declarations is a module; a bare `.css` or `.json` target is an asset;
 * a bare JavaScript target, such as a worker, is a script.
 */
function entryKind(targets) {
  if (targets.types) return 'module';
  const runtimeTarget = targets.import ?? targets.default ?? '';
  if (runtimeTarget.endsWith('.css')) return 'stylesheet';
  if (runtimeTarget.endsWith('.json')) return 'schema';
  return 'script';
}

/** Normalizes an export-map value (a string or a conditions object) into condition targets. */
function conditionTargets(value) {
  if (typeof value === 'string') return { import: value };
  return Object.fromEntries(
    Object.entries(value).filter(([, target]) => typeof target === 'string'),
  );
}

/**
 * Returns the runtime file a package's exports map gives an import of `subpath`, relative to
 * the package directory, or null when the map doesn't export it.
 */
export function runtimeTargetOf(manifest, subpath) {
  const value = manifest.exports?.[subpath];
  if (value === undefined) return null;
  const targets = conditionTargets(value);
  return targets.import ?? targets.default ?? null;
}

/**
 * Expands every package's exports map into entry records.
 * Each record names the bare specifier a consumer imports, its kind, the conditions the map
 * declares, and absolute paths for the declaration and runtime targets.
 */
export function expandEntries(packages) {
  const entries = [];
  for (const { shortName, dir, manifest } of packages) {
    for (const [subpath, value] of Object.entries(manifest.exports ?? {})) {
      const targets = conditionTargets(value);
      const specifier = subpath === '.' ? manifest.name : `${manifest.name}${subpath.slice(1)}`;
      const runtimeTarget = targets.import ?? targets.default;
      entries.push({
        specifier,
        package: shortName,
        kind: entryKind(targets),
        conditions: Object.keys(targets).sort(),
        targets,
        typesPath: targets.types ? join(dir, targets.types) : null,
        runtimePath: runtimeTarget ? join(dir, runtimeTarget) : null,
        packageDir: dir,
        manifest,
      });
    }
  }
  return entries.sort((a, b) => compareText(a.specifier, b.specifier));
}

/**
 * Lists export-map targets that point at files the build didn't produce.
 * Each problem names the entry, the condition and the missing relative path.
 */
export function findBrokenTargets(entries) {
  const problems = [];
  for (const entry of entries) {
    for (const condition of CHECKED_CONDITIONS) {
      const target = entry.targets[condition];
      if (!target || existsSync(join(entry.packageDir, target))) continue;
      problems.push(`broken target: ${entry.specifier} "${condition}" -> ${target} does not exist`);
    }
  }
  return problems;
}

/** Compares strings by code point so ordering never depends on the host locale. */
export function compareText(a, b) {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}
