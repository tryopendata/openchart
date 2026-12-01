import type { ResolvedChromeLogo } from '../types/layout';
import type { ThemeLogo } from '../types/spec';
import { isSafeLogoSource, readLogoSize } from './logo-source';

/** Resolve safe logo dimensions and its horizontal chrome position. */
export function resolveChromeLogo(
  logo: ThemeLogo | null,
  width: number,
  padding: number,
): ResolvedChromeLogo | undefined {
  if (!logo || !isSafeLogoSource(logo.src) || !Number.isFinite(logo.height) || logo.height <= 0)
    return undefined;
  const intrinsic = readLogoSize(logo.src);
  const logoWidth = intrinsic
    ? (logo.height * intrinsic.width) / intrinsic.height
    : (logo.width ?? logo.height);
  if (!Number.isFinite(logoWidth) || logoWidth <= 0) return undefined;
  const position = logo.position ?? 'bottom-right';
  return {
    href: logo.src,
    x: position.endsWith('left') ? padding : width - padding - logoWidth,
    y: 0,
    width: logoWidth,
    height: logo.height,
    position,
    ...(logo.alt !== undefined ? { alt: logo.alt } : {}),
  };
}
