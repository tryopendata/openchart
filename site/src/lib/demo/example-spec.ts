/** Reads a single complete chart literal from a documentation example without executing it. */
import type { VizSpec } from "@opendata-ai/openchart-core";
import ts from "typescript";
import { collectSpecProblems } from "./validate";

const scriptKinds = new Map([
  ["js", ts.ScriptKind.JS],
  ["javascript", ts.ScriptKind.JS],
  ["jsx", ts.ScriptKind.JSX],
  ["ts", ts.ScriptKind.TS],
  ["typescript", ts.ScriptKind.TS],
  ["tsx", ts.ScriptKind.TSX],
]);

export function exampleSpec(language: string, body: string): VizSpec | undefined {
  if (typeof language !== "string" || typeof body !== "string") return undefined;
  const lang = language.trim().toLowerCase();
  const expression = lang === "json" ? jsonExpression(body) : specInitializer(lang, body);
  if (!expression) return undefined;
  const spec = literalValue(expression);
  if (spec === undefined || collectSpecProblems(spec).length > 0) return undefined;
  return spec as VizSpec;
}

function jsonExpression(body: string): ts.Expression | undefined {
  // TypeScript accepts looser syntax than JSON. Check strict syntax first, then
  // use the same literal reader so duplicate keys don't silently overwrite data.
  try {
    JSON.parse(body);
  } catch (error) {
    if (error instanceof SyntaxError) return undefined;
    throw error;
  }
  const statement = ts.parseJsonText("example.json", body).statements[0];
  return statement && ts.isExpressionStatement(statement) ? statement.expression : undefined;
}

function componentScript(body: string) {
  const match = /<script(?=\s|>)([^>]*)>([\s\S]*?)<\/script\s*>/i.exec(body);
  if (!match || /<script(?=\s|>)/i.test(body.slice(match.index + match[0].length)))
    return undefined;
  const before = body.slice(0, match.index).trim();
  if (before && !/^<template\b[^>]*>[\s\S]*<\/template>$/i.test(before)) return undefined;
  const [, attributes = "", text = ""] = match;
  if (/\bsrc\b/i.test(attributes)) return undefined;
  const language = /\blang\s*=\s*["']?([\w-]+)/i.exec(attributes)?.[1] ?? "js";
  return { text, kind: scriptKinds.get(language.toLowerCase()) };
}

function specInitializer(language: string, body: string): ts.Expression | undefined {
  const script =
    language === "vue" || language === "svelte"
      ? componentScript(body)
      : { text: body, kind: scriptKinds.get(language) };
  if (!script?.kind) return undefined;
  const source = ts.createSourceFile(
    "example",
    script.text,
    ts.ScriptTarget.Latest,
    true,
    script.kind,
  );
  // The parser recovers partial trees after syntax errors. Its diagnostics are
  // present on the parsed file but omitted from TypeScript's public interface.
  const { parseDiagnostics } = source as ts.SourceFile & { parseDiagnostics: ts.Diagnostic[] };
  if (parseDiagnostics.length) return undefined;

  let candidate: ts.VariableDeclaration | undefined;
  for (const statement of source.statements) {
    if (!ts.isVariableStatement(statement)) continue;
    if (statement.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.DeclareKeyword))
      continue;
    const list = statement.declarationList;
    if (!(list.flags & ts.NodeFlags.Const)) continue;
    for (const declaration of list.declarations) {
      if (!ts.isIdentifier(declaration.name) || declaration.name.text !== "spec") continue;
      if (candidate) return undefined;
      candidate = declaration;
    }
  }
  if (!candidate?.initializer || hasAmbiguousUse(source, candidate)) return undefined;
  return candidate.initializer;
}

// A const can still be mutated. Only recognize direct uses by the components
// and library calls shown in the guides, skipping aliases and other bindings.
const specConsumer =
  /^(?:(?:create|compile)(?:Chart|Table|Graph|Sankey|TileMap|GeoMap|BarList|Race)|renderStaticSVG|createAnnotationEditContext)$/;

function hasAmbiguousUse(source: ts.SourceFile, candidate: ts.VariableDeclaration): boolean {
  function visit(node: ts.Node): boolean {
    if (node === candidate) return false;
    if (!ts.isIdentifier(node) || node.text !== "spec")
      return ts.forEachChild(node, visit) ?? false;
    const parent = node.parent;
    if (ts.isJsxAttribute(parent)) {
      const value = parent.initializer;
      return (
        !value ||
        !ts.isJsxExpression(value) ||
        !value.expression ||
        !ts.isIdentifier(value.expression) ||
        value.expression.text !== "spec"
      );
    }
    if (ts.isJsxExpression(parent)) return false;
    if (ts.isCallExpression(parent) && ts.isIdentifier(parent.expression)) {
      return !specConsumer.test(parent.expression.text);
    }
    return true;
  }
  return visit(source);
}

// Undefined means the whole expression is unsupported, even inside a nested row.
function literalValue(node: ts.Expression): unknown {
  if (
    ts.isParenthesizedExpression(node) ||
    ts.isAsExpression(node) ||
    ts.isSatisfiesExpression(node) ||
    ts.isTypeAssertionExpression(node)
  ) {
    return literalValue(node.expression);
  }
  if (ts.isStringLiteralLike(node)) return node.text;
  if (node.kind === ts.SyntaxKind.TrueKeyword) return true;
  if (node.kind === ts.SyntaxKind.FalseKeyword) return false;
  if (node.kind === ts.SyntaxKind.NullKeyword) return null;
  if (ts.isNumericLiteral(node)) {
    const value = Number(node.text);
    return Number.isFinite(value) ? value : undefined;
  }
  if (ts.isPrefixUnaryExpression(node) && ts.isNumericLiteral(node.operand)) {
    const value = Number(node.operand.text);
    if (!Number.isFinite(value)) return undefined;
    if (node.operator === ts.SyntaxKind.MinusToken) return -value;
    if (node.operator === ts.SyntaxKind.PlusToken) return value;
  }
  if (ts.isArrayLiteralExpression(node)) {
    const items = node.elements.map(literalValue);
    return items.includes(undefined) ? undefined : items;
  }
  if (ts.isObjectLiteralExpression(node)) {
    const result: Record<string, unknown> = {};
    for (const property of node.properties) {
      if (!ts.isPropertyAssignment(property)) return undefined;
      const { name, initializer } = property;
      if (!ts.isIdentifier(name) && !ts.isStringLiteral(name) && !ts.isNumericLiteral(name))
        return undefined;
      if (name.text === "__proto__" || Object.hasOwn(result, name.text)) return undefined;
      const value = literalValue(initializer);
      if (value === undefined) return undefined;
      result[name.text] = value;
    }
    return result;
  }
  return undefined;
}
