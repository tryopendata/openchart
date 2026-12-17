/** Common request checks and encoding for mounts that can draw a settled SVG. */
import type { ResolvedAnimation, ResolvedTheme } from '@opendata-ai/openchart-core';
import {
  exportJPG,
  exportPNG,
  exportSVG,
  exportSVGWithFonts,
  exportWEBP,
  type LossyExportOptions,
} from './export';
import type { GIFExportOptions } from './export-gif';
import { exportEntranceGIF } from './export-gif-lazy';
import { ExportRequestError } from './export-request-error';
import { resolveStyleReferences, withLeaf } from './export-theme';
import { unresolvedPaintError } from './static-paint';
import {
  checkedStyleLeaves,
  leafPointer,
  prepareSettledExportTheme,
  readThemeLeaf,
} from './theme-style-block';

export { ExportRequestError } from './export-request-error';

type ImageFormat = 'svg' | 'svg-with-fonts' | 'png' | 'jpg' | 'webp' | 'gif';

/**
 * Check an export request before any rendering work: the format first, then readiness.
 *
 * @throws {ExportRequestError} `UNKNOWN_FORMAT` for a format the mount cannot encode
 * (`csv` only where `csv` is set), then `NOT_READY` when nothing is rendered or the mount is destroyed.
 */
export function assertExportRequest(
  format: unknown,
  live: SVGElement | null,
  csv = false,
): asserts live is SVGElement {
  if (
    !(csv && format === 'csv') &&
    !['svg', 'svg-with-fonts', 'png', 'jpg', 'webp', 'gif'].includes(format as string)
  ) {
    const label = typeof format === 'string' ? format : typeof format;
    throw new ExportRequestError('UNKNOWN_FORMAT', `Unsupported export format: ${label}`);
  }
  if (!live) throw new ExportRequestError('NOT_READY', 'Chart is not rendered yet');
}

/**
 * The theme a settled export serializes: the committed layout theme, or an
 * explicit one whose unusable leaves take the committed values. Callers type
 * the explicit theme, but plain JavaScript can pass anything, so it is
 * checked leaf by leaf with the shared theme checks and never spliced raw. A
 * leaf the explicit theme leaves out keeps the committed one, and references
 * resolve to concrete values, since a detached file has no page CSS.
 *
 * @throws {ExportRequestError} `UNRESOLVED_PAINT` when an explicit leaf needs page CSS,
 * naming each leaf by its pointer under the export options (`/theme/colors/text`).
 */
export function resolveExportTheme(explicit: unknown, committed: ResolvedTheme): ResolvedTheme {
  if (explicit === undefined) return committed;
  const usable = explicit !== null && typeof explicit === 'object' && !Array.isArray(explicit);
  if (!usable) {
    console.warn(
      `[openchart] The export theme must be a resolved theme object, not ${explicit === null ? 'null' : typeof explicit}; using the chart theme instead.`,
    );
    return committed;
  }
  const { invalid, accepted } = checkedStyleLeaves(explicit);
  const dark = readThemeLeaf(explicit, ['isDark']);
  const isDark = typeof dark === 'boolean' ? dark : committed.isDark === true;
  const { leaves, unresolved, refused } = resolveStyleReferences(
    accepted,
    (path) => readThemeLeaf(committed, path),
    isDark ? 'dark' : 'light',
  );
  if (unresolved.length) throw unresolvedPaintError('Export', unresolved);
  const fallbacks = [...invalid, ...refused];
  if (fallbacks.length)
    console.warn(
      `[openchart] Export theme leaves were invalid and use the chart theme instead: ${fallbacks.map(leafPointer).join(', ')}.`,
    );
  let theme: unknown = committed;
  for (const { path, value } of leaves) theme = withLeaf(theme, path, value);
  if (typeof dark === 'boolean') theme = withLeaf(theme, ['isDark'], dark);
  return theme as ResolvedTheme;
}

/**
 * Encode a settled scene. Family renderers own its geometry and playback; this
 * owns its appearance, which comes from the committed layout or the caller's
 * explicit theme and never from the live page.
 */
export function exportSettled(
  format: ImageFormat,
  live: SVGElement,
  terminal: SVGElement,
  layout: { theme: ResolvedTheme; animation?: ResolvedAnimation },
  options?: LossyExportOptions | GIFExportOptions,
): string | Promise<string> | Promise<Blob> {
  const explicit = options?.theme !== undefined;
  const resolved = { ...options, theme: resolveExportTheme(options?.theme, layout.theme) };
  prepareSettledExportTheme(live, terminal, resolved.theme, explicit);
  // Interactive tracks paint `currentColor`, which a detached file only gets from the root.
  if (terminal.classList.contains('oc-barlist')) terminal.style.color = 'var(--oc-text)';
  switch (format) {
    case 'svg':
      return exportSVG(terminal);
    case 'svg-with-fonts':
      return exportSVGWithFonts(terminal, resolved);
    case 'png':
      return exportPNG(terminal, resolved);
    case 'jpg':
      return exportJPG(terminal, resolved);
    case 'webp':
      return exportWEBP(terminal, resolved);
    case 'gif':
      return exportEntranceGIF(terminal, layout.animation, resolved);
  }
}
