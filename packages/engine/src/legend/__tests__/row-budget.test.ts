/**
 * Horizontal legend row budget: explicit columns, maxRows and symbolLimit, and
 * the "+N more" chip, which takes a slot inside the row limit like any entry.
 */

import type {
  CategoricalLegendLayout,
  LayoutStrategy,
  LegendConfig,
} from '@opendata-ai/openchart-core';
import { resolveTheme } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { normalizeSpec } from '../../compiler/normalize';
import type { NormalizedChartSpec } from '../../compiler/types';
import { computeLegend } from '../compute';

// Entry widths at the default 12px label size with the 16px entry gap:
// 177.4, 152.0, 174.0, 165.4, 166.1, 162.7, 143.4, 155.4. A 500px area leaves a
// 484px row, so rows hold two names, except Transportation + Food + Utilities
// (472.1).
const NAMES = [
  'Home price to income ratio',
  'Tuition to income ratio',
  'Health premium to income',
  'Childcare cost to income',
  'Transportation expenses',
  'Food and groceries cost',
  'Utilities and services',
  'Insurance and benefits',
];

const strategy: LayoutStrategy = {
  labelMode: 'none',
  legendPosition: 'top',
  annotationPosition: 'tooltip-only',
  axisLabelDensity: 'minimal',
  chromeMode: 'full',
  legendMaxHeight: -1,
};

function legendFor(legend: LegendConfig, width = 500) {
  const spec = normalizeSpec({
    mark: 'line',
    data: NAMES.map((country) => ({ date: '2020', value: 10, country })),
    encoding: {
      x: { field: 'date', type: 'temporal' },
      y: { field: 'value', type: 'quantitative' },
      color: { field: 'country', type: 'nominal' },
    },
    legend: { show: true, ...legend },
  }) as NormalizedChartSpec;
  return computeLegend(spec, strategy, resolveTheme(), {
    x: 50,
    y: 50,
    width,
    height: 300,
  }) as CategoricalLegendLayout;
}

/** Label, overflow flag and row of every entry, plus the reserved height. */
function rows(legend: CategoricalLegendLayout) {
  return {
    entries: legend.entries.map((entry, i) => [
      entry.label,
      entry.overflow === true,
      legend.entryPositions?.[i]?.row,
    ]),
    height: legend.bounds.height,
  };
}

const shown = (count: number, row: (i: number) => number) =>
  NAMES.slice(0, count).map((label, i) => [label, false, row(i)]);

describe('legend columns', () => {
  it('puts two entries in each row for columns: 2 and shows every name', () => {
    const legend = legendFor({ columns: 2 });
    expect(rows(legend)).toEqual({
      entries: shown(8, (i) => Math.floor(i / 2)),
      // Four 16px rows plus 8px padding above and below.
      height: 4 * 16 + 16,
    });
    const positions = legend.entryPositions ?? [];
    for (let i = 0; i < 8; i += 2) {
      expect(positions[i].x).toBe(legend.bounds.x);
      expect(positions[i + 1].x).toBeCloseTo(positions[i].x + positions[i].width, 6);
    }
  });

  it('still wraps by width when the requested columns do not fit', () => {
    // Three columns never fit two of these names plus a third; the columns
    // cap budgets ceil(8 / 3) = 3 rows, so the last two collapse into the chip.
    expect(rows(legendFor({ columns: 3 }))).toEqual({
      entries: [...shown(6, (i) => Math.floor(i / 2)), ['+2 more', true, 2]],
      height: 3 * 16 + 16,
    });
  });

  it('stacks one entry per row for columns: 1', () => {
    expect(rows(legendFor({ columns: 1 }))).toEqual({
      entries: shown(8, (i) => i),
      height: 8 * 16 + 16,
    });
  });

  it('applies symbolLimit before the column grid', () => {
    expect(rows(legendFor({ columns: 2, symbolLimit: 3 }))).toEqual({
      entries: [...shown(3, (i) => Math.floor(i / 2)), ['+5 more', true, 1]],
      height: 2 * 16 + 16,
    });
  });
});

describe('legend row limit', () => {
  it('keeps the overflow chip inside maxRows: 3', () => {
    // Seven names fit three rows, but the chip would then open a fourth.
    expect(rows(legendFor({ maxRows: 3 }))).toEqual({
      entries: [...shown(6, (i) => Math.floor(i / 2)), ['+2 more', true, 2]],
      height: 3 * 16 + 16,
    });
  });

  it('shows every name without a chip when they fit maxRows exactly', () => {
    expect(rows(legendFor({ maxRows: 4 }))).toEqual({
      entries: shown(8, (i) => [0, 0, 1, 1, 2, 2, 2, 3][i]),
      height: 4 * 16 + 16,
    });
  });

  it('counts every hidden name when symbolLimit and maxRows both truncate', () => {
    expect(rows(legendFor({ maxRows: 2, symbolLimit: 5 }))).toEqual({
      entries: [...shown(4, (i) => Math.floor(i / 2)), ['+4 more', true, 1]],
      height: 2 * 16 + 16,
    });
  });

  it('shares a single row with the chip for maxRows: 1', () => {
    expect(rows(legendFor({ maxRows: 1 }))).toEqual({
      entries: [...shown(2, () => 0), ['+6 more', true, 0]],
      height: 16 + 16,
    });
  });

  it('shortens the one kept name so it shares the row with the chip', () => {
    // A 200px area is compact: a 196px row with 10px gaps fits one name alone,
    // so the name is measured at the room the chip leaves it.
    expect(rows(legendFor({ maxRows: 1 }, 200))).toEqual({
      entries: [...shown(1, () => 0), ['+7 more', true, 0]],
      height: 16 + 4,
    });
  });

  it('keeps one entry when even a shortened first name and the chip cannot share a row', () => {
    // At 150px the chip would leave the name less than four ems.
    expect(rows(legendFor({ maxRows: 1 }, 150))).toEqual({
      entries: [...shown(1, () => 0), ['+7 more', true, 1]],
      height: 2 * 16 + 4,
    });
  });
});
