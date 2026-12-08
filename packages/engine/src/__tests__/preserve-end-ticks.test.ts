/**
 * `responsive.preserveEnd` on categorical and temporal x axes.
 *
 * #179: on a band axis the rotation ladder has already placed every category
 * label, so preserveEnd must not thin them again.
 * #183: the preserved end label is clamped inward from the plot edge; the
 * labels it ends up beside must still leave the standard tick gap.
 */

import type { AxisTick, ChartLayout } from '@opendata-ai/openchart-core';
import { estimateTextWidth } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { compileChart } from '../compile';

const TICK_SIZES = [12, 14] as const;
const WIDTHS = [330, 360, 680] as const;

function themeFor(axisTick: number) {
  return { fonts: { sizes: { axisTick } } };
}

function xLabels(layout: ChartLayout): string[] {
  return layout.axes.x!.ticks.map((t) => t.label);
}

const parties = [
  ['Social Democrats', 112],
  ['Conservatives', 98],
  ['Greens', 41],
  ['Liberals', 27],
  ['Left Alliance', 14],
  ['Independents', 8],
].map(([party, seats]) => ({ party, seats }));

function columnSpec(extra: { preserveEnd?: boolean; tickCount?: number; axisTick?: number } = {}) {
  return {
    mark: 'bar',
    data: parties,
    encoding: {
      x: {
        field: 'party',
        type: 'nominal',
        ...(extra.tickCount ? { axis: { tickCount: extra.tickCount } } : {}),
      },
      y: { field: 'seats', type: 'quantitative' },
    },
    ...(extra.preserveEnd ? { responsive: { preserveEnd: true } } : {}),
    ...(extra.axisTick ? { theme: themeFor(extra.axisTick) } : {}),
  };
}

describe('preserveEnd on a band x axis (#179)', () => {
  const sizes: [number, number][] = [
    [300, 280],
    [600, 400],
    ...WIDTHS.map((w): [number, number] => [w, 320]),
  ];

  for (const axisTick of TICK_SIZES) {
    for (const [width, height] of sizes) {
      it(`keeps the same labels as without preserveEnd at ${width}x${height}, axisTick ${axisTick}`, () => {
        const plain = compileChart(columnSpec({ axisTick }), { width, height });
        const preserved = compileChart(columnSpec({ axisTick, preserveEnd: true }), {
          width,
          height,
        });
        expect(xLabels(preserved)).toEqual(xLabels(plain));
        if (width === 300 || width === 600) expect(xLabels(preserved)).toHaveLength(6);
      });
    }
  }

  it('adds the last category when an explicit tickCount thinned it away', () => {
    const layout = compileChart(columnSpec({ preserveEnd: true, tickCount: 4 }), {
      width: 600,
      height: 400,
    });
    const labels = xLabels(layout);
    expect(labels[labels.length - 1]).toBe('Independents');
    expect(labels[0]).toBe('Social Democrats');
  });
});

/** Assert every adjacent pair of drawn x labels leaves at least half a font size. */
function expectDrawnLabelsSeparated(layout: ChartLayout, fontSize: number): void {
  const ticks = layout.axes.x!.ticks;
  const interval = (t: AxisTick) => {
    const center = t.labelPosition ?? t.position;
    const half = estimateTextWidth(t.label, fontSize, 400) / 2;
    return { left: center - half, right: center + half };
  };
  for (let i = 1; i < ticks.length; i++) {
    const gap = interval(ticks[i]).left - interval(ticks[i - 1]).right;
    expect(
      gap,
      `"${ticks[i - 1].label}" and "${ticks[i].label}" gap ${gap.toFixed(1)}`,
    ).toBeGreaterThanOrEqual(fontSize * 0.5);
  }
}

describe('preserveEnd clamped end label keeps its gap (#183)', () => {
  const monthly = Array.from({ length: 35 }, (_, i) => ({
    month: new Date(Date.UTC(2024, i, 1)).toISOString().slice(0, 7),
    rate: 4 + 0.3 * Math.sin(i / 4),
  }));
  const monthlySpec = (axisTick: number) => ({
    mark: 'line',
    data: monthly,
    responsive: { preserveEnd: true },
    theme: themeFor(axisTick),
    encoding: {
      x: { field: 'month', type: 'temporal', axis: { format: '%b %Y' } },
      y: { field: 'rate', type: 'quantitative' },
    },
  });

  for (const axisTick of TICK_SIZES) {
    for (const width of [290, 300, 320, ...WIDTHS]) {
      it(`monthly line at ${width}px, axisTick ${axisTick}, keeps "Nov 2026" clear of its neighbor`, () => {
        const layout = compileChart(monthlySpec(axisTick), { width, height: 220 });
        const labels = xLabels(layout);
        expect(labels[labels.length - 1]).toBe('Nov 2026');
        expectDrawnLabelsSeparated(layout, axisTick);
      });
    }
  }

  const seasons = [
    'Season 2018-19',
    'Season 2019-20',
    'Season 2020-21',
    'Season 2021-22',
    'Season 2022-23',
    'Season 2023-24',
    'Season 2024-25',
  ];
  const areaSpec = (axisTick: number) => ({
    mark: 'area',
    data: seasons.map((season, i) => ({ season, value: 10 + i })),
    responsive: { preserveEnd: true },
    theme: themeFor(axisTick),
    encoding: {
      x: { field: 'season', type: 'ordinal' },
      y: { field: 'value', type: 'quantitative' },
    },
  });

  for (const axisTick of TICK_SIZES) {
    for (const width of [290, 300, 320, ...WIDTHS]) {
      it(`ordinal area with long labels at ${width}px, axisTick ${axisTick}, keeps its last value clear`, () => {
        const layout = compileChart(areaSpec(axisTick), { width, height: 240 });
        const labels = xLabels(layout);
        expect(labels[labels.length - 1]).toBe('Season 2024-25');
        expectDrawnLabelsSeparated(layout, axisTick);
      });
    }
  }
});
