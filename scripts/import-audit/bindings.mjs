/** Find named imports, module bindings and their uses in one TypeScript syntax tree. */
import ts from 'typescript';
import { AUDITED_SOURCES, GUIDE, INTERNAL_ENTRIES, REMOVED } from './catalog.mjs';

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

// Resolve local bindings without following the consumer's imports or loading its project.
function bindNamespace(audit, name, source) {
  if (/\.(?:vue|svelte)$/.test(audit.sourceFile.fileName)) {
    flagReview(audit, name, source, 'Check this namespace in the template and other script blocks.');
  }
  if (!audit.checker) {
    const options = { noLib: true, noResolve: true, types: [], allowJs: true, allowNonTsExtensions: true };
    const host = ts.createCompilerHost(options);
    host.getSourceFile = file => file === audit.sourceFile.fileName ? audit.sourceFile : undefined;
    const program = ts.createProgram([audit.sourceFile.fileName], options, host);
    audit.checker = program.getTypeChecker();
  }
  const symbol = audit.checker.getSymbolAtLocation(name);
  if (!symbol) return flagReview(audit, name, source, 'Could not resolve this namespace binding.');
  audit.namespaces.set(symbol, source);
}

const contracts = new Map([
  ['registerChartRenderer', 'Use a supported renderer key and keep the disposer. Check registrations restored by re-registering.'],
  ['clearRenderers', 'Clearing now preserves built-ins. Dispose individual registrations for scoped cleanup.'],
  ['validateSpec', 'Review reads of normalized. After a valid result, use spec and handle wrapped rows and inherited channels.'],
  ['ValidationResult', 'Replace normalized with spec after narrowing valid. The spec is the authored input.'],
]);

/** Keep changed contracts in manual review, separate from removed names. */
function flagRemoved(audit, node, source, name, kind, extra = {}) {
  const removed = REMOVED.get(`${source} ${name}`);
  if (!removed) {
    const reason = contracts.get(name);
    if (reason && !source.endsWith('-core')) flagReview(audit, node, source, reason);
    return;
  }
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
  if (bindings && ts.isNamespaceImport(bindings)) bindNamespace(audit, bindings.name, source);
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
    return bindNamespace(audit, parent.name, source);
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
  else if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference)) {
    const source = node.moduleReference.expression.text;
    if (INTERNAL_ENTRIES.includes(source)) flagInternal(audit, node, source);
    if (AUDITED_SOURCES.has(source)) bindNamespace(audit, node.name, source);
  } else if (ts.isImportTypeNode(node)) visitImportType(audit, node);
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
  if (ts.isNamespaceImport(parent) || ts.isImportEqualsDeclaration(parent) || ts.isVariableDeclaration(parent)) return parent.name === node;
  if (ts.isPropertyAssignment(parent)) return parent.name === node;
  return ts.isBindingElement(parent) && parent.propertyName === node;
}

/** Second pass: reads of namespace bindings collected by the first pass. */
function followNamespaces(audit, node) {
  const symbol = node.parent && ts.isShorthandPropertyAssignment(node.parent)
    ? audit.checker.getShorthandAssignmentValueSymbol(node.parent)
    : ts.isIdentifier(node) && audit.checker.getSymbolAtLocation(node);
  const source = audit.namespaces.get(symbol);
  if (source && !isNameSlot(node)) {
    const { parent } = node;
    if (ts.isQualifiedName(parent))
      flagRemoved(audit, parent.right, source, parent.right.text, 'namespace', { typeOnly: true });
    else visitModuleObject(audit, node, source, 'namespace');
  }
  ts.forEachChild(node, (next) => followNamespaces(audit, next));
}

/** Audits one parsed script and returns its findings and the uses that need review. */
export function auditScript(code, file, lineOffset) {
  const kind = /\.(?:[cm]?jsx?|tsx)$/.test(file) ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const sourceFile = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true, kind);
  const audit = createAudit(sourceFile, file, lineOffset);
  collectModuleUses(audit, sourceFile);
  if (audit.namespaces.size) followNamespaces(audit, sourceFile);
  return { findings: audit.findings, review: audit.review };
}
