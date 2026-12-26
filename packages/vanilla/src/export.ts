/**
 * Export utilities: serialize charts to SVG, PNG, JPG, or CSV.
 *
 * - SVG: serializes the rendered DOM element via XMLSerializer
 * - SVG with fonts: async version that embeds @font-face data URIs
 * - PNG: renders SVG to canvas, then extracts as Blob
 * - JPG: same as PNG but with JPEG compression and background fill
 * - CSV: converts a data array to comma-separated text
 */

import { embedFonts } from './font-embed';

export { embedFonts } from './font-embed';

import type { ResolvedTheme } from '@opendata-ai/openchart-core';
import { concreteExportTheme } from './export-theme';
import { prepareSettledExportTheme } from './theme-style-block';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** Font bytes to embed in an exported SVG or PNG, instead of finding them in the page's stylesheets. */
export interface ExportFont {
  family: string;
  /** CSS weight (400, 'bold') or inclusive variable-font range ('100 900').
   * Defaults to 400; invalid weights and reversed ranges also use 400.
   * A matching single weight takes precedence; otherwise the narrowest range wins. */
  weight?: number | string;
  /** Defaults to 'normal'. */
  style?: 'normal' | 'italic';
  data: ArrayBuffer | Uint8Array;
  /** Defaults to 'woff2'. */
  format?: 'woff2' | 'woff' | 'truetype' | 'opentype';
}

/** A font the export uses but could not embed. */
export interface FontEmbedWarning {
  family: string;
  weight: string;
  style: string;
  /** `no-source`: no @font-face rule or `fonts` entry; `fetch-failed`: its URL did not load;
   *  `unsupported-source`: loaded through the FontFace API or a source the export cannot read. */
  reason: 'no-source' | 'fetch-failed' | 'unsupported-source';
  url?: string;
}

/** Options for SVG serialization and font embedding. */
export interface SVGExportOptions {
  /** Fonts to embed. A family/weight/style given here wins over one found in the page. */
  fonts?: ExportFont[];
  /** Called once per font the export uses but could not embed. */
  onFontWarning?: (warning: FontEmbedWarning) => void;
  /** Embed fonts as base64 data URIs in the SVG. Defaults to true. */
  embedFonts?: boolean;
  /**
   * Resolved theme to inline as a `<style>` block, so class-based fills (metric
   * cells, eyebrow dot, legend text, endpoint labels) survive
   * serialization away from the page stylesheet. Omit to skip — a chart whose
   * chrome is all inline-filled exports fine without it. References resolve to
   * concrete values first; one only a page could resolve (a variable with no
   * fallback, `currentColor`) rejects with an `ExportRequestError`.
   */
  theme?: ResolvedTheme;
}

export interface PNGExportOptions extends SVGExportOptions {
  /** DPI scaling factor. Defaults to 2 for retina-quality output. */
  dpi?: number;
  /**
   * Concrete CSS color painted behind the chart, which draws its own background on top.
   * JPG falls back to the chart's background, then white. PNG and WebP keep the chart's
   * alpha when omitted.
   */
  backgroundColor?: string;
  /**
   * Color space of the encoded file. Defaults to `display-p3` where the browser supports it,
   * otherwise `srgb`. Use `srgb` when the file goes somewhere that drops color profiles.
   */
  colorSpace?: 'srgb' | 'display-p3';
}

/** Options for the lossy raster formats. */
export interface LossyExportOptions extends PNGExportOptions {
  /** Encoder quality from 0 to 1 for JPG and WebP; PNG ignores it. Defaults to 0.92. */
  quality?: number;
}

export type JPGExportOptions = LossyExportOptions;

export type WEBPExportOptions = LossyExportOptions;

/** The raster formats `toBlob` encodes, with the MIME type each asks for. */
const RASTER_MIME = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' } as const;

/** A raster format the canvas encodes. */
export type RasterFormat = keyof typeof RASTER_MIME;

const RASTER_NAMES: Record<RasterFormat, string> = { png: 'PNG', jpg: 'JPEG', webp: 'WebP' };

/**
 * The browser's canvas cannot encode `format`: `toBlob` handed back `received` instead (Safari
 * returns a PNG for WebP). Thrown so callers can hide the format or fall back without matching
 * message text.
 */
export class ExportFormatUnsupportedError extends Error {
  override readonly name = 'ExportFormatUnsupportedError';

  constructor(
    readonly format: RasterFormat,
    readonly received: string,
  ) {
    super(
      `This browser cannot encode ${RASTER_NAMES[format]}: canvas.toBlob returned ${received || 'an untyped blob'}.${format === 'png' ? '' : ' Export PNG instead.'}`,
    );
  }
}

// ---------------------------------------------------------------------------
// Dimension parsing
// ---------------------------------------------------------------------------

/**
 * Extract dimensions from an SVG element, trying width/height attributes
 * first, then falling back to viewBox.
 */
export function getSVGDimensions(svg: SVGElement): { width: number; height: number } {
  const w = parseFloat(svg.getAttribute('width') || '');
  const h = parseFloat(svg.getAttribute('height') || '');
  if (w && h) return { width: w, height: h };

  const vb = svg.getAttribute('viewBox');
  if (vb) {
    const parts = vb.split(/[\s,]+/).map(Number);
    if (parts.length >= 4 && parts[2] && parts[3]) {
      return { width: parts[2], height: parts[3] };
    }
  }

  return { width: 600, height: 400 };
}

/**
 * Ensure an SVG string has explicit width/height attributes.
 *
 * When an SVG only has a viewBox (no width/height), browsers loading it as
 * an Image blob may use 300x150 as the intrinsic size instead of the viewBox
 * dimensions. This causes clipping at non-1x DPI scaling. Injecting explicit
 * width/height into the root <svg> tag fixes the intrinsic size.
 */
export function ensureSVGDimensions(svgString: string, width: number, height: number): string {
  // If the <svg> already has a width attribute, leave it alone
  if (/^<svg[^>]*\swidth\s*=/.test(svgString)) return svgString;
  // Inject width and height right after <svg
  return svgString.replace(/^(<svg)/, `$1 width="${width}" height="${height}"`);
}

// ---------------------------------------------------------------------------
// Font embedding
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// SVG background color
// ---------------------------------------------------------------------------

/** A paint a canvas can flood-fill with: not `none`, transparent, `currentColor` or a pattern. */
const isOpaquePaint = (paint: string | null | undefined): paint is string =>
  !!paint && !/^(none|transparent|currentcolor|url\()/i.test(paint.trim());

/**
 * Read the backdrop rect directly in the SVG. Falls back to
 * `fallback`, then white, when the chart has no opaque background, which
 * matters for formats that can't carry alpha (JPEG, GIF).
 *
 * Pass the resolved theme's `colors.background` as `fallback` when the caller
 * has one: canvas mark mode suppresses the SVG background rect (the canvas
 * paints it), so without it a dark chart would flood-fill white. A transparent
 * theme background falls through to white.
 */
export function getSVGBackgroundColor(svgElement: SVGElement, fallback?: string): string {
  const rect = Array.from(svgElement.children).find((el) => el.tagName.toLowerCase() === 'rect');
  const fill = rect?.getAttribute('fill');
  if (isOpaquePaint(fill)) return fill;
  return isOpaquePaint(fallback) ? fallback : '#ffffff';
}

// ---------------------------------------------------------------------------
// SVG export
// ---------------------------------------------------------------------------

/**
 * Serialize an SVG element to an XML string.
 *
 * @param svgElement - The rendered SVG element to serialize.
 * @returns The SVG markup as a string.
 */
export function exportSVG(svgElement: SVGElement): string {
  // Export a clean snapshot without changing the live chart's focus/selection.
  // Every SVG and raster path serializes here, including font-embedded exports.
  const clone = svgElement.cloneNode(true) as SVGElement;
  for (const control of clone.querySelectorAll(
    '.oc-selection-overlay, .oc-anchor-handle, .oc-connector-handle',
  ))
    control.remove();
  clone.classList.remove('oc-note-active');
  for (const element of clone.querySelectorAll('.oc-note-active')) {
    element.classList.remove('oc-note-active');
  }
  if (!clone.getAttribute('xmlns')) {
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  }
  const serializer = new XMLSerializer();
  return serializer.serializeToString(clone);
}

/**
 * Serialize an SVG element with embedded fonts to an XML string.
 *
 * Collects font-family declarations from the SVG's text elements,
 * finds matching @font-face rules in the page's stylesheets, fetches
 * the font files, and embeds them as base64 data URIs. The resulting
 * SVG is self-contained and renders correctly without external fonts.
 *
 * @param svgElement - The rendered SVG element to serialize.
 * @param options - Export options.
 * @returns A Promise resolving to the SVG markup as a string.
 */
export async function exportSVGWithFonts(
  svgElement: SVGElement,
  options?: SVGExportOptions,
): Promise<string> {
  const theme = options?.theme && concreteExportTheme(options.theme);
  const clone = svgElement.cloneNode(true) as SVGElement;
  const shouldEmbed = options?.embedFonts ?? true;
  prepareSettledExportTheme(svgElement, clone, theme, !!theme);
  if (shouldEmbed) {
    await embedFonts(clone, options);
  }
  return exportSVG(clone);
}

// ---------------------------------------------------------------------------
// Raster export (PNG / JPG / WebP)
// ---------------------------------------------------------------------------

/**
 * Cache the one-time probe for Display P3 canvas support. Rendering raster
 * exports into a display-p3 canvas makes toBlob embed a wide-gamut color profile
 * (verified: an sRGB PNG has no iCCP chunk; a display-p3 PNG does — and JPEG
 * upgrades from an sRGB to a P3 profile; WebP's profile is not verified), so the export matches the on-screen
 * chart instead of reading as an untagged/sRGB image that looks washed out on
 * P3 displays.
 */
let p3Supported: boolean | undefined;

function supportsDisplayP3(): boolean {
  if (p3Supported !== undefined) return p3Supported;
  try {
    const probe = document.createElement('canvas');
    const ctx = probe.getContext('2d', { colorSpace: 'display-p3' }) as
      | (CanvasRenderingContext2D & { getContextAttributes?: () => { colorSpace?: string } })
      | null;
    p3Supported = !!ctx && ctx.getContextAttributes?.().colorSpace === 'display-p3';
  } catch {
    p3Supported = false;
  }
  return p3Supported;
}

/**
 * Create a 2D context in the widest color space the runtime supports, unless
 * the caller asks for sRGB. A display-p3 canvas is what makes toBlob embed the
 * profile. Callers that read pixels back for a non-color-managed sink (GIF
 * quantization) must NOT rely on the default — they must read back in sRGB
 * explicitly.
 */
function getExportContext(
  canvas: HTMLCanvasElement,
  colorSpace?: PNGExportOptions['colorSpace'],
): CanvasRenderingContext2D {
  const ctx =
    colorSpace !== 'srgb' && supportsDisplayP3()
      ? canvas.getContext('2d', { colorSpace: 'display-p3' })
      : canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context not available');
  }
  return ctx;
}

/**
 * Draw a serialized SVG string onto a canvas at DPI scaling.
 *
 * Shared by PNG, JPG and WebP export and per-frame GIF rendering: loads the SVG string
 * as an Image via an object URL, draws it into a `width*dpi × height*dpi`
 * canvas, and hands the canvas back once painted. The caller decides how to
 * read the result (toBlob for PNG, JPG and WebP, getImageData for GIF frames).
 *
 * An optional `prepare` hook runs before drawing the image, used to paint a
 * background behind the chart.
 *
 * @param svgString - Serialized SVG markup (should already carry width/height).
 * @param width - Logical width in CSS pixels.
 * @param height - Logical height in CSS pixels.
 * @param dpi - Device pixel ratio scaling factor.
 * @param prepare - Optional pre-draw hook receiving the 2D context before it is scaled.
 * @param colorSpace - Canvas color space. Defaults to Display P3 where supported.
 * @returns A Promise resolving to the painted canvas.
 */
export function rasterizeSVGToCanvas(
  svgString: string,
  width: number,
  height: number,
  dpi: number,
  prepare?: (ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement) => void,
  colorSpace?: PNGExportOptions['colorSpace'],
): Promise<HTMLCanvasElement> {
  if (!width || !height) {
    throw new Error(`SVG has zero dimensions (width=${width}, height=${height})`);
  }

  const canvas = document.createElement('canvas');
  canvas.width = width * dpi;
  canvas.height = height * dpi;

  const ctx = getExportContext(canvas, colorSpace);

  prepare?.(ctx, canvas);
  ctx.scale(dpi, dpi);

  const img = new Image();
  const blob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);

  return new Promise<HTMLCanvasElement>((resolve, reject) => {
    img.onload = () => {
      ctx.drawImage(img, 0, 0, width, height);
      URL.revokeObjectURL(url);
      resolve(canvas);
    };

    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(
        new Error(
          `Failed to load SVG as image (width=${width}, height=${height}, svgLength=${svgString.length})`,
        ),
      );
    };

    img.src = url;
  });
}

/**
 * Serialize an SVG element (optionally embedding fonts) into a canvas-ready
 * string with explicit width/height. Shared by the raster exporters.
 */
async function prepareRasterSVG(
  svgElement: SVGElement,
  shouldEmbed: boolean,
  options?: SVGExportOptions,
): Promise<{ svgString: string; width: number; height: number }> {
  const { width, height } = getSVGDimensions(svgElement);
  const theme = options?.theme && concreteExportTheme(options.theme);
  const clone = svgElement.cloneNode(true) as SVGElement;
  // Inline the theme style block so class-based fills survive the detach from
  // the page stylesheet. A given theme wins over the source's inline tokens.
  prepareSettledExportTheme(svgElement, clone, theme, !!theme);
  if (shouldEmbed) {
    await embedFonts(clone, options);
  }
  const svgString = ensureSVGDimensions(exportSVG(clone), width, height);
  return { svgString, width, height };
}

/**
 * Encode a painted canvas as `format`. Rejects when `toBlob` returns nothing, and with
 * {@link ExportFormatUnsupportedError} when the browser hands back another type.
 */
function canvasToBlob(
  canvas: HTMLCanvasElement,
  format: RasterFormat,
  quality?: number,
): Promise<Blob> {
  const mime = RASTER_MIME[format];
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (result) => {
        if (!result) reject(new Error('Canvas toBlob returned null'));
        else if (result.type !== mime)
          reject(new ExportFormatUnsupportedError(format, result.type));
        else resolve(result);
      },
      mime,
      quality,
    );
  });
}

/**
 * The requested export background, or undefined when there is none or a canvas can't parse it.
 * An unusable color logs a warning, so the export matches one without the option.
 */
export function usableBackground(color: string | undefined): string | undefined {
  if (!color) return undefined;
  const ctx = document.createElement('canvas').getContext('2d');
  // Without a canvas the export itself reports the problem.
  if (!ctx) return color;
  // A canvas ignores a fillStyle it can't parse and keeps the last one.
  const parsedOver = (previous: string) => {
    ctx.fillStyle = previous;
    ctx.fillStyle = color;
    return ctx.fillStyle;
  };
  if (parsedOver('#000000') === parsedOver('#ffffff')) return color;
  console.warn(
    `[openchart] Export backgroundColor "${color}" is not a concrete CSS color and was ignored.`,
  );
  return undefined;
}

/**
 * Prepare, rasterize and encode an SVG element: the one pipeline behind every raster format.
 * `fallbackBackground` is painted first, for a format that can't carry alpha.
 */
async function exportRaster(
  svgElement: SVGElement,
  format: RasterFormat,
  options: LossyExportOptions | undefined,
  fallbackBackground?: string,
): Promise<Blob> {
  const dpi = options?.dpi ?? 2;
  const shouldEmbed = options?.embedFonts ?? true;
  const { svgString, width, height } = await prepareRasterSVG(svgElement, shouldEmbed, options);
  const fills = [fallbackBackground, usableBackground(options?.backgroundColor)];
  const canvas = await rasterizeSVGToCanvas(
    svgString,
    width,
    height,
    dpi,
    (ctx, cv) => {
      // Runs before ctx.scale, so fills use the raw canvas size.
      for (const color of fills) {
        if (!color) continue;
        ctx.fillStyle = color;
        ctx.fillRect(0, 0, cv.width, cv.height);
      }
    },
    options?.colorSpace,
  );
  return canvasToBlob(canvas, format, format === 'png' ? undefined : (options?.quality ?? 0.92));
}

/**
 * Render an SVG element to a PNG Blob via a canvas.
 *
 * Embeds fonts by default so the exported image matches on-screen rendering.
 * Set `embedFonts: false` to skip font embedding for faster exports.
 *
 * @param svgElement - The rendered SVG element.
 * @param options - Optional DPI scaling, background, color space, and font embedding.
 * @returns A Promise resolving to the PNG Blob.
 */
export async function exportPNG(svgElement: SVGElement, options?: PNGExportOptions): Promise<Blob> {
  return exportRaster(svgElement, 'png', options);
}

/**
 * Render an SVG element to a JPEG Blob via a canvas.
 *
 * Same pipeline as exportPNG but outputs JPEG with configurable quality.
 * The canvas is filled with the chart's background color (under any
 * `backgroundColor`) before drawing to avoid transparent backgrounds rendering as black in JPEG format.
 *
 * @param svgElement - The rendered SVG element.
 * @param options - Optional DPI scaling, JPEG quality, background, color space, and font embedding.
 * @returns A Promise resolving to the JPEG Blob.
 */
export async function exportJPG(svgElement: SVGElement, options?: JPGExportOptions): Promise<Blob> {
  return exportRaster(svgElement, 'jpg', options, getSVGBackgroundColor(svgElement));
}

/**
 * Render an SVG element to a WebP Blob via a canvas.
 *
 * Same pipeline as exportPNG, so a transparent background stays transparent
 * unless `backgroundColor` is set, with lossy quality like exportJPG. Rejects with
 * {@link ExportFormatUnsupportedError} in browsers that cannot encode WebP (Safari).
 *
 * @param svgElement - The rendered SVG element.
 * @param options - Optional DPI scaling, WebP quality, background, color space, and font embedding.
 * @returns A Promise resolving to the WebP Blob.
 */
export async function exportWEBP(
  svgElement: SVGElement,
  options?: WEBPExportOptions,
): Promise<Blob> {
  return exportRaster(svgElement, 'webp', options);
}

// ---------------------------------------------------------------------------
// CSV export
// ---------------------------------------------------------------------------

/**
 * Convert an array of data objects to a CSV string.
 *
 * Uses the keys from the first row as column headers.
 * Values are quoted if they contain commas, quotes, or newlines.
 *
 * @param data - Array of row objects.
 * @returns CSV-formatted string.
 */
export function exportCSV(data: Record<string, unknown>[]): string {
  if (data.length === 0) return '';

  const headers = Object.keys(data[0]);
  const rows = [headers.map(csvEscape).join(',')];

  for (const row of data) {
    const values = headers.map((h) => csvEscape(String(row[h] ?? '')));
    rows.push(values.join(','));
  }

  return rows.join('\n');
}

function csvEscape(value: string): string {
  if (value.includes(',') || value.includes('"') || value.includes('\n') || value.includes('\r')) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}
