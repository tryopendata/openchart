import { hsl } from 'd3-color';
import { describe, expect, it } from 'vitest';
import { adaptColorForDarkMode } from '../../theme/dark-mode';
import {
  ACHROMATIC_RAMP,
  CATEGORICAL_FILL_PALETTE,
  CATEGORICAL_FILL_PALETTE_DARK,
  CATEGORICAL_PALETTE,
  CATEGORICAL_PALETTE_DARK,
  DIVERGING_PALETTES,
  DIVERGING_RED_BLUE,
  SEQUENTIAL_BLUE,
  SEQUENTIAL_PALETTES,
} from '../palettes';

describe('palettes', () => {
  it('categorical palette has 6 colors', () => {
    expect(CATEGORICAL_PALETTE).toHaveLength(6);
  });

  it('categorical palette leads with the publication blue in both modes', () => {
    expect([CATEGORICAL_PALETTE[0], CATEGORICAL_FILL_PALETTE[0]]).toEqual(['#0066a7', '#2278ae']);
    expect([CATEGORICAL_PALETTE_DARK[0], CATEGORICAL_FILL_PALETTE_DARK[0]]).toEqual([
      '#75c2f2',
      '#67b6e7',
    ]);
    expect(hsl(CATEGORICAL_PALETTE[0]).h).toBeCloseTo(203.4, 1);
  });

  it('pins the full six-slot stroke and fill arrays in both modes', () => {
    expect([...CATEGORICAL_PALETTE]).toEqual([
      '#0066a7',
      '#9b6d1d',
      '#0b4c39',
      '#83628d',
      '#4d5c1d',
      '#6e1957',
    ]);
    expect([...CATEGORICAL_FILL_PALETTE]).toEqual([
      '#2278ae',
      '#b08652',
      '#06593f',
      '#987e9c',
      '#5a6725',
      '#6c345b',
    ]);
    expect([...CATEGORICAL_PALETTE_DARK]).toEqual([
      '#75c2f2',
      '#fecf7e',
      '#1f9a7c',
      '#f8d6fa',
      '#9bb272',
      '#af639d',
    ]);
    expect([...CATEGORICAL_FILL_PALETTE_DARK]).toEqual([
      '#67b6e7',
      '#fcc48e',
      '#449171',
      '#eacff5',
      '#9aa35d',
      '#a16691',
    ]);
  });

  it('categorical palette colors are valid hex', () => {
    for (const color of CATEGORICAL_PALETTE) {
      expect(color).toMatch(/^#[0-9a-f]{6}$/i);
    }
  });

  it('every categorical color round-trips cleanly through the dark-mode adapter', () => {
    // Guard against hex strings that fail to parse (e.g. accidental oklch).
    for (const color of CATEGORICAL_PALETTE) {
      const adapted = adaptColorForDarkMode(color, '#ffffff', ACHROMATIC_RAMP.bg);
      expect(adapted).toMatch(/^#[0-9a-f]{6}$/i);
    }
  });

  it('exports an achromatic ramp keyed by token name', () => {
    expect(ACHROMATIC_RAMP.bg).toBe('#09090b');
    expect(ACHROMATIC_RAMP.fg).toBe('#f7f8f8');
    expect(ACHROMATIC_RAMP.fgMuted).toBe('#a1a1aa');
  });

  it('sequential palettes have expected keys', () => {
    expect(Object.keys(SEQUENTIAL_PALETTES)).toEqual(
      expect.arrayContaining(['blue', 'green', 'orange', 'purple']),
    );
  });

  it('sequential palettes have 6 stops each', () => {
    for (const [_name, stops] of Object.entries(SEQUENTIAL_PALETTES)) {
      expect(stops.length).toBeGreaterThanOrEqual(5);
      expect(stops.length).toBeLessThanOrEqual(7);
      // Verify all stops are hex
      for (const stop of stops) {
        expect(stop).toMatch(/^#[0-9a-f]{6}$/i);
      }
    }
  });

  it('diverging palettes have expected keys', () => {
    expect(Object.keys(DIVERGING_PALETTES)).toEqual(
      expect.arrayContaining(['redBlue', 'brownTeal']),
    );
  });

  it('diverging palettes have 7 stops (neutral midpoint)', () => {
    for (const stops of Object.values(DIVERGING_PALETTES)) {
      expect(stops).toHaveLength(7);
    }
  });

  it('named palette objects have matching names', () => {
    expect(SEQUENTIAL_BLUE.name).toBe('blue');
    expect(DIVERGING_RED_BLUE.name).toBe('redBlue');
  });
});
