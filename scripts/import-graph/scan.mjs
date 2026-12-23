/**
 * Read the import edges of production sources with the TypeScript parser. Nothing is type-checked
 * or built: sibling packages are recognized by name, and other imports resolve to source files
 * through each package's tsconfig.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, extname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import ts from 'typescript';

const SOURCE = /\.(?:[cm]?[jt]sx?|svelte|vue)$/;
const COMPONENT = /\.(?:svelte|vue)$/;
/** Test-only sources. They may import across packages, so production code must not load them. */
const EXCLUDED_FOLDERS = new Set(['__tests__', '__test-fixtures__', '__typechecks__']);
const EXCLUDED_FILES = /\.(?:test|spec|bench|test-support)\.[^.]+$/;
// An HTML comment is matched first so a commented-out script block is skipped.
const SCRIPT_BLOCK =
  /<!--[\s\S]*?-->|<script\b(?:"[^"]*"|'[^']*'|[^'">])*>([\s\S]*?)<\/script>/g;

/** The package name every OpenChart library package starts with. */
export const PACKAGE_PREFIX = '@opendata-ai/openchart-';

/**
 * @typedef {object} ImportEdge
 * @property {string} from Importing file, relative to the workspace, with forward slashes.
 * @property {number} line One-based line of the import.
 * @property {string} specifier Module name as written.
 * @property {'static' | 'dynamic' | 'type'} kind How the edge loads: at startup, on demand, or never.
 * @property {string} owner Folder of the importing package under `packages/`.
 * @property {string} [packageName] Sibling package folder, when it is imported by package name.
 * @property {string} [to] Target path for every other import that leads to a workspace path.
 */

/** Whether a workspace path is a test or fixture source, which the scan leaves out. */
export function isTestSource(path) {
  return EXCLUDED_FILES.test(path) || path.split('/').some((part) => EXCLUDED_FOLDERS.has(part));
}

function sourceFiles(folder) {
  return readdirSync(folder, { withFileTypes: true })
    .sort((a, b) => (a.name < b.name ? -1 : 1))
    .flatMap((entry) => {
      const path = join(folder, entry.name);
      if (entry.isDirectory())
        return EXCLUDED_FOLDERS.has(entry.name) ? [] : sourceFiles(path);
      return SOURCE.test(entry.name) && !EXCLUDED_FILES.test(entry.name) ? [path] : [];
    });
}

/** The scripts in a file. Component markup is blanked so that line numbers still match. */
function scripts(file, text) {
  if (!COMPONENT.test(file)) return [text];
  return [...text.matchAll(SCRIPT_BLOCK)]
    .filter((match) => match[1] !== undefined)
    .map((match) => {
      const start = match.index + match[0].length - '</script>'.length - match[1].length;
      return text.slice(0, start).replace(/[^\n]/g, ' ') + match[1];
    });
}

/** Whether an import or re-export is erased. `verbatimModuleSyntax` keeps `import { type A }`. */
function isErased(node, verbatim) {
  const clause = ts.isImportDeclaration(node) ? node.importClause : node;
  if (!clause) return false;
  if (clause.isTypeOnly) return true;
  const names = ts.isImportDeclaration(node) ? clause.namedBindings : node.exportClause;
  if (verbatim || clause.name || !names?.elements?.length) return false;
  return names.elements.every((element) => element.isTypeOnly);
}

/** The module and load kind a syntax node names, if it is an import with a literal module. */
function importOf(node, verbatim) {
  if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier)
    return [node.moduleSpecifier, isErased(node, verbatim) ? 'type' : 'static'];
  if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument))
    return [node.argument.literal, 'type'];
  if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference))
    return [node.moduleReference.expression, node.isTypeOnly ? 'type' : 'static'];
  if (ts.isCallExpression(node) && node.arguments.length > 0) {
    if (node.expression.kind === ts.SyntaxKind.ImportKeyword) return [node.arguments[0], 'dynamic'];
    if (ts.isIdentifier(node.expression) && node.expression.text === 'require')
      return [node.arguments[0], 'static'];
  }
  return undefined;
}

function readImports(file, code, verbatim) {
  const kind = extname(file) === '.tsx' || extname(file) === '.jsx' ? 'TSX' : 'TS';
  const source = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, false, ts.ScriptKind[kind]);
  const found = [];
  const visit = (node) => {
    const [specifier, load] = importOf(node, verbatim) ?? [];
    if (specifier && ts.isStringLiteralLike(specifier)) {
      const { line } = source.getLineAndCharacterOfPosition(node.getStart(source));
      found.push({
        line: line + 1,
        specifier: specifier.text,
        kind: source.isDeclarationFile ? 'type' : load,
      });
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

/** TypeScript's "the 'files' list in config file is empty". */
const EMPTY_FILES_LIST = 18002;

/**
 * Refuse a path alias that leaves its package. Imports through one can look like an allowed package
 * name, or resolve to a component TypeScript does not read, so the mapping itself is the error.
 */
function checkAliases(path, folder, { paths = {}, pathsBasePath = folder, baseUrl }) {
  for (const [alias, targets] of Object.entries(paths))
    for (const target of targets)
      if (!resolve(baseUrl ?? pathsBasePath, target).startsWith(folder + sep))
        throw new Error(
          `${path} maps '${alias}' to '${target}', outside the package. Remove the alias and import the sibling package by name.`,
        );
}

/** Compiler options of a package, with the defaults the repo uses when it has no tsconfig. */
function compilerOptions(folder) {
  const path = join(folder, 'tsconfig.json');
  if (!existsSync(path)) return { moduleResolution: ts.ModuleResolutionKind.Bundler };
  const { config, error } = ts.readConfigFile(path, ts.sys.readFile);
  // Files are listed by `sourceFiles`, so the parser gets none to look for.
  const parsed = ts.parseJsonConfigFileContent(
    { ...config, include: undefined, files: [] },
    ts.sys,
    folder,
  );
  const failure = error ?? parsed.errors.find(({ code }) => code !== EMPTY_FILES_LIST);
  if (failure)
    throw new Error(`Cannot read ${path}: ${ts.flattenDiagnosticMessageText(failure.messageText, ' ')}`);
  checkAliases(path, folder, parsed.options);
  return parsed.options;
}

/**
 * List every import edge in `packages/<name>/src`, leaving out test and fixture sources.
 *
 * @param {string} root Workspace root.
 * @param {string[]} packages Package folder names.
 * @returns {{ files: string[], edges: ImportEdge[] }} Scanned files and their imports.
 * @throws {Error} When a package tsconfig cannot be read or maps an alias outside the package.
 */
export function scanImports(root, packages) {
  const portable = (path) => relative(root, path).split(sep).join('/');
  const files = [];
  const edges = [];
  for (const owner of packages) {
    const folder = join(root, 'packages', owner);
    const options = compilerOptions(folder);
    const cache = ts.createModuleResolutionCache(root, (name) => name, options);
    const target = (file, specifier) => {
      const { resolvedModule } = ts.resolveModuleName(specifier, file, options, ts.sys, cache);
      if (resolvedModule)
        return resolvedModule.isExternalLibraryImport && !/^[./]/.test(specifier)
          ? undefined
          : resolvedModule.resolvedFileName;
      // Components, stylesheets and unbuilt output: the path alone says which package owns it.
      if (isAbsolute(specifier) || /^\.\.?(?:\/|$)/.test(specifier))
        return resolve(dirname(file), specifier);
      return undefined;
    };
    for (const file of sourceFiles(join(folder, 'src'))) {
      const from = portable(file);
      files.push(from);
      for (const code of scripts(file, readFileSync(file, 'utf8')))
        for (const found of readImports(file, code, options.verbatimModuleSyntax)) {
          const edge = { from, owner, ...found };
          if (found.specifier.startsWith(PACKAGE_PREFIX))
            edge.packageName = found.specifier.slice(PACKAGE_PREFIX.length).split('/')[0];
          else {
            const to = target(file, found.specifier);
            if (to) edge.to = portable(to);
          }
          edges.push(edge);
        }
    }
  }
  return { files, edges };
}
