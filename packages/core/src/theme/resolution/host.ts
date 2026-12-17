/**
 * Reads a checked host snapshot through the registry's typed paths. Host
 * values are concrete for the selected mode, so they sit above the mode's
 * built-in defaults and below every authored source, and are never adapted.
 */

import { HOST_ROLES, type HostThemeDefaults } from '../../styles/host-roles';
import type { ThemeBase } from '../../types/theme';
import { mergeThemeObjects } from '../merge';

type Branch = Record<string | number, unknown>;

/** Publisher defaults arranged at their theme paths. */
export interface HostLayer {
  /** Leaves at their typed paths. Palette slots are sparse arrays. */
  readonly tree: Branch;
  /** Reference surface for neutral ink and knockouts; it never paints. A transparent one changes nothing. */
  readonly surface?: string;
}

const EMPTY: HostLayer = { tree: {} };

function setAtPath(tree: Branch, path: readonly (string | number)[], value: unknown): void {
  let node = tree;
  path.forEach((segment, depth) => {
    if (depth === path.length - 1) {
      node[segment] = value;
      return;
    }
    node[segment] ??= typeof path[depth + 1] === 'number' ? [] : {};
    node = node[segment] as Branch;
  });
}

/** Arrange a checked snapshot by theme path. An absent or empty snapshot is an empty layer. */
export function hostLayer(host: HostThemeDefaults | undefined): HostLayer {
  if (!host) return EMPTY;
  const tree: Branch = {};
  let surface: string | undefined;
  for (const [name, role] of Object.entries(HOST_ROLES)) {
    const value = host[name as keyof HostThemeDefaults];
    if (value === undefined) continue;
    if (role.path.length === 0) surface = String(value);
    else setAtPath(tree, role.path, value);
  }
  return surface === undefined ? { tree } : { tree, surface };
}

/** True when the layer holds a value at the path. */
export function hasLeaf(tree: unknown, path: readonly (string | number)[]): boolean {
  let node = tree;
  for (const segment of path) {
    if (node === null || typeof node !== 'object') return false;
    node = (node as Branch)[segment];
  }
  return node !== undefined;
}

function applySlots(theme: ThemeBase, strokes: string[] = [], fills: string[] = []) {
  const categorical = [...theme.colors.categorical];
  const categoricalFill = [...theme.colors.categoricalFill];
  strokes.forEach((stroke, slot) => {
    categorical[slot] = stroke;
    // An isolated stroke supplies its own fill unless the host gave one.
    if (fills[slot] === undefined) categoricalFill[slot] = stroke;
  });
  fills.forEach((fill, slot) => {
    categoricalFill[slot] = fill;
  });
  return { categorical, categoricalFill };
}

/** Lay host values over a mode's defaults without touching either input. */
export function applyHostLayer(theme: ThemeBase, layer: HostLayer): ThemeBase {
  const { colors, ...rest } = layer.tree as { colors?: Branch } & Branch;
  if (!colors && Object.keys(rest).length === 0) return theme;
  const { categorical, categoricalFill, ...scalars } = (colors ?? {}) as Branch & {
    categorical?: string[];
    categoricalFill?: string[];
  };
  const merged = mergeThemeObjects(theme, { ...rest, colors: scalars });
  if (!categorical && !categoricalFill) return merged;
  return {
    ...merged,
    colors: { ...merged.colors, ...applySlots(merged, categorical, categoricalFill) },
  };
}
