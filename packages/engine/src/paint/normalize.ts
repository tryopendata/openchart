/**
 * Paint normalization for one render: a copy of the spec and option theme with
 * authored paint expressions resolved to concrete paints. The theme sources
 * resolve first, then every other paint field reads the scope's final roles.
 * Concrete CSS colors (`oklch()`, `color-mix()` of concrete colors, named
 * colors) are kept as written. The inputs are never modified, and nothing is
 * copied when nothing resolves.
 */
import type { CompileOptions, ThemeConfig } from '@opendata-ai/openchart-core';
import { jsonPointer } from '@opendata-ai/openchart-core';
import { checkThemeOverrides } from '@opendata-ai/openchart-core/internal';
import { checkThemeSources } from '../compile/theme-sources';
import { type PaintEdit, withEdits } from './copy-on-write';
import { needsColorConversion } from './expression';
import {
  isRecord,
  type PaintField,
  type PaintPath,
  paintField,
  valueAt,
  visitPaintFields,
  visitThemePaintFields,
} from './fields';
import { type PaintExpressionResolver, resolvePaintExpression } from './resolve';
import { isPaintRole, type PaintMode, type PaintRoles } from './roles';
import { isExpressionField, resolveThemePaint, type UnresolvedPaint } from './theme';

export type { PaintExpressionResolver } from './resolve';
export type { UnresolvedPaint } from './theme';

/** The scope a spec's paint resolves in: the same theme inputs its compile receives. */
export interface PaintScopeOptions extends Pick<CompileOptions, 'theme' | 'hostTheme'> {
  /** True for the dark scope. */
  darkMode?: boolean;
  /** Resolves publisher variables and `currentColor` against a page. Without one, `var()` fallbacks apply. */
  resolveExpression?: PaintExpressionResolver;
}

export interface NormalizedPaint<S> {
  /** The spec with resolved paints, or the input itself when nothing changed. */
  spec: S;
  /** The option theme with resolved paints, or `options.theme` itself when nothing changed. */
  theme: ThemeConfig | undefined;
  /** Fields left as authored because they need a value only a page can supply, or form a cycle. */
  unresolved: UnresolvedPaint[];
}

/** Where the theme owning a spec's scope was authored: the root, else a layer's first leaf. */
function specThemePath(spec: Record<string, unknown>, at: PaintPath = []): PaintPath | undefined {
  if (isRecord(spec.theme)) return [...at, 'theme'];
  const first = Array.isArray(spec.layer) ? spec.layer[0] : undefined;
  return isRecord(first) ? specThemePath(first, [...at, 'layer', 0]) : undefined;
}

/** An authored theme as its check keeps it, so only leaves validation accepts are resolved. */
function checkedThemeAt(spec: Record<string, unknown>, path: PaintPath): ThemeConfig | undefined {
  return checkThemeOverrides(valueAt(spec, path), jsonPointer(...path)).value;
}

/**
 * Every spec paint field holding an expression, once per path. A theme leaf
 * counts only when its theme check accepts it, so the normalized spec fails
 * validation exactly where the authored one does. Undefined when the spec
 * contains itself.
 */
function specExpressions(spec: Record<string, unknown>, mode: PaintMode): PaintField[] | undefined {
  const fields = new Map<string, PaintField>();
  const themes = new Map<string, ThemeConfig | undefined>();
  const cyclic = visitPaintFields(spec, (...args) => {
    const field = paintField(...args);
    if (!isExpressionField(field, mode)) return;
    const { path, themeAt } = field;
    if (themeAt !== undefined) {
      const at = jsonPointer(...path.slice(0, themeAt));
      if (!themes.has(at)) themes.set(at, checkedThemeAt(spec, path.slice(0, themeAt)));
      if (valueAt(themes.get(at), path.slice(themeAt)) !== field.value) return;
    }
    fields.set(jsonPointer(...path), field);
  });
  return cyclic ? undefined : [...fields.values()];
}

function hasThemeExpression(theme: unknown, mode: PaintMode): boolean {
  let found = false;
  if (isRecord(theme))
    visitThemePaintFields(theme, [], (...args) => {
      const field = paintField(...args);
      found ||= isExpressionField(field, mode);
    });
  return found;
}

/** Resolve spec fields outside the scope's own theme against the final roles. */
function resolveSpecFields(
  fields: readonly PaintField[],
  roles: PaintRoles,
  resolver: PaintExpressionResolver | undefined,
): { edits: PaintEdit[]; unresolved: UnresolvedPaint[] } {
  const scope = { isRole: isPaintRole, role: (name: string) => roles[name], roles, resolver };
  const edits: PaintEdit[] = [];
  const unresolved: UnresolvedPaint[] = [];
  for (const { path, value } of fields) {
    const expression = value as string;
    const resolved = resolvePaintExpression(expression, scope);
    if (resolved === undefined) unresolved.push({ path: jsonPointer(...path), expression });
    else edits.push({ path, value: resolved });
  }
  return { edits, unresolved };
}

/**
 * Resolve the paint expressions in `spec` and `options.theme` for one render.
 *
 * Registered roles (`var(--oc-text)`) read the scope's effective values; a
 * theme leaf naming its own role reads the next lower source. Other variables
 * and `currentColor` go to `resolveExpression` when supplied, then fall back
 * to their `var()` fallback. Gradients, conditions, scale ranges and palette
 * pairs keep their structure, with each field resolved where it was authored;
 * only the active half of a light/dark pair is resolved. `data` is never read.
 * An unresolved field keeps its authored text and is listed in `unresolved`.
 * Text validation would reject is left as authored, so validating the copy
 * reports the same errors as validating the input. Themes are checked before
 * they resolve, so a removed theme form is left for validation too. A spec
 * that contains itself (a layer listing its parent, a palette holding itself)
 * is returned as authored with nothing resolved: validation rejects it with
 * the cycle's path, and a copy would move that path.
 */
export function normalizePaint<S>(spec: S, options: PaintScopeOptions = {}): NormalizedPaint<S> {
  return normalizeForCompile(spec, options);
}

/** The compiler also needs paths for colors that only CSS can compute. */
export function normalizeForCompile<S>(
  spec: S,
  options: PaintScopeOptions,
  cssOnly?: UnresolvedPaint[],
): NormalizedPaint<S> {
  const mode: PaintMode = options.darkMode ? 'dark' : 'light';
  const root = isRecord(spec) ? spec : {};
  const checked = checkThemeSources(options);
  const fields = specExpressions(root, mode);
  if (!fields || (!fields.length && !hasThemeExpression(checked.theme, mode)))
    return { spec, theme: options.theme, unresolved: [] };

  const themeAt = specThemePath(root);
  const themes = resolveThemePaint(
    [
      { theme: themeAt && checkedThemeAt(root, themeAt), at: themeAt ?? ['theme'] },
      { theme: checked.theme, at: ['options', 'theme'] },
    ],
    {
      hostTheme: checked.hostTheme,
      darkMode: options.darkMode,
      resolver: options.resolveExpression,
    },
  );
  const outside = fields.filter(
    ({ path }) => !themeAt?.every((segment, index) => path[index] === segment),
  );
  const marks = resolveSpecFields(outside, themes.roles, options.resolveExpression);
  const themeEdits = themes.edits[0].map(({ path, value }) => ({
    path: [...(themeAt ?? []), ...path],
    value,
  }));
  function changed(source: unknown, edits: PaintEdit[], prefix: string[] = []) {
    return edits.filter(({ path, value }) => {
      if (cssOnly && needsColorConversion(value))
        cssOnly.push({ path: jsonPointer(...prefix, ...path), expression: value });
      return valueAt(source, path) !== value;
    });
  }
  return {
    spec: isRecord(spec) ? withEdits(spec, changed(spec, [...themeEdits, ...marks.edits])) : spec,
    // Checked leaves keep their authored paths, so edits land on the original
    // themes and the compiler still reports the leaves the check dropped.
    theme: withEdits(options.theme, changed(options.theme, themes.edits[1], ['options', 'theme'])),
    unresolved: [...themes.unresolved, ...marks.unresolved],
  };
}
