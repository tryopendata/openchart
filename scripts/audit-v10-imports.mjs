#!/usr/bin/env node
/**
 * Read-only audit of application source for OpenChart names that v10 removes from the public
 * package roots. It parses each file with the TypeScript syntax tree, resolves named, aliased,
 * type-only, re-exported, namespace and dynamic uses, and lists the supported replacement from
 * docs/migrating-v10.md. Uses it cannot follow are reported for review. It never writes files
 * and never suggests the version-locked `/internal` entries.
 *
 * Usage: node scripts/audit-v10-imports.mjs [--json] <file-or-directory>...
 *        node scripts/audit-v10-imports.mjs --list
 * Exit status: 0 nothing to change, 1 imports to migrate or review, 2 invalid usage.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, relative } from 'node:path';
import ts from 'typescript';

const SCOPE = '@opendata-ai/openchart-';
const CORE_ROOTS = ['core', 'react', 'vue', 'svelte'].map((name) => SCOPE + name);
const ENGINE_ROOTS = [`${SCOPE}engine`];
const INTERNAL_ENTRIES = [`${SCOPE}core/internal`, `${SCOPE}engine/internal`];
const GUIDE = 'docs/migrating-v10.md';
const SOURCE_EXTENSIONS = new Set(['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs']);
const COMPONENT_EXTENSIONS = new Set(['.vue', '.svelte']);
const USAGE =
  'Usage: node scripts/audit-v10-imports.mjs [--json] <file-or-directory>...\n       node scripts/audit-v10-imports.mjs --list';

const REMOVED_GROUPS = [
  {
    roots: CORE_ROOTS,
    anchor: 'layout-metrics',
    replacement:
      'Read positions from the compiled layout (compileChart: area, axes) or set theme.spacing.',
    names: [
      'AXIS_TITLE_GAP',
      'AXIS_TITLE_OFFSET_COMPACT',
      'AXIS_TITLE_OFFSET_DEFAULT',
      'AXIS_TITLE_TRAILING_PAD',
      'HPAD_COMPACT_FRACTION',
      'HPAD_COMPACT_MIN',
      'INLINE_Y_TICK_OFFSET',
      'LABEL_GAP_COMPACT',
      'LABEL_GAP_DEFAULT',
      'MAX_LEFT_LABEL_FRACTION_COMPACT',
      'MAX_LEFT_LABEL_FRACTION_DEFAULT',
      'MAX_LEFT_LABEL_FRACTION_MEDIUM',
      'MAX_LEFT_LABEL_FRACTION_MEDIUM_MAX',
      'TICK_LABEL_OFFSET',
      'TICK_LINE_HEIGHT_FACTOR',
      'TOP_PAD_EXTRA_NARROW',
      'X_AXIS_BAND_HEIGHT',
      'X_AXIS_ROTATED_EXTENT_CAP',
      'X_AXIS_TITLE_BAND',
      'X_AXIS_TITLE_BAND_ROTATED',
    ],
  },
  {
    roots: ENGINE_ROOTS,
    anchor: 'annotation-geometry',
    replacement:
      'Read layout.annotations, or preview edits with createAnnotationEditContext and previewAnnotationMove, previewConnectorBend or previewConnectorOffset.',
    names: ['automaticControlPoint', 'interpolateAnnotationGeometry', 'refreshConnector'],
  },
  {
    roots: ENGINE_ROOTS,
    anchor: 'map-flow-geometry',
    replacement: 'Read lineMarks[].shape, centerline and head from compileGeoMap.',
    names: ['cubicPath', 'flowShapeFromPath'],
  },
];

/** Removed name and package pairs, keyed `${source} ${name}`. */
const REMOVED = new Map(
  REMOVED_GROUPS.flatMap(({ roots, names, ...guidance }) =>
    roots.flatMap((source) => names.map((name) => [`${source} ${name}`, { name, ...guidance }])),
  ),
);
const AUDITED_SOURCES = new Set([...CORE_ROOTS, ...ENGINE_ROOTS]);

/** Thrown for usage mistakes the caller can fix by changing the command line. */
class UsageError extends Error {}

/** Returns the old-to-new symbol map that --list prints. */
function symbolMap() {
  return REMOVED_GROUPS.flatMap(({ roots, names, anchor, replacement }) =>
    names.map((name) => ({ name, packages: roots, replacement, guide: `${GUIDE}#${anchor}` })),
  );
}

/** Parses argv into the requested mode, paths and output format. */
function parseArguments(argv) {
  const flags = argv.filter((arg) => arg.startsWith('-'));
  const paths = argv.filter((arg) => !arg.startsWith('-'));
  const unknown = flags.find((flag) => flag !== '--json' && flag !== '--list');
  if (unknown) throw new UsageError(`Unknown option ${unknown}. The audit only reads files.`);
  if (flags.includes('--list')) {
    if (paths.length) throw new UsageError('--list takes no paths.');
    return { list: true };
  }
  if (!paths.length) throw new UsageError('Pass at least one file or directory to audit.');
  return { json: flags.includes('--json'), paths };
}

/** Lists auditable files under each path, skipping node_modules and hidden directories. */
function collectFiles(paths) {
  const files = [];
  const visit = (path, explicit) => {
    let stats;
    try {
      stats = statSync(path);
    } catch (error) {
      if (error.code === 'ENOENT')
        throw new UsageError(`Path not found: ${path}`, { cause: error });
      throw error;
    }
    if (stats.isDirectory()) {
      const name = path.split(/[\\/]/).pop();
      if (!explicit && (name === 'node_modules' || name.startsWith('.'))) return;
      for (const entry of readdirSync(path).sort()) visit(join(path, entry), false);
      return;
    }
    const extension = extname(path);
    if (SOURCE_EXTENSIONS.has(extension) || COMPONENT_EXTENSIONS.has(extension)) files.push(path);
  };
  for (const path of paths) visit(path, true);
  return files;
}

/** Splits a file into parseable scripts; Vue and Svelte components contribute their script blocks. */
function scriptsOf(file, text) {
  if (!COMPONENT_EXTENSIONS.has(extname(file))) return [{ code: text, lineOffset: 0 }];
  return [...text.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map((match) => {
    const start = match.index + match[0].indexOf('>') + 1;
    return { code: match[1], lineOffset: text.slice(0, start).split('\n').length - 1 };
  });
}

/** Returns the module name of an `import()` or `require()` call with a literal argument. */
function calledModule(node) {
  if (!ts.isCallExpression(node) || node.arguments.length !== 1) return undefined;
  const [argument] = node.arguments;
  const dynamic = node.expression.kind === ts.SyntaxKind.ImportKeyword;
  const required = ts.isIdentifier(node.expression) && node.expression.text === 'require';
  return (dynamic || required) && ts.isStringLiteralLike(argument) ? argument.text : undefined;
}

/** Skips parentheses and `await` to the node that consumes an expression's value. */
function consumerOf(node) {
  let current = node;
  while (ts.isParenthesizedExpression(current.parent) || ts.isAwaitExpression(current.parent))
    current = current.parent;
  return { child: current, parent: current.parent };
}

/** Lists the property names a destructuring pattern reads, or undefined for a rest element. */
function destructuredNames(pattern) {
  const names = [];
  for (const element of pattern.elements) {
    if (element.dotDotDotToken) return undefined;
    const key = element.propertyName ?? element.name;
    if (!ts.isIdentifier(key) && !ts.isStringLiteralLike(key)) return undefined;
    names.push({
      name: key.text,
      local: ts.isIdentifier(element.name) ? element.name.text : key.text,
    });
  }
  return names;
}

/** Creates the per-script state that the visitors below record into. */
function createAudit(sourceFile, file, lineOffset) {
  const audit = { sourceFile, findings: [], review: [], namespaces: new Map() };
  audit.at = (node) => {
    const { line, character } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile));
    return { file, line: line + lineOffset + 1, column: character + 1 };
  };
  return audit;
}

/** Records a use of a removed name; supported names on the same package pass silently. */
function flagRemoved(audit, node, source, name, kind, extra = {}) {
  const removed = REMOVED.get(`${source} ${name}`);
  if (!removed) return;
  audit.findings.push({
    ...audit.at(node),
    kind,
    source,
    name,
    local: name,
    typeOnly: false,
    ...extra,
    replacement: removed.replacement,
    guide: `${GUIDE}#${removed.anchor}`,
  });
}

/** Records any import of an internal entry, whatever it names. */
function flagInternal(audit, node, source) {
  audit.findings.push({
    ...audit.at(node),
    kind: 'internal-entry',
    source,
    name: null,
    local: null,
    typeOnly: false,
    guide: `${GUIDE}#public-imports`,
    replacement:
      'Internal entries are version-locked to OpenChart packages. Use the public replacement.',
  });
}

/** Records a use the audit cannot resolve to names. */
function flagReview(audit, node, source, reason) {
  audit.review.push({ ...audit.at(node), source, reason });
}

/** Handles `import ... from` and `export ... from` declarations. */
function visitDeclaration(audit, node) {
  const source = node.moduleSpecifier.text;
  if (INTERNAL_ENTRIES.includes(source)) return flagInternal(audit, node, source);
  if (!AUDITED_SOURCES.has(source)) return;
  if (ts.isExportDeclaration(node)) return visitReExport(audit, node, source);
  const clause = node.importClause;
  const bindings = clause?.namedBindings;
  if (bindings && ts.isNamespaceImport(bindings)) audit.namespaces.set(bindings.name.text, source);
  for (const element of bindings && ts.isNamedImports(bindings) ? bindings.elements : [])
    flagRemoved(audit, element, source, (element.propertyName ?? element.name).text, 'import', {
      local: element.name.text,
      typeOnly: clause.isTypeOnly || element.isTypeOnly,
    });
}

/** Handles `export { a as b } from` and whole-package re-exports. */
function visitReExport(audit, node, source) {
  const clause = node.exportClause;
  if (!clause || ts.isNamespaceExport(clause))
    return flagReview(
      audit,
      node,
      source,
      'Re-exports the whole package; check what importers of this module read.',
    );
  for (const element of clause.elements)
    flagRemoved(audit, element, source, (element.propertyName ?? element.name).text, 're-export', {
      local: element.name.text,
      typeOnly: node.isTypeOnly || element.isTypeOnly,
    });
}

/** Follows a module object from a namespace binding or an `import()`/`require()` call. */
function visitModuleObject(audit, node, source, kind) {
  const { child, parent } = consumerOf(node);
  const unclear =
    'The module object is used in a way the audit cannot follow; check which names it reads.';
  if (ts.isPropertyAccessExpression(parent) && parent.expression === child) {
    if (parent.name.text === 'then') return flagReview(audit, node, source, unclear);
    return flagRemoved(audit, parent.name, source, parent.name.text, kind);
  }
  if (ts.isVariableDeclaration(parent) && ts.isIdentifier(parent.name))
    return audit.namespaces.set(parent.name.text, source);
  if (ts.isVariableDeclaration(parent) && ts.isObjectBindingPattern(parent.name)) {
    const names = destructuredNames(parent.name);
    if (names) {
      for (const { name, local } of names)
        flagRemoved(audit, parent.name, source, name, kind, { local });
      return;
    }
  }
  if (ts.isElementAccessExpression(parent) && ts.isStringLiteralLike(parent.argumentExpression))
    return flagRemoved(audit, parent, source, parent.argumentExpression.text, kind);
  flagReview(audit, node, source, unclear);
}

/** Handles `typeof import('pkg').Name` in type positions. */
function visitImportType(audit, node) {
  const source = ts.isLiteralTypeNode(node.argument) ? node.argument.literal.text : undefined;
  if (INTERNAL_ENTRIES.includes(source)) return flagInternal(audit, node, source);
  if (!AUDITED_SOURCES.has(source)) return;
  let first = node.qualifier;
  if (!first)
    return flagReview(
      audit,
      node,
      source,
      'Type query of the whole module; check which names it reads.',
    );
  while (ts.isQualifiedName(first)) first = first.left;
  flagRemoved(audit, node, source, first.text, 'type-query', { typeOnly: true });
}

/** First pass: declarations, import types and module-loading calls. */
function collectModuleUses(audit, node) {
  if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier)
    visitDeclaration(audit, node);
  else if (ts.isImportTypeNode(node)) visitImportType(audit, node);
  else {
    const source = calledModule(node);
    if (INTERNAL_ENTRIES.includes(source)) flagInternal(audit, node, source);
    else if (AUDITED_SOURCES.has(source)) visitModuleObject(audit, node, source, 'dynamic');
  }
  ts.forEachChild(node, (next) => collectModuleUses(audit, next));
}

/** True when an identifier names a binding or property rather than reading a variable. */
function isNameSlot(node) {
  const { parent } = node;
  if (ts.isPropertyAccessExpression(parent) || ts.isQualifiedName(parent))
    return parent.right === node || parent.name === node;
  if (ts.isNamespaceImport(parent) || ts.isVariableDeclaration(parent)) return parent.name === node;
  if (ts.isPropertyAssignment(parent)) return parent.name === node;
  return ts.isBindingElement(parent) && parent.propertyName === node;
}

/** Second pass: reads of namespace bindings collected by the first pass. */
function followNamespaces(audit, node) {
  const source = ts.isIdentifier(node) ? audit.namespaces.get(node.text) : undefined;
  if (source && !isNameSlot(node)) {
    const { parent } = node;
    if (ts.isQualifiedName(parent))
      flagRemoved(audit, parent.right, source, parent.right.text, 'namespace', { typeOnly: true });
    else visitModuleObject(audit, node, source, 'namespace');
  }
  ts.forEachChild(node, (next) => followNamespaces(audit, next));
}

/** Audits one parsed script and returns its findings and the uses that need review. */
function auditScript(code, file, lineOffset) {
  const kind = /\.[jt]sx$/.test(file) ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const sourceFile = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true, kind);
  const audit = createAudit(sourceFile, file, lineOffset);
  collectModuleUses(audit, sourceFile);
  if (audit.namespaces.size) followNamespaces(audit, sourceFile);
  return { findings: audit.findings, review: audit.review };
}

/** Audits every file under the given paths without modifying them. */
function auditPaths(paths) {
  const files = collectFiles(paths);
  const findings = [];
  const review = [];
  for (const file of files) {
    const text = readFileSync(file, 'utf8');
    const name = relative(process.cwd(), file) || file;
    for (const { code, lineOffset } of scriptsOf(file, text)) {
      const result = auditScript(code, name, lineOffset);
      findings.push(...result.findings);
      review.push(...result.review);
    }
  }
  const byPosition = (a, b) =>
    a.file.localeCompare(b.file) || a.line - b.line || a.column - b.column;
  return {
    scanned: files.length,
    findings: findings.sort(byPosition),
    review: review.sort(byPosition),
  };
}

/** Formats an audit result for a terminal reader. */
function formatText({ scanned, findings, review }) {
  const lines = findings.map((f) => {
    const what = f.name ? `${f.name} from ${f.source}` : `import from ${f.source}`;
    const alias = f.local && f.local !== f.name ? ` (as ${f.local})` : '';
    const types = f.typeOnly ? ' [type-only]' : '';
    return `${f.file}:${f.line}:${f.column}  ${f.kind}: ${what}${alias}${types}\n    ${f.replacement} See ${f.guide}`;
  });
  for (const r of review)
    lines.push(`${r.file}:${r.line}:${r.column}  review: ${r.source}\n    ${r.reason}`);
  const files = scanned === 1 ? 'file' : 'files';
  lines.push(
    `Scanned ${scanned} ${files}: ${findings.length} to migrate, ${review.length} to review. No files were changed.`,
  );
  return `${lines.join('\n')}\n`;
}

/** Runs the CLI and returns its exit status. */
function main(argv) {
  let options;
  let result;
  try {
    options = parseArguments(argv);
    if (options.list) {
      process.stdout.write(`${JSON.stringify(symbolMap(), null, 2)}\n`);
      return 0;
    }
    result = auditPaths(options.paths);
  } catch (error) {
    if (!(error instanceof UsageError)) throw error;
    process.stderr.write(`${error.message}\n${USAGE}\n`);
    return 2;
  }
  process.stdout.write(options.json ? `${JSON.stringify(result, null, 2)}\n` : formatText(result));
  return result.findings.length || result.review.length ? 1 : 0;
}

process.exitCode = main(process.argv.slice(2));
