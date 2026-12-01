/**
 * Accessibility contract for the categorical palette.
 *
 * The palette is generated from OKLCH triples (see the docblock in
 * `palettes.ts`); this file is the guard that keeps a regeneration or a
 * hand-edit from shipping something illegible or indistinguishable.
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

  it('the extended ramp stays legible on both canvases', () => {
    for (const c of CATEGORICAL_EXTENDED_PALETTE) {
      expect(contrastRatio(c, WHITE), c).toBeGreaterThanOrEqual(2.2);
      expect(contrastRatio(c, INK), c).toBeGreaterThanOrEqual(3);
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

  it.each<
    [
      string,
      readonly string[],
      [boolean, boolean, boolean, boolean],
      [number, number, number, number],
    ]
  >([
    ['stroke light', CATEGORICAL_PALETTE, [true, false, false, false], [17.92, 10.3, 9.72, 0.39]],
    ['fill light', CATEGORICAL_FILL_PALETTE, [false, false, false, false], [11.52, 7.86, 8.5, 0.0]],
    [
      'stroke dark',
      CATEGORICAL_PALETTE_DARK,
      [false, false, true, false],
      [6.21, 10.63, 16.37, 0.0],
    ],
    [
      'fill dark',
      CATEGORICAL_FILL_PALETTE_DARK,
      [false, false, false, false],
      [6.72, 12.9, 13.19, 1.14],
    ],
    [
      'extended',
      CATEGORICAL_EXTENDED_PALETTE,
      [false, false, false, false],
      [4.25, 14.08, 8.58, 0.37],
    ],
  ])('%s preserves its nearest distances and default results', (_name, colors, expected, measured) => {
    // Order matches the result tuple; nearest pairs/distances are recorded in
    // docs/design-system.md. Clamp the floor at zero: a negative threshold
    // requests the API fallback of 15, while distance cannot fall below zero.
    const types: ColorBlindnessType[] = [
      'deuteranopia',
      'protanopia',
      'tritanopia',
      'achromatopsia',
    ];
    expect({
      atDefault: types.map((type) => checkPaletteDistinguishability([...colors], type)),
      atDistanceFloor: types.map((type, index) =>
        checkPaletteDistinguishability([...colors], type, Math.max(0, measured[index] - 0.5)),
      ),
    }).toEqual({ atDefault: expected, atDistanceFloor: [true, true, true, true] });
  });

  it('positive and negative clear AA on their own background', () => {
    expect(contrastRatio(DEFAULT_THEME.colors.positive, WHITE)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(DEFAULT_THEME.colors.negative, WHITE)).toBeGreaterThanOrEqual(4.5);
    const dark = adaptTheme(resolveTheme());
    expect(contrastRatio(dark.colors.positive, INK)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(dark.colors.negative, INK)).toBeGreaterThanOrEqual(4.5);
  });
});
