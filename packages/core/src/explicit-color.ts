/** Source-aware decisions shared by the compiler and the renderers. */
import { hasLeaf } from './theme/resolution/host';
import { sourcesOf } from './theme/resolution/pipeline';
import type { ResolvedTheme } from './types/theme';

/** True even when an authored or publisher color equals its built-in default. */
export function hasExplicitColor(
  theme: ResolvedTheme,
  key: keyof ResolvedTheme['colors'],
): boolean {
  const path = ['colors', key];
  return hasLeaf(theme._authored, path) || hasLeaf(sourcesOf(theme)?.host.tree, path);
}
