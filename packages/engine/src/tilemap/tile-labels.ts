/** Uniform state-code sizing within the measured tile grid. */
import {
  estimateTextWidth,
  type MeasureTextFn,
  type ResolvedTheme,
} from '@opendata-ai/openchart-core';
import { computeTilePositions, US_STATE_TILES } from './layout';

const COMPACT_SIZE = 11;
const TRACKING_EM = 0.02;
const GRID_GAP = 5;
const TIGHT_GAP = 4;

function codeWidth(theme: ResolvedTheme, measure?: MeasureTextFn): number {
  const tracking = COMPACT_SIZE * TRACKING_EM;
  const weight = theme.fonts.weights.semibold;
  const widths = US_STATE_TILES.map(({ state }) =>
    measure
      ? measure(state, COMPACT_SIZE, weight, theme.fonts.family, 'normal', tracking).width
      : estimateTextWidth(state, COMPACT_SIZE, weight) + tracking * state.length,
  );
  return Math.max(...widths);
}

/**
 * Allow half a pixel on either side of the widest tracked code.
 * Tighten the grid only if that recovers the full code size without narrowing its key.
 * @throws Propagates errors from the supplied font measurer.
 */
export function fitTileCodes(
  width: number,
  height: number,
  theme: ResolvedTheme,
  measure?: MeasureTextFn,
) {
  const grid = computeTilePositions(width, height, GRID_GAP);
  const scaled = Math.max(7, Math.min(12, grid.tileSize / 2));
  const fallback = { tilePositions: grid, codeFontSize: scaled };
  if (scaled >= COMPACT_SIZE || grid.tileSize < COMPACT_SIZE * 1.2) return fallback;
  const required = codeWidth(theme, measure) + 1;
  if (grid.tileSize >= required) return { tilePositions: grid, codeFontSize: COMPACT_SIZE };
  const tighter = computeTilePositions(width, height, TIGHT_GAP);
  if (tighter.tileSize < required || tighter.gridWidth < grid.gridWidth) return fallback;
  return { tilePositions: tighter, codeFontSize: COMPACT_SIZE };
}
