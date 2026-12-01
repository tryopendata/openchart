/**
 * Color blindness simulation and palette distinguishability checks.
 *
 * Uses Machado, Oliveira & Fernandes (2009), severity 1.0, for
 * protanopia, deuteranopia, and tritanopia.
 *
 * These are approximations suitable for checking palette accessibility,
 * not medical-grade simulations.
 */

import { lab, rgb } from 'd3-color';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** The four common types of color vision deficiency. */
export type ColorBlindnessType = 'protanopia' | 'deuteranopia' | 'tritanopia' | 'achromatopsia';

// ---------------------------------------------------------------------------
// Simulation matrices
// ---------------------------------------------------------------------------

// 3x3 color transformation matrices for each deficiency type.
// Applied in linear RGB space to simulate how colors appear.
// Source: Machado, Oliveira & Fernandes (2009), severity 1.0 tables:
// https://www.inf.ufrgs.br/~oliveira/pubs_files/CVD_Simulation/CVD_Simulation.html

type Matrix3x3 = readonly [
  readonly [number, number, number],
  readonly [number, number, number],
  readonly [number, number, number],
];

const PROTAN_MATRIX: Matrix3x3 = [
  [0.152286, 1.052583, -0.204868],
  [0.114503, 0.786281, 0.099216],
  [-0.003882, -0.048116, 1.051998],
];

const DEUTAN_MATRIX: Matrix3x3 = [
  [0.367322, 0.860646, -0.227968],
  [0.280085, 0.672501, 0.047413],
  [-0.01182, 0.04294, 0.968881],
];

const TRITAN_MATRIX: Matrix3x3 = [
  [1.255528, -0.076749, -0.178779],
  [-0.078411, 0.930809, 0.147602],
  [0.004733, 0.691367, 0.3039],
];

// Total color blindness: every channel collapses to Rec. 709 relative
// luminance, computed in linear RGB like the other matrices.
const ACHROMAT_MATRIX: Matrix3x3 = [
  [0.2126, 0.7152, 0.0722],
  [0.2126, 0.7152, 0.0722],
  [0.2126, 0.7152, 0.0722],
];

const MATRICES: Record<ColorBlindnessType, Matrix3x3> = {
  protanopia: PROTAN_MATRIX,
  deuteranopia: DEUTAN_MATRIX,
  tritanopia: TRITAN_MATRIX,
  achromatopsia: ACHROMAT_MATRIX,
};

// ---------------------------------------------------------------------------
// sRGB linearization helpers
// ---------------------------------------------------------------------------

function linearize(v: number): number {
  const s = v / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

function delinearize(v: number): number {
  const s = v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055;
  return Math.round(Math.max(0, Math.min(255, s * 255)));
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Simulate how a color appears under a given color blindness type.
 * Returns a clamped sRGB hex color string. Unresolvable colors (including
 * transparent) and unsupported types return the input color unchanged.
 */
export function simulateColorBlindness(color: string, type: ColorBlindnessType): string {
  if (typeof color !== 'string' || !Object.hasOwn(MATRICES, type)) return color;
  const c = rgb(color);
  if (![c.r, c.g, c.b].every(Number.isFinite)) return color;

  const lin = [linearize(c.r), linearize(c.g), linearize(c.b)];
  const m = MATRICES[type];

  const r = m[0][0] * lin[0] + m[0][1] * lin[1] + m[0][2] * lin[2];
  const g = m[1][0] * lin[0] + m[1][1] * lin[1] + m[1][2] * lin[2];
  const b = m[2][0] * lin[0] + m[2][1] * lin[1] + m[2][2] * lin[2];

  return rgb(delinearize(r), delinearize(g), delinearize(b)).formatHex();
}

/**
 * Check if colors in a palette are distinguishable under a given
 * color blindness type.
 *
 * Uses CIE76 distance in d3-color's D50 CIELAB after simulation, with a
 * default minDistance of 15 delta E units as a screening heuristic.
 * Returns true if every pair has distance >= minDistance (also for empty or
 * single-color palettes). Unresolvable colors/palettes and unsupported types
 * return false. Non-finite or negative thresholds fall back to 15.
 */
export function checkPaletteDistinguishability(
  colors: string[],
  type: ColorBlindnessType,
  minDistance = 15,
): boolean {
  if (!Array.isArray(colors) || !Object.hasOwn(MATRICES, type)) return false;
  const threshold = Number.isFinite(minDistance) && minDistance >= 0 ? minDistance : 15;
  const simulated = [];
  for (const color of colors) {
    if (typeof color !== 'string') return false;
    const s = lab(simulateColorBlindness(color, type));
    if (![s.l, s.a, s.b].every(Number.isFinite)) return false;
    simulated.push(s);
  }

  for (let i = 0; i < simulated.length; i++) {
    for (let j = i + 1; j < simulated.length; j++) {
      const dl = simulated[i].l - simulated[j].l;
      const da = simulated[i].a - simulated[j].a;
      const db = simulated[i].b - simulated[j].b;
      const dist = Math.hypot(dl, da, db);
      if (dist < threshold) return false;
    }
  }

  return true;
}
