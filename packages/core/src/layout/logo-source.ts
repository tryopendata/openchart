/**
 * Whether a logo data URL is safe to paint via <image href> or <img src> only.
 * The payload is not sanitized; renderers must attribute-escape the source.
 */
export function isSafeLogoSource(src: string): boolean {
  return (
    /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(src) ||
    /^data:image\/svg\+xml(;[cC][hH][aA][rR][sS][eE][tT]=[uU][tT][fF]-8)?(;base64)?,/.test(src)
  );
}

function positiveSize(width: number, height: number): { width: number; height: number } | null {
  return Number.isFinite(width) && width > 0 && Number.isFinite(height) && height > 0
    ? { width, height }
    : null;
}

/** Read intrinsic PNG IHDR or SVG root dimensions without a DOM. */
export function readLogoSize(src: string): { width: number; height: number } | null {
  if (!isSafeLogoSource(src)) return null;
  const comma = src.indexOf(',');
  const header = src.slice(0, comma);
  const payload = src.slice(comma + 1);
  let decoded: string;
  try {
    decoded = header.endsWith(';base64') ? atob(payload) : decodeURIComponent(payload);
  } catch (error) {
    // Malformed image data has no intrinsic size; layout uses the authored fallback.
    if (
      error instanceof URIError ||
      (error instanceof Error && error.name === 'InvalidCharacterError')
    )
      return null;
    throw error;
  }
  if (header === 'data:image/png;base64') {
    if (
      decoded.length < 24 ||
      decoded.slice(0, 8) !== '\x89PNG\r\n\x1a\n' ||
      decoded.slice(12, 16) !== 'IHDR'
    )
      return null;
    const bytes = Uint8Array.from(decoded.slice(16, 24), (char) => char.charCodeAt(0));
    const view = new DataView(bytes.buffer);
    return positiveSize(view.getUint32(0), view.getUint32(4));
  }
  const root = /<svg\b([^>]*)>/i.exec(decoded.replace(/<!--[\s\S]*?-->/g, ''))?.[1];
  if (root === undefined) return null;
  const attr = (name: string) =>
    new RegExp(`\\s${name}\\s*=\\s*(["'])(.*?)\\1`, 'i').exec(root)?.[2];
  const dimension = (value: string | undefined) =>
    value && /^\s*\d*\.?\d+(?:e[+-]?\d+)?(?:px)?\s*$/i.test(value) ? Number.parseFloat(value) : 0;
  const explicit = positiveSize(dimension(attr('width')) || 0, dimension(attr('height')) || 0);
  if (explicit) return explicit;
  const viewBox = attr('viewBox')
    ?.trim()
    .split(/[\s,]+/)
    .map(Number);
  return viewBox?.length === 4 && viewBox.every(Number.isFinite)
    ? positiveSize(viewBox[2], viewBox[3])
    : null;
}
