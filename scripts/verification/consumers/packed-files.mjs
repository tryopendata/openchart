/**
 * Checks that every file a packed manifest points consumers at (export-map
 * targets, `main` and `types`) is actually inside the tarball.
 */

/**
 * Lists the manifest's entry targets that the tarball doesn't contain.
 *
 * @param packedFiles - Paths inside the tarball, relative to the package root.
 * @returns One readable problem per missing target; empty when all are present.
 */
export function missingEntryTargets(manifest, packedFiles) {
  const present = new Set(packedFiles);
  return entryTargets(manifest)
    .filter(({ target }) => !present.has(target.replace(/^\.\//, '')))
    .map(({ entry, target }) => `${manifest.name} ${entry} -> ${target} is not in the tarball`);
}

/** Flattens the export map (nested conditions included) plus `main` and `types` into labelled targets. */
function entryTargets(manifest) {
  const targets = [];
  for (const field of ['main', 'types']) {
    if (typeof manifest[field] === 'string') targets.push({ entry: field, target: manifest[field] });
  }
  for (const [subpath, value] of Object.entries(manifest.exports ?? {})) {
    collectConditionTargets(value, subpath, targets);
  }
  return targets;
}

function collectConditionTargets(value, label, targets) {
  if (typeof value === 'string') {
    targets.push({ entry: label, target: value });
    return;
  }
  for (const [condition, nested] of Object.entries(value ?? {})) {
    collectConditionTargets(nested, `${label} (${condition})`, targets);
  }
}
