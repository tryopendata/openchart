import { describe, expect, it } from 'vitest';
import {
  type ColorBlindnessType,
  checkPaletteDistinguishability,
  simulateColorBlindness,
} from '../colorblind';

describe('simulateColorBlindness', () => {
  // Independent calculation from the published severity-1.0 matrices:
  // decode sRGB, multiply in linear RGB, clamp to [0, 1], encode and round.
  // Pure red/blue are unit vectors, so their products are matrix columns:
  // protan red (0.152286, 0.114503, -0.003882) -> (109, 95, 0);
  // protan blue (-0.204868, 0.099216, 1.051998) -> (0, 89, 255);
  // tritan red (1.255528, -0.078411, 0.004733) -> (255, 0, 15);
  // tritan blue (-0.178779, 0.147602, 0.303900) -> (0, 107, 150).
  // Source: https://www.inf.ufrgs.br/~oliveira/pubs_files/CVD_Simulation/CVD_Simulation.html
  it.each<[ColorBlindnessType, string, string]>([
    ['deuteranopia', '#d62728', '#8b7c1f'],
    ['deuteranopia', '#2ca02c', '#968838'],
    ['protanopia', '#ff0000', '#6d5f00'],
    ['protanopia', '#0000ff', '#0059ff'],
    ['tritanopia', '#ff0000', '#ff000f'],
    ['tritanopia', '#0000ff', '#006b96'],
  ])('matches Machado severity 1.0 for %s of %s', (type, color, expected) => {
    expect(simulateColorBlindness(color, type)).toBe(expected);
  });

  it.each<ColorBlindnessType>([
    'protanopia',
    'deuteranopia',
    'tritanopia',
    'achromatopsia',
  ])('preserves white and black under %s', (type) => {
    expect(['#ffffff', '#000000'].map((color) => simulateColorBlindness(color, type))).toEqual([
      '#ffffff',
      '#000000',
    ]);
  });

  it.each(['not-a-color', '', 'transparent'])('returns unresolvable color %j as is', (color) => {
    expect(simulateColorBlindness(color, 'deuteranopia')).toBe(color);
  });

  it('returns non-string input colors unchanged', () => {
    const colors = [null, undefined, 3];
    expect(
      colors.map((color) =>
        Reflect.apply(simulateColorBlindness, undefined, [color, 'deuteranopia']),
      ),
    ).toEqual(colors);
  });

  it.each([
    'unknown',
    'toString',
    '',
    null,
    undefined,
    3,
  ])('returns the input color for unsupported type %j', (type) => {
    expect(Reflect.apply(simulateColorBlindness, undefined, ['#d62728', type])).toBe('#d62728');
  });

  it('pure grey remains close to grey under all types', () => {
    const grey = '#808080';
    for (const type of ['protanopia', 'deuteranopia', 'tritanopia'] as const) {
      const sim = simulateColorBlindness(grey, type);
      // Simulated grey should still be roughly grey (all channels similar)
      const match = sim.match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
      expect(match).not.toBeNull();
      if (match) {
        const [r, g, b] = [parseInt(match[1], 16), parseInt(match[2], 16), parseInt(match[3], 16)];
        // All channels should be within ~40 of each other
        const max = Math.max(r, g, b);
        const min = Math.min(r, g, b);
        expect(max - min).toBeLessThan(40);
      }
    }
  });

  it('achromatopsia collapses every color to a grey', () => {
    for (const color of ['#e15759', '#59a14f', '#1b7fa3']) {
      const sim = simulateColorBlindness(color, 'achromatopsia');
      const match = sim.match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
      expect(match).not.toBeNull();
      if (match) {
        const [r, g, b] = [parseInt(match[1], 16), parseInt(match[2], 16), parseInt(match[3], 16)];
        expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeLessThanOrEqual(1);
      }
    }
  });
});

describe('checkPaletteDistinguishability', () => {
  it('rejects tab10 red/green under deuteranopia', () => {
    expect(checkPaletteDistinguishability(['#d62728', '#2ca02c'], 'deuteranopia')).toBe(false);
  });

  it('preserves tab10 separation under protanopia (CIE76 37.17 +/- 0.5)', () => {
    // The large lightness difference survives protanopia, so this pair passes.
    // Bracketing minDistance pins the measured distance through the public API.
    const colors = ['#d62728', '#2ca02c'];
    expect({
      atDefault: checkPaletteDistinguishability(colors, 'protanopia'),
      distanceBracket: [36.67, 37.67].map((threshold) =>
        checkPaletteDistinguishability(colors, 'protanopia', threshold),
      ),
    }).toEqual({ atDefault: true, distanceBracket: [true, false] });
  });

  it('rejects red and darker green under deuteranopia', () => {
    expect(checkPaletteDistinguishability(['#ff0000', '#00a000'], 'deuteranopia')).toBe(false);
  });

  it.each<ColorBlindnessType>([
    'deuteranopia',
    'protanopia',
    'tritanopia',
  ])('accepts blue/orange under %s', (type) => {
    expect(checkPaletteDistinguishability(['#1f77b4', '#ff7f0e'], type)).toBe(true);
  });

  it('uses CIE76 units for an explicit threshold (tab10 deuteranopia delta E = 7.153)', () => {
    const colors = ['#d62728', '#2ca02c'];
    expect(
      [7, 8].map((threshold) => checkPaletteDistinguishability(colors, 'deuteranopia', threshold)),
    ).toEqual([true, false]);
  });

  it.each([
    NaN,
    Infinity,
    -1,
    '1',
    null,
  ])('falls back to 15 for invalid threshold %s', (threshold) => {
    expect(
      [
        ['#d62728', '#2ca02c'],
        ['#1f77b4', '#ff7f0e'],
        ['#0a879e', '#9c7bd2'], // Deuteranopia distance 17.92 passes at 15.
      ].map((colors) =>
        Reflect.apply(checkPaletteDistinguishability, undefined, [
          colors,
          'deuteranopia',
          threshold,
        ]),
      ),
    ).toEqual([false, true, true]);
  });

  it.each([
    { colors: ['not-a-color'] },
    { colors: ['transparent'] },
    { colors: [''] },
    { colors: [null] },
    { colors: ['#000000', 'not-a-color', '#ffffff'] },
    { colors: null },
    { colors: 'red' },
    { colors: undefined },
  ])('rejects an unresolvable palette $colors', ({ colors }) => {
    expect(Reflect.apply(checkPaletteDistinguishability, undefined, [colors, 'deuteranopia'])).toBe(
      false,
    );
  });

  it('rejects an unsupported simulation type', () => {
    expect(
      Reflect.apply(checkPaletteDistinguishability, undefined, [['#000000', '#ffffff'], 'unknown']),
    ).toBe(false);
  });

  it('accepts an empty palette', () => {
    expect(checkPaletteDistinguishability([], 'deuteranopia')).toBe(true);
  });

  it('returns true for very different colors', () => {
    expect(checkPaletteDistinguishability(['#ff0000', '#0000ff', '#ffffff'], 'protanopia')).toBe(
      true,
    );
  });

  it('returns false for near-identical colors', () => {
    expect(
      checkPaletteDistinguishability(['#ff0000', '#ff0200', '#ff0100'], 'protanopia', 30),
    ).toBe(false);
  });

  it('handles single-color palettes (vacuously true)', () => {
    expect(checkPaletteDistinguishability(['#ff0000'], 'deuteranopia')).toBe(true);
  });
});
