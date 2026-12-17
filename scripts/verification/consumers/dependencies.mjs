/**
 * Dependency rules for a packed release: siblings must be pinned to exactly the
 * version packed with them, and everything else is a third-party package the
 * consumer has to have installed.
 */

const CONSUMER_FIELDS = ['dependencies', 'peerDependencies', 'optionalDependencies'];

/**
 * Lists sibling dependencies whose spec isn't exactly the version packed alongside.
 * A range or a `workspace:` spec would let npm resolve a different, possibly stale,
 * published copy instead of the one in this release.
 *
 * @param scope - The packages' npm scope, such as `@opendata-ai/`. A scoped
 *   dependency that wasn't packed is reported too.
 * @returns One readable problem per bad pin; empty when every pin matches.
 */
export function mismatchedSiblingPins(manifests, scope) {
  const packedVersions = new Map(manifests.map((manifest) => [manifest.name, manifest.version]));
  const problems = [];
  for (const manifest of manifests) {
    for (const field of CONSUMER_FIELDS) {
      for (const [name, spec] of Object.entries(manifest[field] ?? {})) {
        if (!name.startsWith(scope)) continue;
        const packed = packedVersions.get(name);
        if (packed === undefined) {
          problems.push(`${manifest.name} ${field} needs ${name}@${spec}, which is not in the packed release`);
        } else if (spec !== packed) {
          problems.push(`${manifest.name} ${field} pins ${name}@${spec}, but the packed ${name} is ${packed}`);
        }
      }
    }
  }
  return problems;
}

/**
 * Names the third-party packages a consumer installs for this manifest: its
 * dependencies and required peers, plus optional peers when asked for.
 */
export function thirdPartyRequirements(manifest, scope, { optionalPeers }) {
  const optional = new Set(
    Object.entries(manifest.peerDependenciesMeta ?? {})
      .filter(([, meta]) => meta.optional)
      .map(([name]) => name),
  );
  const peers = Object.keys(manifest.peerDependencies ?? {}).filter(
    (name) => optionalPeers || !optional.has(name),
  );
  return [...Object.keys(manifest.dependencies ?? {}), ...peers].filter((name) => !name.startsWith(scope));
}
