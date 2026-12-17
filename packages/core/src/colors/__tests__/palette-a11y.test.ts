/**
 * Accessibility contract for the categorical palette.
 *
 * The approved slots are pinned by scripts/verification/live/check-publication.mjs;
 * this file guards contrast and color-vision separation in core, so an edit
 * can't ship something illegible or indistinguishable.
 */

import { describe, expect, it } from 'vitest';
import { adaptTheme } from '../../theme/dark-mode';
import { DEFAULT_THEME } from '../../theme/defaults';
import { resolveTheme } from '../../theme/resolve';
import { type ColorBlindnessType, checkPaletteDistinguishability } from '../colorblind';
import { contrastRatio } from '../contrast';
import {
  CATEGORICAL_EXTENDED_PALETTE,
  CATEGORICAL_FILL_PALETTE,
  CATEGORICAL_FILL_PALETTE_DARK,
  CATEGORICAL_HUES,
  CATEGORICAL_PALETTE,
  CATEGORICAL_PALETTE_DARK,
} from '../palettes';

const WHITE = '#ffffff';
const INK = '#09090b';

const ALL_ARRAYS: Array<[string, readonly string[]]> = [
  ['stroke light', CATEGORICAL_PALETTE],
  ['fill light', CATEGORICAL_FILL_PALETTE],
  ['stroke dark', CATEGORICAL_PALETTE_DARK],
  ['fill dark', CATEGORICAL_FILL_PALETTE_DARK],
  ['extended', CATEGORICAL_EXTENDED_PALETTE],
];

describe('categorical palette accessibility', () => {
  it('every array is six valid hexes', () => {
    for (const [name, arr] of ALL_ARRAYS) {
      expect(arr, name).toHaveLength(6);
      for (const c of arr) expect(c, name).toMatch(/^#[0-9a-f]{6}$/);
    }
  });

  it('light strokes clear 3:1 on white', () => {
    for (const c of CATEGORICAL_PALETTE) {
      expect(contrastRatio(c, WHITE), c).toBeGreaterThanOrEqual(3);
    }
  });

  it('light fills clear 3:1 on white', () => {
    for (const c of CATEGORICAL_FILL_PALETTE) {
      expect(contrastRatio(c, WHITE), c).toBeGreaterThanOrEqual(3);
    }
  });

  it('dark strokes and fills clear 3:1 on the dark canvas', () => {
    for (const c of [...CATEGORICAL_PALETTE_DARK, ...CATEGORICAL_FILL_PALETTE_DARK]) {
      expect(contrastRatio(c, INK), c).toBeGreaterThanOrEqual(3);
    }
  });

  it('the extended light ramp clears 3:1 on white', () => {
    // Dark charts draw their overflow from the engine's dark extension, so
    // these light slots only need to hold on light surfaces.
    for (const c of CATEGORICAL_EXTENDED_PALETTE) {
      expect(contrastRatio(c, WHITE), c).toBeGreaterThanOrEqual(3);
    }
  });

  it('adjacent hues sit at least 80 degrees apart, including the wrap', () => {
    for (let i = 0; i < CATEGORICAL_HUES.length; i++) {
      const a = CATEGORICAL_HUES[i];
      const b = CATEGORICAL_HUES[(i + 1) % CATEGORICAL_HUES.length];
      const raw = Math.abs(a - b) % 360;
      const delta = Math.min(raw, 360 - raw);
      expect(delta, `slots ${i + 1}/${((i + 1) % 6) + 1}`).toBeGreaterThanOrEqual(80);
    }
  });

  // Nearest CIE76 distance after Machado simulation, to two decimals, in the
  // order deuteranopia, protanopia, tritanopia, achromatopsia.
  it.each<[string, readonly string[], [number, number, number, number]]>([
    ['stroke light', CATEGORICAL_PALETTE, [16.52, 15.97, 19.37, 2.65]],
    ['fill light', CATEGORICAL_FILL_PALETTE, [15.5, 16.57, 19.71, 2.58]],
    ['stroke dark', CATEGORICAL_PALETTE_DARK, [18.79, 16.04, 16.46, 3.9]],
    ['fill dark', CATEGORICAL_FILL_PALETTE_DARK, [18.77, 16.45, 21.26, 3.22]],
    ['extended', CATEGORICAL_EXTENDED_PALETTE, [15.18, 28.27, 22.03, 0.77]],
  ])('%s separates every slot for each color-vision deficiency but not in grayscale', (_name, colors, nearest) => {
    const types: ColorBlindnessType[] = [
      'deuteranopia',
      'protanopia',
      'tritanopia',
      'achromatopsia',
    ];
    expect({
      atDefault: types.map((type) => checkPaletteDistinguishability([...colors], type)),
      belowNearest: types.map((type, index) =>
        checkPaletteDistinguishability([...colors], type, nearest[index] - 0.01),
      ),
      aboveNearest: types.map((type, index) =>
        checkPaletteDistinguishability([...colors], type, nearest[index] + 0.01),
      ),
    }).toEqual({
      // Grayscale collapses the hues, so series identity also needs labels,
      // position or shape there.
      atDefault: [true, true, true, false],
      belowNearest: [true, true, true, true],
      aboveNearest: [false, false, false, false],
    });
  });

  it('positive and negative clear AA on their own background', () => {
    expect(contrastRatio(DEFAULT_THEME.colors.positive, WHITE)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(DEFAULT_THEME.colors.negative, WHITE)).toBeGreaterThanOrEqual(4.5);
    const dark = adaptTheme(resolveTheme());
    expect(contrastRatio(dark.colors.positive, INK)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(dark.colors.negative, INK)).toBeGreaterThanOrEqual(4.5);
  });
});
