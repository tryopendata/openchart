/**
 * Builds the public API inventory of the built packages: every exports-map entry with its
 * names, kinds, owners and declaration digests, plus the problems that make an entry
 * unusable (broken targets, failed resolution or imports, declarations that disagree with
 * the runtime).
 */
import { existsSync, realpathSync } from 'node:fs';
import { inventorySchema, inventoryStylesheet } from './assets.mjs';
import { inventoryDeclarations } from './declarations.mjs';
import {
  compareText,
  expandEntries,
  findBrokenTargets,
  PACKAGE_NAMES,
  readPackages,
} from './entries.mjs';
import { HEADLESS_MODE, NOT_HEADLESS, SCRIPT_MODE } from './execution-modes.mjs';
import { formatLabel } from './inventory-file.mjs';
import { probeRuntime } from './runtime.mjs';
import { createModuleScanner } from './static-exports.mjs';

/**
 * Inventories the public entries of the given packages as installed under `root`.
 *
 * @param root - Directory whose node_modules holds the six packages, as a consumer sees them.
 * @param packages - Short names of the packages to inventory; all six by default.
 * @returns The inventory (entries and declaration digests), the declaration text behind each
 *   digest, and the problems found.
 * @throws {Error} When a package isn't installed or a built file can't be parsed.
 */
export function buildInventory({ root, packages = PACKAGE_NAMES }) {
  const entries = expandEntries(readPackages(root, packages));
  const present = entries.filter(targetsExist);
  const declarations = inventoryDeclarations(root, present);
  const context = {
    declarations,
    runtime: probeRuntime(
      root,
      present.filter((entry) => !isHeadlessModule(entry)).map((entry) => entry.specifier),
      present.filter(isHeadlessModule).map((entry) => entry.specifier),
    ),
    scanner: createModuleScanner(),
    digests: new Map(declarations.digests),
    texts: new Map(declarations.texts),
    problems: [...findBrokenTargets(entries), ...declarations.problems],
  };
  const inventoryEntries = Object.fromEntries(
    present
      .map((entry) => [entry.specifier, describeEntry(entry, context)])
      .filter(([, record]) => record !== null),
  );
  return {
    inventory: {
      packages: [...packages].sort(compareText),
      entries: inventoryEntries,
      declarations: Object.fromEntries([...context.digests].sort(([a], [b]) => compareText(a, b))),
    },
    texts: context.texts,
    problems: context.problems.sort(compareText),
  };
}

/**
 * Builds one entry's inventory record, adding any problems and schema digests it finds to
 * the shared context. Returns null for a module whose declarations TypeScript couldn't
 * resolve: that is already a problem, and the entry then reads as removed, as a missing
 * target does, instead of as every name removed.
 */
function describeEntry(entry, context) {
  const probe = context.runtime.get(entry.specifier);
  context.problems.push(...resolutionProblems(entry, probe));
  const record = { kind: entry.kind, conditions: entry.conditions };
  if (entry.kind === 'stylesheet') return { ...record, ...inventoryStylesheet(entry.runtimePath) };
  if (entry.kind === 'schema') {
    const schema = inventorySchema(entry.runtimePath, schemaKey(entry));
    for (const [key, value] of schema.digests) context.digests.set(key, value);
    for (const [key, value] of schema.texts) context.texts.set(key, value);
    return { ...record, root: schema.root, names: schema.names };
  }
  const declared = context.declarations.exportsBySpecifier.get(entry.specifier);
  if (entry.kind === 'module' && !declared) return null;
  const runtimeNames = probe?.names ?? context.scanner.exportNames(entry.runtimePath);
  context.problems.push(
    ...mismatchProblems(entry, declared, runtimeNames, probe?.names !== undefined),
  );
  return {
    ...record,
    runtime: executionMode(entry),
    requires: peerRequirements(entry, context.scanner.eagerBareImports(entry.runtimePath)),
    names: entry.kind === 'module' ? groupNames(entry, declared) : { value: runtimeNames },
  };
}

function targetsExist(entry) {
  return [entry.typesPath, entry.runtimePath].every((path) => path === null || existsSync(path));
}

function isHeadlessModule(entry) {
  return entry.kind === 'module' && !NOT_HEADLESS.has(entry.specifier);
}

function executionMode(entry) {
  if (entry.kind === 'script') return SCRIPT_MODE;
  return NOT_HEADLESS.get(entry.specifier) ?? HEADLESS_MODE;
}

function schemaKey(entry) {
  return `${entry.package}:${entry.targets.import.split('/').pop()}`;
}

/** Checks that Node resolves the specifier to the file the exports map names, and imports it. */
function resolutionProblems(entry, probe) {
  if (!probe) return [];
  if (probe.file === null) {
    return [`unresolved: ${entry.specifier}: ${firstLine(probe.error)}`];
  }
  if (probe.file !== realpathSync(entry.runtimePath)) {
    return [
      `resolution mismatch: ${entry.specifier} resolves to ${probe.file}, not ${entry.runtimePath}`,
    ];
  }
  if (probe.error) return [`import failed: ${entry.specifier}: ${firstLine(probe.error)}`];
  return [];
}

/**
 * Compares the names a module exports at runtime with the values its declarations promise.
 * A runtime name without a value declaration is invisible to TypeScript users; a declared
 * value missing at runtime is a stale declaration that type-checks and then fails.
 */
function mismatchProblems(entry, declared, runtimeNames, executed) {
  if (entry.kind !== 'module') return [];
  const source = executed ? 'runtime' : 'built module (not executed)';
  const declaredValues = new Set(
    declared.filter((name) => name.kind !== 'type').map((name) => name.name),
  );
  const runtimeSet = new Set(runtimeNames);
  const undeclared = runtimeNames
    .filter((name) => !declaredValues.has(name))
    .map(
      (name) =>
        `undeclared export: ${entry.specifier} exports ${name} at ${source} but its declarations don't`,
    );
  const stale = [...declaredValues]
    .filter((name) => !runtimeSet.has(name))
    .map(
      (name) =>
        `stale declaration: ${entry.specifier} declares value ${name} but the ${source} doesn't export it`,
    );
  return [...undeclared, ...stale];
}

/** Lists the peer dependencies an entry imports eagerly; optional peers end with `?`. */
function peerRequirements(entry, bareImports) {
  const peers = entry.manifest.peerDependencies ?? {};
  const meta = entry.manifest.peerDependenciesMeta ?? {};
  return bareImports
    .map((specifier) => packageNameOf(specifier))
    .filter((name, index, all) => name in peers && all.indexOf(name) === index)
    .map((name) => (meta[name]?.optional ? `${name}?` : name))
    .sort(compareText);
}

function packageNameOf(specifier) {
  const parts = specifier.split('/');
  return specifier.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0];
}

/**
 * Groups a module's exports by kind, labelled as in inventory-file.mjs: bare when the entry's
 * own package declares the name, otherwise with its owner.
 */
function groupNames(entry, declared) {
  const groups = {};
  for (const exported of declared) {
    (groups[exported.kind] ??= []).push(formatLabel(exported, entry.package));
  }
  return Object.fromEntries(Object.entries(groups).sort(([a], [b]) => compareText(a, b)));
}

function firstLine(text) {
  return String(text).split('\n')[0];
}
