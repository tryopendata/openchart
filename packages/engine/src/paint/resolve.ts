/**
 * Resolves one authored paint expression to a concrete paint: registered roles
 * from the scope, then the page (through an injected resolver) for variables
 * and `currentColor` the scope doesn't know, then simple `var()` fallbacks.
 */
import { containsCssInjection } from './css-text';
import { hasPaintReference, needsColorConversion, substitute } from './expression';
import type { PaintRoles } from './roles';

/**
 * Resolves what only a page can: publisher variables, `currentColor` and
 * expressions built on them. Receives the expression with registered roles
 * already substituted, plus the effective role values for the scope. Returns a
 * concrete paint, or undefined when it cannot resolve one.
 */
export type PaintExpressionResolver = (
  expression: string,
  roles: Readonly<Record<string, string>>,
) => string | undefined;

/** How names in one expression resolve. */
export interface ExpressionScope {
  /** True for a registered paint role. */
  isRole(name: string): boolean;
  /** A role's concrete value, or undefined when it cannot resolve. */
  role(name: string): string | undefined;
  /** The effective role values handed to `resolver`. */
  roles: PaintRoles;
  resolver?: PaintExpressionResolver;
}

/** The longest authored color text theme validation accepts. */
const MAX_PAINT_LENGTH = 512;

/** A usable paint: non-empty, self-contained, within the validated length and safe to write into a style. */
function isConcretePaint(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.trim() !== '' &&
    value.length <= MAX_PAINT_LENGTH &&
    !hasPaintReference(value) &&
    !containsCssInjection(value)
  );
}

/**
 * The concrete paint for `expression`, or undefined when a reference has no
 * value and no usable fallback. A page resolver is asked first for anything the
 * scope can't settle; when it declines, `var()` fallbacks apply as they would in
 * a standalone document.
 */
export function resolvePaintExpression(
  expression: string,
  scope: ExpressionScope,
): string | undefined {
  const { isRole, role, resolver } = scope;
  if (resolver) {
    const kept = substitute(expression, { isRole, role, keepExternal: true });
    if (kept && !kept.external && !needsColorConversion(kept.text))
      return isConcretePaint(kept.text) ? kept.text : undefined;
    const resolved = kept ? resolver(kept.text, scope.roles) : undefined;
    if (isConcretePaint(resolved)) return resolved;
  }
  const standalone = substitute(expression, { isRole, role, keepExternal: false });
  return isConcretePaint(standalone?.text) ? standalone.text : undefined;
}
