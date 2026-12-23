/** Hold the library packages to one import direction and keep eager import cycles out. */
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { dynamicCycles, eagerCycles } from './cycles.mjs';
import { isTestSource, PACKAGE_PREFIX, scanImports } from './scan.mjs';

/** The OpenChart packages each package may import, lowest first. */
const ALLOWED = {
  core: [],
  engine: ['core'],
  vanilla: ['core', 'engine'],
  react: ['core', 'engine', 'vanilla'],
  vue: ['core', 'engine', 'vanilla'],
  svelte: ['core', 'engine', 'vanilla'],
};

/** How the import at the start of an edge is written, for a diagnostic. */
const LOADS = { static: '', dynamic: ' (dynamic)', type: ' (type-only)' };
const importLine = (edge) =>
  `  ${edge.from}:${edge.line} imports '${edge.specifier}'${LOADS[edge.kind]}`;

/** What to do instead of importing a package the policy forbids. */
function directionAdvice(owner) {
  const allowed = ALLOWED[owner];
  if (!allowed.length)
    return `  Instead: ${owner} imports no OpenChart package. Move this code up to the package it needs, or move what it needs into ${owner}.`;
  const names = allowed.map((name) => PACKAGE_PREFIX + name).join(', ');
  return `  Instead: import from ${names}. Move code both packages need into ${allowed.at(-1)} or lower.`;
}

/** The diagnostic for an edge that breaks package ownership, or undefined for an allowed one. */
function ownershipProblem(edge) {
  const { owner, packageName, to } = edge;
  const allowed = ALLOWED[owner];
  if (packageName) {
    if (allowed.includes(packageName)) return undefined;
    if (packageName === owner)
      return `own-package-name: ${owner} must not import itself by package name\n${importLine(edge)}\n  Instead: import the module by its relative path inside packages/${owner}/src.`;
    return `package-direction: ${owner} must not import ${packageName}\n${importLine(edge)}\n${directionAdvice(owner)}`;
  }
  if (!to) return undefined;
  if (edge.kind !== 'type' && isTestSource(to))
    return `test-source: production code must not load a test or fixture file\n${importLine(edge)}\n    -> ${to}\n  Instead: move what both need into a production module. The check does not read test files.`;
  if (to.startsWith(`packages/${owner}/`)) return undefined;
  const [, target] = /^packages\/([^/]+)\//.exec(to) ?? [];
  const advice = allowed.includes(target)
    ? `  Instead: import it from '${PACKAGE_PREFIX}${target}', which must export it.`
    : directionAdvice(owner);
  return `package-crossing: ${owner} must not reach outside packages/${owner} by path\n${importLine(edge)}\n    -> ${to}\n${advice}`;
}

/** The files of a cycle, each with the line that imports the next one. */
const chain = (path) =>
  [...path.map((edge) => `  ${edge.from}:${edge.line} ->`), `  ${path[0].from}`].join('\n');

function cycleProblem({ path, modules }) {
  const rest = modules > path.length ? `, the shortest cycle among ${modules} modules` : '';
  return `runtime-cycle: these modules import one another at startup${rest}\n${chain(path)}\n  Instead: move what they share into a module that imports none of them, or use 'import type' where only types cross.`;
}

/**
 * Check every production import in `packages/*\/src`.
 *
 * Type-only imports count for package ownership and not for cycles. A cycle that needs an
 * `import()` to close is a notice, because nothing in it loads at startup.
 *
 * @param {string} root Workspace root.
 * @returns {{ problems: string[], notices: string[], files: number }} Printable diagnostics and
 *   the number of files read. No problems means the check passes.
 * @throws {Error} When `packages/` holds a package without a rule, or a tsconfig cannot be read
 *   or maps an alias outside its package.
 */
export function checkImportGraph(root) {
  const packages = readdirSync(join(root, 'packages'), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);
  const unknown = packages.filter((name) => !ALLOWED[name]);
  if (unknown.length)
    throw new Error(
      `No import rule for packages/${unknown.join(', packages/')}. Add it to ALLOWED in scripts/import-graph/check.mjs.`,
    );
  const { files, edges } = scanImports(root, packages);
  const scanned = new Set(files);
  const between = (kind) => edges.filter((edge) => edge.kind === kind && scanned.has(edge.to));
  const eager = between('static');
  return {
    files: files.length,
    problems: [
      ...edges.map(ownershipProblem).filter(Boolean),
      ...eagerCycles(eager).map(cycleProblem),
    ],
    notices: dynamicCycles(eager, between('dynamic')).map(
      (path) => `dynamic-cycle: closes through an import(), so it loads on demand\n${chain(path)}`,
    ),
  };
}
