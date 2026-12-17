/** Turn explicit export styles into standalone values without reading the page. */
import { cssTokenDefault, type ResolvedTheme } from '@opendata-ai/openchart-core';
import { CSS_TOKEN_NAMES, HOST_ROLES, type HostRole } from '@opendata-ai/openchart-core/internal';
import { substitutePaintReferences } from '@opendata-ai/openchart-engine/internal';
import { unresolvedPaintError } from './static-paint';
import {
  acceptsStyleLeaf,
  checkedStyleLeaves,
  leafPointer,
  readThemeLeaf,
  styleRolePath,
  type ThemeLeafPath,
} from './theme-style-block';

/** Copy `value` with the leaf at `path` replaced, leaving the input untouched. */
export function withLeaf(target: unknown, path: ThemeLeafPath, value: unknown): unknown {
  if (path.length === 0) return value;
  const [key, ...rest] = path;
  const base = (target !== null && typeof target === 'object' ? target : {}) as Record<
    PropertyKey,
    unknown
  >;
  const copy = (Array.isArray(base) ? [...base] : { ...base }) as Record<PropertyKey, unknown>;
  copy[key] = withLeaf(base[key], rest, value);
  return copy;
}

const REFERENCE = /var\(|\bcurrentcolor\b/i;
const REFERENCE_KINDS: ReadonlySet<HostRole['kind']> = new Set(['color', 'surface', 'family']);

/** The leaf a referenced custom property reads: a serialized role, or a registered color or family. */
function referencePath(name: string): ThemeLeafPath | undefined {
  const role = (HOST_ROLES as Record<string, HostRole>)[name];
  if (role && !REFERENCE_KINDS.has(role.kind)) return undefined;
  return styleRolePath(name) ?? role?.path;
}

/**
 * Make each accepted explicit leaf concrete. A role reference reads the
 * explicit leaf for that role, else `base`'s (the committed theme beneath it),
 * else the role's token default; a leaf naming its own role reads `base`.
 * Other variables take their fallback. What only a page could supply (a
 * variable with no fallback, `currentColor`, a cycle) is reported by its
 * pointer under the export options, such as `/theme/colors/text`.
 */
export function resolveStyleReferences(
  accepted: readonly { path: ThemeLeafPath; value: unknown }[],
  base: (path: ThemeLeafPath) => unknown,
  mode: 'light' | 'dark',
) {
  const authored = new Map(accepted.map(({ path, value }) => [leafPointer(path), value]));
  const visiting = new Set<string>();
  const within = (key: string, resolve: () => string | undefined) => {
    if (visiting.has(key)) return undefined;
    visiting.add(key);
    try {
      return resolve();
    } finally {
      visiting.delete(key);
    }
  };
  const resolveText = (
    text: string,
    at: ThemeLeafPath,
    explicitLayer: boolean,
  ): string | undefined =>
    substitutePaintReferences(text, {
      keepExternal: false,
      isRole: () => true,
      role: (name) => {
        const path = referencePath(name);
        if (!path) return undefined;
        const pointer = leafPointer(path);
        const explicitRole = explicitLayer && pointer !== leafPointer(at);
        const own = explicitRole ? authored.get(pointer) : undefined;
        if (typeof own === 'string')
          return within(`explicit${pointer}`, () => resolveText(own, path, true));
        const value = base(path);
        if (typeof value === 'string')
          return within(`base${pointer}`, () => resolveText(value, path, false));
        return CSS_TOKEN_NAMES.includes(name) ? cssTokenDefault(name, mode) : undefined;
      },
    })?.text;

  const leaves: { path: ThemeLeafPath; value: unknown }[] = [];
  const unresolved: { path: string; expression: string }[] = [];
  const refused: ThemeLeafPath[] = [];
  for (const { path, value } of accepted) {
    if (typeof value !== 'string' || !REFERENCE.test(value)) {
      leaves.push({ path, value });
      continue;
    }
    const pointer = leafPointer(path);
    const resolved = within(`explicit${pointer}`, () => resolveText(value, path, true));
    if (resolved === undefined) unresolved.push({ path: `/theme${pointer}`, expression: value });
    else if (acceptsStyleLeaf(path, resolved)) leaves.push({ path, value: resolved });
    else refused.push(path);
  }
  return { leaves, unresolved, refused };
}

/**
 * A directly exported theme with its references made concrete, since the
 * detached file has no page CSS. A reference to a role the theme leaves out
 * reads the role's token default. Project only the checked leaves consumed by the
 * style block. Spreading the input could invoke a rejected getter a second time.
 *
 * @throws {ExportRequestError} When an explicit leaf needs page CSS.
 */
export function concreteExportTheme(theme: ResolvedTheme): ResolvedTheme {
  const { accepted, invalid } = checkedStyleLeaves(theme);
  const isDark = readThemeLeaf(theme, ['isDark']) === true;
  const { leaves, unresolved, refused } = resolveStyleReferences(
    accepted,
    () => undefined,
    isDark ? 'dark' : 'light',
  );
  if (unresolved.length) throw unresolvedPaintError('Export', unresolved);
  let concrete: unknown = { isDark };
  for (const { path, value } of leaves) concrete = withLeaf(concrete, path, value);
  // Preserve the style block's warning for rejected optional leaves too.
  for (const path of [...invalid, ...refused]) concrete = withLeaf(concrete, path, null);
  return concrete as ResolvedTheme;
}
