/**
 * Reads export names and eager imports from built ES modules without running them.
 * Used for entries Node can't execute headless (browser-only or framework-compiled
 * modules) and to find which peer dependencies an entry loads at import time.
 */
import { readFileSync } from 'node:fs';
import { findPackageJSON } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';
import { compareText, runtimeTargetOf } from './entries.mjs';

const SCRIPT_EXTENSIONS = /\.(m?js)$/;

/** Creates a scanner over built files that caches each parsed module. */
export function createModuleScanner() {
  const parsed = new Map();

  function parse(file) {
    if (!parsed.has(file)) parsed.set(file, readModuleSyntax(file));
    return parsed.get(file);
  }

  function locate(fromFile, specifier) {
    if (specifier.startsWith('.')) return resolve(dirname(fromFile), specifier);
    return locatePackageImport(fromFile, specifier);
  }

  /**
   * Lists the names a module exports, following `export *` the way the ES loader does.
   *
   * @throws {Error} When `export *` points at a module this scanner can't read.
   */
  function exportNames(file, visiting = new Set()) {
    if (visiting.has(file)) return new Set();
    visiting.add(file);
    const syntax = parse(file);
    const names = new Set(syntax.names);
    for (const source of syntax.starSources) {
      const target = locate(file, source);
      if (!target || !SCRIPT_EXTENSIONS.test(target)) {
        throw new Error(`Cannot follow "export * from '${source}'" in ${file}`);
      }
      for (const name of exportNames(target, visiting)) {
        if (name !== 'default') names.add(name);
      }
    }
    return names;
  }

  /** Lists bare specifiers a module loads at import time, through its own relative imports. */
  function eagerBareImports(file) {
    const found = new Set();
    const pending = [file];
    const seen = new Set();
    while (pending.length > 0) {
      const current = pending.pop();
      if (seen.has(current)) continue;
      seen.add(current);
      for (const source of parse(current).staticSources) {
        if (!source.startsWith('.')) found.add(source);
        else if (SCRIPT_EXTENSIONS.test(source)) pending.push(locate(current, source));
      }
    }
    return [...found].sort(compareText);
  }

  return {
    exportNames: (file) => [...exportNames(file)].sort(compareText),
    eagerBareImports,
  };
}

/**
 * Finds the file a bare import resolves to from `fromFile`, through the package's exports map,
 * the way Node finds it: from the importing file's location, not the workspace root.
 */
function locatePackageImport(fromFile, specifier) {
  const manifestPath = findPackageJSON(specifier, pathToFileURL(fromFile));
  if (!manifestPath) return null;
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  const subpath = `.${specifier.slice(manifest.name.length)}`;
  const target = runtimeTargetOf(manifest, subpath);
  return target ? join(dirname(manifestPath), target) : null;
}

/**
 * Parses one module's top-level export and import statements.
 *
 * @throws {Error} When the file can't be read.
 */
function readModuleSyntax(file) {
  let text;
  try {
    text = readFileSync(file, 'utf8');
  } catch (cause) {
    throw new Error(`Cannot read built module ${file}`, { cause });
  }
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, false, ts.ScriptKind.JS);
  const syntax = { names: [], starSources: [], staticSources: [] };
  for (const statement of source.statements) {
    collectStatement(statement, syntax);
  }
  return syntax;
}

function collectStatement(statement, syntax) {
  if (ts.isImportDeclaration(statement)) {
    syntax.staticSources.push(statement.moduleSpecifier.text);
    return;
  }
  if (ts.isExportDeclaration(statement)) {
    collectExportDeclaration(statement, syntax);
    return;
  }
  if (ts.isExportAssignment(statement)) {
    syntax.names.push('default');
    return;
  }
  const modifiers = ts.canHaveModifiers(statement) ? (ts.getModifiers(statement) ?? []) : [];
  if (!modifiers.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword)) return;
  if (modifiers.some((modifier) => modifier.kind === ts.SyntaxKind.DefaultKeyword)) {
    syntax.names.push('default');
  } else if (ts.isVariableStatement(statement)) {
    for (const declaration of statement.declarationList.declarations) {
      syntax.names.push(...bindingNames(declaration.name));
    }
  } else if (statement.name) {
    syntax.names.push(statement.name.text);
  }
}

function collectExportDeclaration(statement, syntax) {
  const from = statement.moduleSpecifier?.text;
  if (from) syntax.staticSources.push(from);
  const clause = statement.exportClause;
  if (!clause) {
    syntax.starSources.push(from);
  } else if (ts.isNamespaceExport(clause)) {
    syntax.names.push(clause.name.text);
  } else {
    for (const element of clause.elements) syntax.names.push(element.name.text);
  }
}

function bindingNames(name) {
  if (ts.isIdentifier(name)) return [name.text];
  return name.elements.flatMap((element) =>
    ts.isOmittedExpression(element) ? [] : bindingNames(element.name),
  );
}
