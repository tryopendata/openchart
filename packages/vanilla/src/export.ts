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
import { copyComputedThemeProperties, injectThemeStyleBlock } from './theme-style-block';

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
   * chrome is all inline-filled exports fine without it.
   */
  theme?: ResolvedTheme;
}

export interface PNGExportOptions extends SVGExportOptions {
  /** DPI scaling factor. Defaults to 2 for retina-quality output. */
  dpi?: number;
}

export interface JPGExportOptions extends PNGExportOptions {
  /** JPEG quality from 0 to 1. Defaults to 0.92. */
  quality?: number;
}

export interface WEBPExportOptions extends PNGExportOptions {
  /** WebP quality from 0 to 1. Defaults to 0.92. */
  quality?: number;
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
 * Read the chart's background color from its background rect (the root's
 * first child rect; a nested rect is a mark, a track or a tile). Falls back to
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
  const clone = svgElement.cloneNode(true) as SVGElement;
  copyComputedThemeProperties(svgElement, clone);
  const shouldEmbed = options?.embedFonts ?? true;
  injectThemeStyleBlock(clone, options?.theme);
  if (shouldEmbed) {
    await embedFonts(clone, options);
  }
  return exportSVG(clone);
}

// ---------------------------------------------------------------------------
// Raster export (PNG / JPG)
// ---------------------------------------------------------------------------

/**
 * Cache the one-time probe for Display P3 canvas support. Rendering raster
 * exports into a display-p3 canvas makes toBlob embed a wide-gamut color profile
 * (verified: an sRGB PNG has no iCCP chunk; a display-p3 PNG does — and JPEG
 * upgrades from an sRGB to a P3 profile), so the export matches the on-screen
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
 * Create a 2D context in the widest color space the runtime supports. A
 * display-p3 canvas is what makes toBlob embed the profile. Callers that read
 * pixels back for a non-color-managed sink (GIF quantization) must NOT rely on
 * this — they must read back in sRGB explicitly.
 */
function getExportContext(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const ctx = supportsDisplayP3()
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
 * Shared by PNG/JPG export and per-frame GIF rendering: loads the SVG string
 * as an Image via an object URL, draws it into a `width*dpi × height*dpi`
 * canvas, and hands the canvas back once painted. The caller decides how to
 * read the result (toBlob for PNG/JPG, getImageData for GIF frames).
 *
 * An optional `prepare` hook runs before drawing the image, used by JPG export
 * to fill an opaque background so transparency doesn't render as black.
 *
 * @param svgString - Serialized SVG markup (should already carry width/height).
 * @param width - Logical width in CSS pixels.
 * @param height - Logical height in CSS pixels.
 * @param dpi - Device pixel ratio scaling factor.
 * @param prepare - Optional pre-draw hook receiving the scaled 2D context.
 * @returns A Promise resolving to the painted canvas.
 */
export function rasterizeSVGToCanvas(
  svgString: string,
  width: number,
  height: number,
  dpi: number,
  prepare?: (ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement) => void,
): Promise<HTMLCanvasElement> {
  if (!width || !height) {
    throw new Error(`SVG has zero dimensions (width=${width}, height=${height})`);
  }

  const canvas = document.createElement('canvas');
  canvas.width = width * dpi;
  canvas.height = height * dpi;

  const ctx = getExportContext(canvas);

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
  const clone = svgElement.cloneNode(true) as SVGElement;
  copyComputedThemeProperties(svgElement, clone);
  // Inline the theme style block so class-based fills survive the detach from
  // the page stylesheet. No-op when theme is undefined.
  injectThemeStyleBlock(clone, options?.theme);
  if (shouldEmbed) {
    await embedFonts(clone, options);
  }
  const svgString = ensureSVGDimensions(exportSVG(clone), width, height);
  return { svgString, width, height };
}

/**
 * Render an SVG element to a PNG Blob via a canvas.
 *
 * Embeds fonts by default so the exported image matches on-screen rendering.
 * Set `embedFonts: false` to skip font embedding for faster exports.
 *
 * @param svgElement - The rendered SVG element.
 * @param options - Optional DPI scaling and font embedding.
 * @returns A Promise resolving to the PNG Blob.
 */
export async function exportPNG(svgElement: SVGElement, options?: PNGExportOptions): Promise<Blob> {
  const dpi = options?.dpi ?? 2;
  const shouldEmbed = options?.embedFonts ?? true;
  const { svgString, width, height } = await prepareRasterSVG(svgElement, shouldEmbed, options);
  const canvas = await rasterizeSVGToCanvas(svgString, width, height, dpi);

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((result) => {
      if (result) {
        resolve(result);
      } else {
        reject(new Error('Canvas toBlob returned null'));
      }
    }, 'image/png');
  });
}

/**
 * Render an SVG element to a JPEG Blob via a canvas.
 *
 * Same pipeline as exportPNG but outputs JPEG with configurable quality.
 * The canvas is filled with the chart's background color before drawing
 * to avoid transparent backgrounds rendering as black in JPEG format.
 *
 * @param svgElement - The rendered SVG element.
 * @param options - Optional DPI scaling, JPEG quality, and font embedding.
 * @returns A Promise resolving to the JPEG Blob.
 */
export async function exportJPG(svgElement: SVGElement, options?: JPGExportOptions): Promise<Blob> {
  const dpi = options?.dpi ?? 2;
  const quality = options?.quality ?? 0.92;
  const shouldEmbed = options?.embedFonts ?? true;
  const backgroundColor = getSVGBackgroundColor(svgElement);
  const { svgString, width, height } = await prepareRasterSVG(svgElement, shouldEmbed, options);

  // Fill an opaque background before drawing so transparency doesn't render
  // as black in the JPEG. Runs before ctx.scale, so use the raw canvas size.
  const canvas = await rasterizeSVGToCanvas(svgString, width, height, dpi, (ctx, cv) => {
    ctx.fillStyle = backgroundColor;
    ctx.fillRect(0, 0, cv.width, cv.height);
  });

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (result) => {
        if (result) {
          resolve(result);
        } else {
          reject(new Error('Canvas toBlob returned null'));
        }
      },
      'image/jpeg',
      quality,
    );
  });
}

/**
 * Render an SVG element to a WebP Blob via a canvas.
 *
 * Same pipeline as exportPNG, so a transparent background stays transparent,
 * with lossy quality like exportJPG. Some browsers (Safari) cannot encode WebP
 * and hand back a PNG from `toBlob`; that rejects instead of returning a file
 * whose type does not match its name.
 *
 * @param svgElement - The rendered SVG element.
 * @param options - Optional DPI scaling, WebP quality, and font embedding.
 * @returns A Promise resolving to the WebP Blob.
 */
export async function exportWEBP(
  svgElement: SVGElement,
  options?: WEBPExportOptions,
): Promise<Blob> {
  const dpi = options?.dpi ?? 2;
  const quality = options?.quality ?? 0.92;
  const shouldEmbed = options?.embedFonts ?? true;
  const { svgString, width, height } = await prepareRasterSVG(svgElement, shouldEmbed, options);
  const canvas = await rasterizeSVGToCanvas(svgString, width, height, dpi);

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (result) => {
        if (!result) reject(new Error('Canvas toBlob returned null'));
        else if (result.type !== 'image/webp')
          reject(
            new Error(
              `This browser cannot encode WebP: canvas.toBlob returned ${result.type || 'an untyped blob'}. Export PNG instead.`,
            ),
          );
        else resolve(result);
      },
      'image/webp',
      quality,
    );
  });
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
