/** Check a logo data URL. Safe-source validation is pending; all sources are rejected. */
export function isSafeLogoSource(_src: string): boolean {
  return false;
}

/** Read intrinsic PNG or SVG dimensions. Source decoding is pending. */
export function readLogoSize(_src: string): { width: number; height: number } | null {
  return null;
}
