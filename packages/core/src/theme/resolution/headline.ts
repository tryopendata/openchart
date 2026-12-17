/**
 * Picks the headline family. The built-in display face leads the title only
 * while nobody chose a family: a headline face from any source wins, and a
 * general family from the author or host replaces the whole stack, headline
 * included.
 */

import type { ThemeConfig } from '../../types/spec';
import type { ThemeBase } from '../../types/theme';
import { DEFAULT_THEME } from '../defaults';
import type { HostLayer } from './host';

/** The built-in headline stack: the display face, then the default body stack. */
export const DEFAULT_HEADLINE_FAMILY =
  '"Schibsted Grotesk Variable", "Schibsted Grotesk", "Inter Variable", Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';

type FamilySource = {
  fonts?: { family?: unknown };
  chrome?: { title?: { fontFamily?: unknown } };
};

function isFamily(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== '';
}

function chosenFamily(sources: readonly (FamilySource | undefined)[], titleOnly: boolean) {
  return sources.some((source) =>
    isFamily(titleOnly ? source?.chrome?.title?.fontFamily : source?.fonts?.family),
  );
}

/**
 * The title family for a merged theme, or undefined when the title should
 * follow the body family.
 *
 * A base resolved earlier carries the built-in headline stack; that counts as
 * a default, not as a chosen face, so an authored family still replaces it.
 * A non-string or blank title family is ignored, as the chrome layout does.
 */
export function headlineFamily(
  merged: ThemeBase,
  base: ThemeBase,
  authored: ThemeConfig | undefined,
  host: HostLayer,
): string | undefined {
  const layers = [authored as FamilySource | undefined, host.tree as FamilySource];
  const baseTitle = base.chrome.title.fontFamily;
  const baseFace = isFamily(baseTitle) && baseTitle !== DEFAULT_HEADLINE_FAMILY;
  if (chosenFamily(layers, true)) return merged.chrome.title.fontFamily;
  if (baseFace) return baseTitle;
  if (chosenFamily(layers, false)) return undefined;
  return base.fonts.family === DEFAULT_THEME.fonts.family ? DEFAULT_HEADLINE_FAMILY : undefined;
}
