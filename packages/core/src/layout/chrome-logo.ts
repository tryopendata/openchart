import type { ResolvedChromeLogo } from '../types/layout';
import type { ThemeLogo } from '../types/spec';
import { isSafeLogoSource, readLogoSize } from './logo-source';

// Leave enough room for a short headline before moving the logo above the text.
const MIN_CHROME_TEXT_WIDTH = 120;

/** Resolve logo dimensions, contained inside the padded chrome width. */
export function resolveChromeLogo(
  logo: ThemeLogo | null,
  width: number,
  padding: number,
): ResolvedChromeLogo | undefined {
  if (
    !logo ||
    typeof logo !== 'object' ||
    Array.isArray(logo) ||
    typeof logo.src !== 'string' ||
    !isSafeLogoSource(logo.src) ||
    !Number.isFinite(logo.height) ||
    logo.height <= 0 ||
    (logo.width !== undefined && (!Number.isFinite(logo.width) || logo.width <= 0))
  )
    return undefined;
  const intrinsic = readLogoSize(logo.src);
  const logoWidth = intrinsic
    ? (logo.height * intrinsic.width) / intrinsic.height
    : (logo.width ?? logo.height);
  const availableWidth = width - padding * 2;
  if (!Number.isFinite(logoWidth) || logoWidth <= 0 || availableWidth <= 0) return undefined;
  const scale = Math.min(1, availableWidth / logoWidth);
  const resolvedWidth = Math.min(logoWidth, availableWidth);
  const position =
    logo.position === 'top-left' || logo.position === 'top-right' || logo.position === 'bottom-left'
      ? logo.position
      : 'bottom-right';
  return {
    href: logo.src,
    x: position.endsWith('left') ? padding : width - padding - resolvedWidth,
    y: 0,
    width: resolvedWidth,
    height: logo.height * scale,
    position,
    ...(typeof logo.alt === 'string' ? { alt: logo.alt } : {}),
  };
}

/** Reserve a top logo beside text, or on its own row when text would be squeezed. */
export function planTopLogo(
  logo: ResolvedChromeLogo | undefined,
  padding: number,
  gap: number,
  textWidth: number,
): {
  logo?: ResolvedChromeLogo;
  before: number;
  beside: number;
  height: number;
} {
  if (!logo?.position.startsWith('top')) return { before: 0, beside: 0, height: 0 };
  const ownRow =
    logo.position === 'top-left' || textWidth - logo.width - gap < MIN_CHROME_TEXT_WIDTH;
  return {
    logo: { ...logo, y: padding },
    before: ownRow ? logo.height + gap : 0,
    beside: ownRow ? 0 : logo.width + gap,
    height: logo.height,
  };
}

/** Reserve the attribution row, moving a wide logo below the brand rather than out of bounds. */
export function planBottomRightLogo(
  logo: ResolvedChromeLogo | undefined,
  brandWidth: number,
  brandHeight: number,
  contentWidth: number,
  gap: number,
  y: number,
): {
  logo?: ResolvedChromeLogo;
  reservedWidth: number;
  height: number;
  ownRow: boolean;
  brandShift: number;
} {
  if (logo?.position !== 'bottom-right')
    return { reservedWidth: 0, height: brandHeight, ownRow: false, brandShift: 0 };
  const ownRow = brandWidth > 0 && brandWidth + gap + logo.width > contentWidth;
  return {
    logo: { ...logo, y: y + (ownRow ? brandHeight + gap : 0) },
    reservedWidth: ownRow ? 0 : logo.width + gap,
    height: ownRow ? brandHeight + gap + logo.height : Math.max(brandHeight, logo.height),
    ownRow,
    brandShift: ownRow || brandWidth === 0 ? 0 : logo.width + gap,
  };
}

/** Reserve a bottom-left logo on its own row after the footer content. */
export function planBottomLeftLogo(
  logo: ResolvedChromeLogo | undefined,
  contentBottom: number,
  gap: number,
  hasFooter: boolean,
): { logo?: ResolvedChromeLogo; height: number } {
  if (logo?.position !== 'bottom-left') return { height: 0 };
  const before = hasFooter ? gap : 0;
  return { logo: { ...logo, y: contentBottom + before }, height: before + logo.height };
}
