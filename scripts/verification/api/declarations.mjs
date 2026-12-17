/**
 * Reads the exported names, their kinds, owners and declaration digests from the built
 * `.d.ts` files with the installed TypeScript compiler, resolving each entry the way its
 * consumers do: NodeNext for the headless and DOM packages, bundler resolution for Svelte,
 * whose declarations import `.svelte` files only a bundler setup resolves.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, join } from 'node:path';
import ts from 'typescript';
import { privateDependencies } from './private-dependencies.mjs';
import { compareText } from './entries.mjs';

const SHARED_OPTIONS = {
  target: ts.ScriptTarget.ES2022,
  lib: ['lib.es2022.d.ts', 'lib.dom.d.ts', 'lib.dom.iterable.d.ts'],
  types: [],
  strict: true,
  noEmit: true,
  skipLibCheck: false,
};

const NODE_NEXT_OPTIONS = {
  ...SHARED_OPTIONS,
  module: ts.ModuleKind.NodeNext,
  moduleResolution: ts.ModuleResolutionKind.NodeNext,
};

const SVELTE_OPTIONS = {
  ...SHARED_OPTIONS,
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  customConditions: ['svelte'],
};

const DIGEST_LENGTH = 12;
const printer = ts.createPrinter({ removeComments: true });

/**
 * Inventories the declarations of every module entry.
 *
 * @param root - Directory a consumer would import from; resolution starts at a file there.
 * @param entries - Entry records from expandEntries.
 * @returns Per-entry exports, a digest per owned declaration, the declaration text behind each
 *   digest, and problems: unresolvable specifiers, mismatched targets and compiler errors.
 * @throws {Error} When two different declarations share an owner and name.
 */
export function inventoryDeclarations(root, entries) {
  const consumerFile = join(root, '__public_api_consumer__.mts');
  const owners = createOwnerLookup();
  const modules = entries.filter((entry) => entry.kind === 'module');
  const profiles = [
    [NODE_NEXT_OPTIONS, modules.filter((entry) => entry.package !== 'svelte')],
    [SVELTE_OPTIONS, modules.filter((entry) => entry.package === 'svelte')],
  ];
  const problems = new Set();
  const declarations = new Map();
  const exportsBySpecifier = new Map();
  for (const [options, profileEntries] of profiles) {
    const resolved = resolveDeclarationFiles(consumerFile, profileEntries, options, problems);
    if (resolved.size === 0) continue;
    const program = ts.createProgram([...resolved.values()], options);
    for (const error of declarationErrors(program, owners)) problems.add(error);
    const checker = program.getTypeChecker();
    for (const [specifier, file] of resolved) {
      const moduleSymbol = checker.getSymbolAtLocation(program.getSourceFile(file));
      const names = checker
        .getExportsOfModule(moduleSymbol)
        .map((exported) => describeExport(checker, exported, owners, declarations));
      exportsBySpecifier.set(
        specifier,
        names.sort((a, b) => compareText(a.name, b.name)),
      );
    }
  }

  const digests = new Map();
  const texts = new Map();
  for (const [key, { text: own, checker, symbol }] of declarations) {
    const dependencies = privateDependencies(checker, symbol, owners, declarations);
    const text = [own, ...dependencies.map(dep => declarationText(checker, dep))].join('\n');
    digests.set(key, digest(text));
    texts.set(key, text);
  }
  return { exportsBySpecifier, digests, texts, problems: [...problems] };
}

/** Resolves each entry's declarations as TypeScript would, recording entries that fail. */
function resolveDeclarationFiles(consumerFile, entries, options, problems) {
  const resolved = new Map();
  for (const entry of entries) {
    const result = ts.resolveModuleName(entry.specifier, consumerFile, options, ts.sys);
    const file = result.resolvedModule?.resolvedFileName;
    if (!file) {
      problems.add(`types unresolved: ${entry.specifier} has no declarations for TypeScript`);
    } else if (realpathSync(file) !== realpathSync(entry.typesPath)) {
      problems.add(
        `types mismatch: ${entry.specifier} resolves to ${file}, not ${entry.typesPath}`,
      );
    } else {
      resolved.set(entry.specifier, file);
    }
  }
  return resolved;
}

/**
 * Maps a declaration's file to the package that owns it, read from the nearest package.json:
 * one of ours by short name, or a dependency as `npm:<name>` so it can't be confused with
 * ours. Going by name means a second installed copy of a package still counts as that package.
 *
 * @throws {Error} When no enclosing package.json names a package.
 */
function createOwnerLookup() {
  const ownerByDir = new Map();
  const ownerOfDir = (dir) => {
    if (ownerByDir.has(dir)) return ownerByDir.get(dir);
    const name = packageNameIn(dir);
    let owner = null;
    if (name) owner = /^@opendata-ai\/openchart-([a-z]+)$/.exec(name)?.[1] ?? `npm:${name}`;
    else if (dirname(dir) !== dir) owner = ownerOfDir(dirname(dir));
    ownerByDir.set(dir, owner);
    return owner;
  };
  return (fileName) => {
    const owner = ownerOfDir(dirname(realpathSync(fileName)));
    if (!owner) throw new Error(`Cannot tell which package owns ${fileName}`);
    return owner;
  };
}

/**
 * Returns the package name declared in a directory's package.json, if it has one with a name.
 * Nested manifests without a name (such as `{ "type": "module" }`) don't end the search.
 *
 * @throws {Error} When the package.json exists but isn't valid JSON.
 */
function packageNameIn(dir) {
  const manifest = join(dir, 'package.json');
  if (!existsSync(manifest)) return null;
  try {
    return JSON.parse(readFileSync(manifest, 'utf8')).name ?? null;
  } catch (cause) {
    throw new Error(`Cannot parse ${manifest}`, { cause });
  }
}

/** Lists compiler errors reported inside the declaration files of the six packages. */
function declarationErrors(program, owners) {
  return program
    .getSourceFiles()
    .filter((file) => !owners(file.fileName).startsWith('npm:'))
    .flatMap((file) => [
      ...program.getSyntacticDiagnostics(file),
      ...program.getSemanticDiagnostics(file),
    ])
    .map((diagnostic) => {
      const message = ts.flattenDiagnosticMessageText(diagnostic.messageText, ' ');
      const { line } = diagnostic.file.getLineAndCharacterOfPosition(diagnostic.start ?? 0);
      return `declaration error: ${diagnostic.file.fileName}:${line + 1} ${message}`;
    });
}

/**
 * Describes one exported name: whether it is a value, a type or both, which package declares
 * it, and the key of its declaration in the shared digest table.
 */
function describeExport(checker, exported, owners, declarations) {
  const typeOnly = isTypeOnlyExport(checker, exported);
  const target =
    exported.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(exported) : exported;
  const isValue = !typeOnly && (target.flags & ts.SymbolFlags.Value) !== 0;
  const isType = (target.flags & ts.SymbolFlags.Type) !== 0 || isNamespaceWithTypes(target);
  const kind = isValue && isType ? 'value+type' : isValue ? 'value' : 'type';
  const declarationNodes = target.declarations ?? [];
  if (declarationNodes.length === 0) {
    throw new Error(`Export ${exported.name} resolves to a symbol without declarations`);
  }
  const owner = owners(declarationNodes[0].getSourceFile().fileName);
  const key = `${owner}:${target.name}`;
  const text = declarationText(checker, target);
  const known = declarations.get(key);
  if (known && known.symbol !== target && known.text !== text) {
    throw new Error(
      `Two different declarations are both named ${key}; the digest table needs a unique key`,
    );
  }
  declarations.set(key, { symbol: target, checker, text });
  return { name: exported.name, kind, owner, declaredName: target.name };
}

/** True when any link in the export's alias chain is `export type` or `import type`. */
function isTypeOnlyExport(checker, symbol) {
  let current = symbol;
  const seen = new Set();
  while (current && current.flags & ts.SymbolFlags.Alias && !seen.has(current)) {
    seen.add(current);
    for (const declaration of current.declarations ?? []) {
      if (ts.isTypeOnlyImportOrExportDeclaration(declaration)) return true;
    }
    current = checker.getImmediateAliasedSymbol(current);
  }
  return false;
}

function isNamespaceWithTypes(symbol) {
  return (
    (symbol.flags & ts.SymbolFlags.Namespace) !== 0 && !(symbol.flags & ts.SymbolFlags.ValueModule)
  );
}

/**
 * Prints a symbol's declarations without comments or `export`/`declare` modifiers, so the
 * digest changes when the declared shape changes and not when docs or bundling style do.
 * A whole-module symbol (`export * as ns`) is described by its sorted export names instead.
 */
function declarationText(checker, symbol) {
  return symbol.declarations
    .map((node) => {
      if (ts.isSourceFile(node)) {
        const names = checker.getExportsOfModule(symbol).map((member) => member.name);
        return `module { ${names.sort(compareText).join(', ')} }`;
      }
      const printable = ts.isVariableDeclaration(node) ? node.parent.parent : node;
      return printer
        .printNode(ts.EmitHint.Unspecified, printable, node.getSourceFile())
        .replace(/^(export\s+)?(default\s+)?(declare\s+)?/, '');
    })
    .join('\n');
}

/** Returns a short, stable digest of a normalized declaration. */
export function digest(text) {
  return createHash('sha256').update(text).digest('hex').slice(0, DIGEST_LENGTH);
}
