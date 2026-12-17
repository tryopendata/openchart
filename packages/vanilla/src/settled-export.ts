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
import {
  invalidStyleLeaves,
  leafPointer,
  prepareSettledExportTheme,
  readThemeLeaf,
  type ThemeLeafPath,
} from './theme-style-block';

type ImageFormat = 'svg' | 'svg-with-fonts' | 'png' | 'jpg' | 'webp' | 'gif';

/** A synchronous request error, distinct from a browser encoder failure. */
export class ExportRequestError extends Error {
  override readonly name = 'ExportRequestError';
  constructor(
    readonly code: 'NOT_READY' | 'UNKNOWN_FORMAT',
    message: string,
  ) {
    super(message);
  }
}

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

/** Copy `value` with the leaf at `path` replaced, leaving the input untouched. */
function withLeaf(target: unknown, path: ThemeLeafPath, value: unknown): unknown {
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

/**
 * The theme a settled export serializes: the committed layout theme, or an
 * explicit one whose unusable leaves take the committed values. Callers type
 * the explicit theme, but plain JavaScript can pass anything, so it is
 * checked leaf by leaf with the shared theme checks and never spliced raw.
 */
export function resolveExportTheme(explicit: unknown, committed: ResolvedTheme): ResolvedTheme {
  if (explicit === undefined) return committed;
  const usable = explicit !== null && typeof explicit === 'object' && !Array.isArray(explicit);
  const invalid = usable ? invalidStyleLeaves(explicit) : [];
  if (usable && invalid.length === 0) return explicit as ResolvedTheme;
  console.warn(
    usable
      ? `[openchart] Export theme leaves were invalid and use the chart theme instead: ${invalid.map(leafPointer).join(', ')}.`
      : `[openchart] The export theme must be a resolved theme object, not ${explicit === null ? 'null' : typeof explicit}; using the chart theme instead.`,
  );
  if (!usable) return committed;
  let theme: unknown = explicit;
  for (const path of invalid) theme = withLeaf(theme, path, readThemeLeaf(committed, path));
  if (typeof readThemeLeaf(theme, ['isDark']) !== 'boolean')
    theme = withLeaf(theme, ['isDark'], committed.isDark);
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
