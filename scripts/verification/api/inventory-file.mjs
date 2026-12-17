/**
 * Reads and writes the committed inventory. On disk an entry identical to an earlier one is
 * written as `{ "sameAs": ... }`, and a module that re-exports every name of another
 * package's entry lists it under `reexports` instead of repeating its names. Loading expands
 * both, so comparisons always see the full surface of every entry.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { compareText } from './entries.mjs';

/** The command that regenerates the inventory file, recorded in it for reviewers. */
export const REGENERATE_COMMAND = 'node scripts/verification/api/cli.mjs write';

/**
 * Splits a name label (`Name`, `Name <- owner` or `Name <- owner:Declared`) into its parts.
 * Owners are package short names or `npm:<name>` for dependencies.
 */
export function parseLabel(label, entryPackage) {
  const match = /^(\S+) <- ((?:npm:)?[^:]+)(?::(.+))?$/.exec(label);
  if (!match) return { name: label, owner: entryPackage, declaredName: label };
  return { name: match[1], owner: match[2], declaredName: match[3] ?? match[1] };
}

/** Writes a name label from the point of view of an entry in `entryPackage`. */
export function formatLabel({ name, owner, declaredName }, entryPackage) {
  if (owner === entryPackage && declaredName === name) return name;
  return declaredName === name ? `${name} <- ${owner}` : `${name} <- ${owner}:${declaredName}`;
}

/**
 * Writes the inventory as stable, compact JSON.
 *
 * @throws {Error} When the file can't be written.
 */
export function writeInventory(path, inventory) {
  const compacted = {
    regenerate: REGENERATE_COMMAND,
    entries: compactEntries(inventory.entries),
    declarations: inventory.declarations,
  };
  writeFileSync(path, `${JSON.stringify(compacted, null, 2)}\n`);
}

/**
 * Reads a committed inventory and expands it to one full record per entry.
 *
 * @throws {Error} When the file is missing or malformed, or names an unknown entry.
 */
export function readInventory(path) {
  let stored;
  try {
    stored = JSON.parse(readFileSync(path, 'utf8'));
  } catch (cause) {
    throw new Error(
      `Cannot read the API inventory at ${path}; regenerate it with ${REGENERATE_COMMAND}`,
      { cause },
    );
  }
  return {
    entries: expandEntries(stored.entries),
    declarations: stored.declarations,
  };
}

/** Dependency layers: each package depends only on packages in lower layers. */
const LAYER = { core: 0, engine: 1, vanilla: 2, react: 3, vue: 3, svelte: 3 };

function isUpstream(candidate, ownPackage) {
  return LAYER[candidate] < LAYER[ownPackage];
}

function packageOf(specifier) {
  return /^@opendata-ai\/openchart-([a-z]+)/.exec(specifier)[1];
}

function compactEntries(entries) {
  const specifiers = Object.keys(entries).sort(compareText);
  const written = {};
  const firstBySerialized = new Map();
  for (const specifier of specifiers) {
    const serialized = JSON.stringify(entries[specifier]);
    const original = firstBySerialized.get(serialized);
    if (original) {
      written[specifier] = { sameAs: original };
      continue;
    }
    firstBySerialized.set(serialized, specifier);
    written[specifier] = withReexports(specifier, entries);
  }
  return written;
}

/**
 * Replaces the names a module takes wholesale from an upstream package's entry by a reference.
 * Only packages the entry's package depends on qualify, so references never form a cycle.
 */
function withReexports(specifier, entries) {
  const entry = entries[specifier];
  if (entry.kind !== 'module') return entry;
  const ownPackage = packageOf(specifier);
  const remaining = new Map(
    Object.entries(entry.names).map(([kind, labels]) => [kind, new Set(labels)]),
  );
  const reexports = [];
  for (const [source, sourceEntry] of Object.entries(entries).sort(([a], [b]) =>
    compareText(a, b),
  )) {
    if (sourceEntry.kind !== 'module' || !isUpstream(packageOf(source), ownPackage)) continue;
    const taken = relabeledNames(sourceEntry.names, packageOf(source), ownPackage);
    const coversAll =
      taken.length > 0 && taken.every(([kind, label]) => remaining.get(kind)?.has(label));
    if (!coversAll) continue;
    for (const [kind, label] of taken) remaining.get(kind).delete(label);
    reexports.push(source);
  }
  if (reexports.length === 0) return entry;
  const names = Object.fromEntries(
    [...remaining]
      .filter(([, labels]) => labels.size > 0)
      .map(([kind, labels]) => [kind, [...labels]]),
  );
  const { names: _allNames, ...fields } = entry;
  return { ...fields, reexports, names };
}

/** Lists a source entry's names as [kind, label] pairs, labelled from the re-exporting package. */
function relabeledNames(names, sourcePackage, targetPackage) {
  return Object.entries(names).flatMap(([kind, labels]) =>
    labels.map((label) => [kind, formatLabel(parseLabel(label, sourcePackage), targetPackage)]),
  );
}

function expandEntries(storedEntries) {
  const expanded = {};
  const expand = (specifier) => {
    if (expanded[specifier]) return expanded[specifier];
    const stored = storedEntries[specifier];
    if (!stored) throw new Error(`The API inventory refers to ${specifier}, which it doesn't list`);
    if (stored.sameAs) {
      expanded[specifier] = expand(stored.sameAs);
      return expanded[specifier];
    }
    const { reexports = [], ...entry } = stored;
    const groups = new Map(
      Object.entries(entry.names).map(([kind, labels]) => [kind, [...labels]]),
    );
    for (const source of reexports) {
      for (const [kind, label] of relabeledNames(
        expand(source).names,
        packageOf(source),
        packageOf(specifier),
      )) {
        if (!groups.has(kind)) groups.set(kind, []);
        groups.get(kind).push(label);
      }
    }
    const names = Object.fromEntries(
      [...groups]
        .sort(([a], [b]) => compareText(a, b))
        .map(([kind, labels]) => [kind, labels.sort(compareText)]),
    );
    expanded[specifier] = { ...entry, names };
    return expanded[specifier];
  };
  for (const specifier of Object.keys(storedEntries)) expand(specifier);
  return expanded;
}
