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
import { prepareSettledExportTheme } from './theme-style-block';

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

/** Family renderers own terminal geometry and playback. Encoding uses only that scene. */
export function exportSettled(
  format: ImageFormat,
  live: SVGElement,
  terminal: SVGElement,
  layout: { theme: ResolvedTheme; animation?: ResolvedAnimation },
  options?: LossyExportOptions | GIFExportOptions,
): string | Promise<string> | Promise<Blob> {
  const resolved = { ...options, theme: options?.theme ?? layout.theme };
  prepareSettledExportTheme(live, terminal, resolved.theme, !!options?.theme);
  if (terminal.classList.contains('oc-barlist') && options?.theme)
    terminal.style.color = 'var(--oc-text)';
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
