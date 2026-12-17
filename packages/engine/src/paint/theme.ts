/**
 * Resolves paint expressions inside the authored theme sources of one scope.
 * A reference to another role follows that role's effective value in the
 * scope; a reference to the leaf's own role reads the next lower source, down
 * to the host snapshot and built-in defaults. Cycles leave the leaf unresolved.
 */
import type { HostThemeDefaults, ThemeConfig } from '@opendata-ai/openchart-core';
import { jsonPointer } from '@opendata-ai/openchart-core';
import { resolveThemeScope } from '@opendata-ai/openchart-core/internal';
import type { PaintEdit } from './copy-on-write';
import { withEdits } from './copy-on-write';
import { containsCssInjection } from './css-text';
import { hasPaintReference, needsColorConversion } from './expression';
import { type PaintField, type PaintPath, paintField, visitThemePaintFields } from './fields';
import { type PaintExpressionResolver, resolvePaintExpression } from './resolve';
import {
  authoredRoleValue,
  isPaintRole,
  type PaintMode,
  type PaintRoles,
  resolvedRoleValues,
  roleAtThemePath,
} from './roles';

/** An authored paint value that could not be made concrete. */
export interface UnresolvedPaint {
  /** JSON Pointer to the authored field, such as `/encoding/color/value` or `/options/theme/colors/text`. */
  path: string;
  expression: string;
}

/** One authored theme and the path it was authored at, for reports. */
export interface ThemeSource {
  theme: ThemeConfig | undefined;
  at: PaintPath;
}

/** The checked scope the sources resolve in. */
export interface ThemeScopeInput {
  hostTheme?: HostThemeDefaults;
  darkMode?: boolean;
  resolver?: PaintExpressionResolver;
}

export interface ThemePaint {
  /** Edits per source, relative to that source's theme object. */
  edits: PaintEdit[][];
  unresolved: UnresolvedPaint[];
  /** The scope's effective role values after resolution. */
  roles: PaintRoles;
}

/**
 * True for a color field holding a safe expression to resolve for this mode.
 * Inside a theme, light and dark keys only appear as pair halves, and only the
 * active half is resolved.
 */
export function isExpressionField(
  field: PaintField,
  mode: PaintMode,
): field is PaintField & { value: string } {
  const { value, path, kind, themeAt } = field;
  if (kind !== 'color' || typeof value !== 'string') return false;
  if ((!hasPaintReference(value) && !needsColorConversion(value)) || containsCssInjection(value))
    return false;
  const last = path[path.length - 1];
  return themeAt === undefined || (last !== 'light' && last !== 'dark') || last === mode;
}

interface Pass {
  themes: (ThemeConfig | undefined)[];
  edits: PaintEdit[][];
  unresolved: UnresolvedPaint[];
}

/** Resolve every expression in the sources once, reading unauthored roles from `derived`. */
function resolvePass(
  sources: readonly ThemeSource[],
  scope: ThemeScopeInput,
  base: PaintRoles,
  derived: PaintRoles,
): Pass {
  const mode: PaintMode = scope.darkMode ? 'dark' : 'light';
  const top = sources.length - 1;
  const roleValue = (name: string, from: number, visited: Set<string>): string | undefined => {
    for (let level = from; level >= 0; level--) {
      const leaf = authoredRoleValue(sources[level].theme, name, mode);
      if (typeof leaf !== 'string') continue;
      if (containsCssInjection(leaf)) return undefined;
      if (!hasPaintReference(leaf)) return leaf;
      const key = `${name}@${level}`;
      if (visited.has(key)) return undefined;
      return resolveLeaf(leaf, name, level, new Set(visited).add(key));
    }
    // Below every authored source: built-ins and host for a self reference,
    // otherwise the derived value the authored sources produce.
    return from === top ? derived[name] : base[name];
  };
  const resolveLeaf = (
    text: string,
    self: string | undefined,
    level: number,
    visited: Set<string>,
  ) =>
    resolvePaintExpression(text, {
      isRole: isPaintRole,
      role: (name) => roleValue(name, name === self ? level - 1 : top, visited),
      roles: derived,
      resolver: scope.resolver,
    });

  const pass: Pass = { themes: [], edits: [], unresolved: [] };
  sources.forEach(({ theme, at }, level) => {
    const edits: PaintEdit[] = [];
    if (theme)
      visitThemePaintFields(theme as Record<string, unknown>, [], (...args) => {
        const field = paintField(...args);
        if (!isExpressionField(field, mode)) return;
        const role = roleAtThemePath(field.path);
        const visited = new Set(role ? [`${role}@${level}`] : []);
        const value = resolveLeaf(field.value, role, level, visited);
        if (value !== undefined) edits.push({ path: field.path, value });
        else
          pass.unresolved.push({
            path: jsonPointer(...at, ...field.path),
            expression: field.value,
          });
      });
    pass.edits.push(edits);
    pass.themes.push(withEdits(theme, edits));
  });
  return pass;
}

/**
 * Resolve the expressions in an ordered list of authored theme sources (spec
 * theme, then option theme) for one scope, and report the scope's effective
 * role values. Sources are never modified.
 *
 * @throws {Error} What `resolveThemeScope` throws for a removed theme form, such as a bare chrome string.
 */
export function resolveThemePaint(
  sources: readonly [ThemeSource, ThemeSource],
  scope: ThemeScopeInput,
): ThemePaint {
  const mode: PaintMode = scope.darkMode ? 'dark' : 'light';
  const rolesFor = (themes: readonly (ThemeConfig | undefined)[]) =>
    resolvedRoleValues(
      resolveThemeScope({
        specTheme: themes[0],
        theme: themes[1],
        hostTheme: scope.hostTheme,
        darkMode: scope.darkMode,
      }),
      mode,
    );
  const authored = sources.map((source) => source.theme);
  let expressions = false;
  for (const theme of authored)
    if (theme)
      visitThemePaintFields(theme as Record<string, unknown>, [], (...args) => {
        const field = paintField(...args);
        expressions ||= isExpressionField(field, mode);
      });
  if (!expressions) return { edits: [[], []], unresolved: [], roles: rolesFor(authored) };

  const base = rolesFor([]);
  let pass = resolvePass(sources, scope, base, base);
  // An expression may name a role the authored values derive, such as a fill
  // that follows an authored stroke; resolve once more against those.
  pass = resolvePass(sources, scope, base, rolesFor(pass.themes));
  return { edits: pass.edits, unresolved: pass.unresolved, roles: rolesFor(pass.themes) };
}
