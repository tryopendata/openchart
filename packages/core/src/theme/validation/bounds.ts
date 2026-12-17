/**
 * Numeric limits shared by the theme checks and the role registry. Bounds are
 * inclusive unless marked. A value outside its bound is dropped as an invalid
 * override, so the next lower source supplies that role.
 */

/** Inclusive numeric range for a theme leaf. */
export interface Bounds {
  readonly min: number;
  readonly max: number;
  /** When set, `min` itself is out of range. */
  readonly exclusiveMin?: boolean;
}

/** Font sizes in CSS pixels. Zero would hide the text and break line measurement. */
export const FONT_SIZE: Bounds = { min: 1, max: 512 };

/** Signed character spacing in CSS pixels. */
export const TRACKING: Bounds = { min: -16, max: 64 };

/** Font weights, the range CSS accepts for `font-weight`. */
export const FONT_WEIGHT: Bounds = { min: 1, max: 1000 };

/** Line height multipliers. */
export const LINE_HEIGHT: Bounds = { min: 0.5, max: 10 };

/** Spacing, radii and rule dimensions in CSS pixels. Zero is a valid explicit choice. */
export const SPACE: Bounds = { min: 0, max: 4096 };

/** Logo dimensions in CSS pixels; a logo needs a box larger than zero. */
export const LOGO_SIZE: Bounds = { min: 0, max: 4096, exclusiveMin: true };
