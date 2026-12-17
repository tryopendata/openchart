/**
 * The registered paint roles: the color and surface entries of the host role
 * registry, by public CSS name. Maps role names to theme paths and reads their
 * values from a resolved theme or an authored theme source.
 */
import type { ResolvedTheme, ThemeConfig } from '@opendata-ai/openchart-core';
import { cssTokenDefault } from '@opendata-ai/openchart-core';
import { CSS_TOKEN_NAMES, HOST_ROLES, type HostRole } from '@opendata-ai/openchart-core/internal';
import { isRecord, type PaintPath, valueAt } from './fields';

export type PaintMode = 'light' | 'dark';

/** Concrete paint values by role name, such as `{ '--oc-text': '#1b2025' }`. */
export type PaintRoles = Readonly<Record<string, string>>;

/** Paint roles with their typed paths; the surface role has an empty path. */
function paintRoles(): [string, HostRole][] {
  return (Object.entries(HOST_ROLES) as [string, HostRole][]).filter(
    ([, role]) => role.kind === 'color' || role.kind === 'surface',
  );
}

/**
 * Every paint role's value in a resolved theme. A role the theme leaves unset
 * (an optional color) takes its stylesheet default for the mode; a series slot
 * past the end of a shorter palette has no value.
 */
export function resolvedRoleValues(theme: ResolvedTheme, mode: PaintMode): PaintRoles {
  const roles: Record<string, string> = {};
  for (const [name, role] of paintRoles()) {
    const value = role.path.length ? valueAt(theme, role.path) : theme.colors.neutral.surface;
    if (typeof value === 'string') roles[name] = value;
    else if (CSS_TOKEN_NAMES.includes(name)) roles[name] = cssTokenDefault(name, mode);
  }
  return roles;
}

/**
 * The role a theme leaf sets, given the leaf's path inside the theme. A pair
 * half and the `colors: [...]` shorthand address the same role as the plain leaf.
 */
export function roleAtThemePath(path: PaintPath): string | undefined {
  let leaf = path;
  const last = leaf[leaf.length - 1];
  if (last === 'light' || last === 'dark') leaf = leaf.slice(0, -1);
  if (leaf[0] === 'colors' && typeof leaf[1] === 'number')
    leaf = ['colors', 'categorical', leaf[1]];
  const key = leaf.join('.');
  return paintRoles().find(([, role]) => role.path.length && role.path.join('.') === key)?.[0];
}

/** A role's authored value in one theme source for the mode, with pairs and the palette shorthand unwrapped. */
export function authoredRoleValue(
  theme: ThemeConfig | undefined,
  name: string,
  mode: PaintMode,
): unknown {
  const path = (HOST_ROLES as Record<string, HostRole>)[name]?.path;
  if (!theme || !path?.length) return undefined;
  const value =
    path[1] === 'categorical' && Array.isArray(theme.colors)
      ? theme.colors[path[2] as number]
      : valueAt(theme, path);
  return isRecord(value) ? value[mode] : value;
}

/** True when the role name is a registered paint role. */
export function isPaintRole(name: string): boolean {
  return paintRoles().some(([role]) => role === name);
}
