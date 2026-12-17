/** Follow local declaration references that shape an export without appearing in a barrel. */
import ts from 'typescript';

/**
 * Return dependencies in declaration order, visiting recursive aliases only once.
 * Public references have their own inventory entries. External library types are outside
 * the versioned OpenChart surface.
 */
export function privateDependencies(checker, root, ownerOf, published) {
  const seen = new Set([root]);
  const dependencies = [];

  function include(name) {
    const reference = checker.getSymbolAtLocation(name);
    if (!reference) return;
    const target = reference.flags & ts.SymbolFlags.Alias
      ? checker.getAliasedSymbol(reference)
      : reference;
    if (seen.has(target) || !target.declarations?.length) return;
    seen.add(target);
    if (target.flags & ts.SymbolFlags.TypeParameter) return;
    const owner = ownerOf(target.declarations[0].getSourceFile().fileName);
    if (owner.startsWith('npm:')) return;
    const entry = published.get(`${owner}:${target.name}`);
    if (entry && sameDeclaration(entry.symbol, target)) return;
    dependencies.push(target);
    for (const declaration of target.declarations) visit(declaration);
  }

  function visit(node) {
    if (ts.isTypeReferenceNode(node)) include(node.typeName);
    if (ts.isExpressionWithTypeArguments(node)) include(node.expression);
    if (ts.isTypeQueryNode(node)) include(node.exprName);
    if (ts.isImportTypeNode(node) && node.qualifier) include(node.qualifier);
    if (ts.isComputedPropertyName(node)) include(node.expression);
    ts.forEachChild(node, visit);
  }

  for (const declaration of root.declarations) visit(declaration);
  return dependencies;
}

/** NodeNext and bundler programs can give one declaration two different symbols. */
function sameDeclaration(left, right) {
  if (left === right) return true;
  const [a] = left.declarations;
  const [b] = right.declarations;
  return a.getSourceFile().fileName === b.getSourceFile().fileName && a.pos === b.pos;
}
