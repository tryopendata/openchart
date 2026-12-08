/**
 * `responsive.preserveEnd` on categorical and temporal x axes.
 *
 * #179: on a band axis the rotation ladder has already placed every category
 * label, so preserveEnd must not thin them again.
 * #183: the preserved end label is clamped inward from the plot edge; the
 * labels it ends up beside must still leave the standard tick gap.
 */

import type { ChartLayout } from '@opendata-ai/openchart-core';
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
