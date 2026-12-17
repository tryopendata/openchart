import type { AxisTick, LayoutStrategy } from '@opendata-ai/openchart-core';
import { resolveTheme } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { compileChart } from '../compile';
import type { NormalizedChartSpec } from '../compiler/types';
import { computeAxes } from '../layout/axes';
import { fitBandTicks } from '../layout/axes/band-fit';
import { computeScales } from '../layout/scales';
import { chartArea, minimalStrategy, theme } from './axes.test-support';

// ---------------------------------------------------------------------------
// Horizontal bar chart: y-axis category label regression
// Mobile/compact viewports must show all category labels on horizontal bar
// charts, regardless of axisLabelDensity. Thinning is only valid on x-axis
// band scales where many category names can overlap horizontally.
// ---------------------------------------------------------------------------

describe('horizontal bar y-axis label thinning regression', () => {
  const countries = [
    'USA',
    'Germany',
    'France',
    'Japan',
    'UK',
    'Canada',
    'Australia',
    'Netherlands',
    'Sweden',
    'Switzerland',
  ];

  const hBarSpec: NormalizedChartSpec = {
    markType: 'bar',
    markDef: { type: 'bar', orient: 'horizontal' },
    data: countries.map((country, i) => ({ country, value: (i + 1) * 100 })),
    encoding: {
      x: { field: 'value', type: 'quantitative' },
      y: { field: 'country', type: 'nominal' },
    },
    chrome: {},
    annotations: [],
    responsive: true,
    theme: {},
    darkMode: 'off',
    labels: { density: 'auto', format: '' },
  };

  it('shows all category labels on y-axis at minimal density (mobile regression)', () => {
    const scales = computeScales(hBarSpec, chartArea, hBarSpec.data);
    const axes = computeAxes(scales, chartArea, minimalStrategy, theme);

    // Every bar must have a label -- thinning to 3 on mobile was the bug
    expect(axes.y!.ticks.length).toBe(countries.length);
  });

  it('shows all category labels on y-axis at reduced density', () => {
    const reducedStrategy: LayoutStrategy = {
      ...minimalStrategy,
      axisLabelDensity: 'reduced',
    };
    const scales = computeScales(hBarSpec, chartArea, hBarSpec.data);
    const axes = computeAxes(scales, chartArea, reducedStrategy, theme);

    expect(axes.y!.ticks.length).toBe(countries.length);
  });

  it('rotates to vertical instead of thinning when diagonals would touch (column chart)', () => {
    const vBarSpec: NormalizedChartSpec = {
      ...hBarSpec,
      markDef: { type: 'bar', orient: 'vertical' },
      encoding: {
        x: { field: 'country', type: 'nominal' },
        y: { field: 'value', type: 'quantitative' },
      },
    };
    const narrowArea = { x: 50, y: 50, width: 200, height: 300 };
    const scales = computeScales(vBarSpec, narrowArea, vBarSpec.data);
    // The v9 12px tick size: the geometry this case was written for.
    const twelvePx = resolveTheme({ fonts: { sizes: { axisTick: 12 } } });
    const axes = computeAxes(scales, narrowArea, minimalStrategy, twelvePx);

    // 10 categories at ~19px steps: -45° ribbons would touch (19·sin45 ≈ 14px
    // < one line height), so the ladder escalates to vertical, where the 19px
    // step separation fits — every bar keeps its label.
    expect(axes.x!.tickAngle).toBe(-90);
    expect(axes.x!.ticks.length).toBe(countries.length);
  });

  it('fits the automatic 13px default down to 12px to keep every vertical column label', () => {
    const vBarSpec: NormalizedChartSpec = {
      ...hBarSpec,
      markDef: { type: 'bar', orient: 'vertical' },
      encoding: {
        x: { field: 'country', type: 'nominal' },
        y: { field: 'value', type: 'quantitative' },
      },
    };
    const narrowArea = { x: 50, y: 50, width: 200, height: 300 };
    const scales = computeScales(vBarSpec, narrowArea, vBarSpec.data);

    const unfitted = computeAxes(scales, narrowArea, minimalStrategy, theme);
    expect(unfitted.x!.ticks.length).toBe(countries.length / 2);

    const fitted = fitBandTicks(scales.x!, theme, undefined, true);
    expect(fitted.size).toBe(12);
    expect(fitted.angle).toBe(-90);
    expect(fitted.ticks.map((tick) => tick.label)).toEqual(countries);
  });
});

// ---------------------------------------------------------------------------
// Log scale tick filtering — buildContinuousTicks
// D3 log scales ignore the count hint and return ticks at every sub-power
// position. The engine must filter these down to powers of the base only.
// ---------------------------------------------------------------------------

/**
 * Build a ResolvedScale backed by a D3 log scale, matching what buildLogScale produces.
 * Using a single `base` parameter keeps the D3 scale and channel config in sync,
 * mirroring how they're always derived from the same spec field.
 */

// ---------------------------------------------------------------------------
// Point chart with a nominal y (dot plot): every row is labeled when it fits
// (#181). Only labels that really collide are thinned.
// ---------------------------------------------------------------------------

describe('dot plot y-axis labels every row that fits (#181)', () => {
  const states: [string, number, string][] = [
    ['Minnesota', 79.3, 'MN'],
    ['Nebraska', 78.3, 'NE'],
    ['Wisconsin', 78.1, 'WI'],
    ['North Dakota', 77.9, 'ND'],
    ['Iowa', 77.9, 'IA'],
    ['Illinois', 77.5, 'IL'],
    ['South Dakota', 77.3, 'SD'],
    ['Michigan', 76.8, 'MI'],
    ['Kansas', 76.5, 'KS'],
    ['Ohio', 75.6, 'OH'],
    ['Indiana', 75.4, 'IN'],
    ['Missouri', 75.2, 'MO'],
  ];
  const stateRows = states.map(([state, years, code]) => ({ state, years, code }));

  function dotPlot(
    rows: { state: string; years: number; code?: string }[],
    axis: Record<string, unknown> = {},
    axisTick = 12,
  ) {
    return {
      mark: { type: 'point', trendline: false },
      data: rows,
      theme: { fonts: { sizes: { axisTick } } },
      encoding: {
        x: { field: 'years', type: 'quantitative' },
        y: { field: 'state', type: 'nominal', sort: '-x', axis },
      },
    };
  }

  /** Adjacent drawn y labels sit at least one line of text apart. */
  function expectNoVerticalOverlap(ticks: AxisTick[], fontSize: number) {
    const positions = ticks.map((t) => t.position).sort((p, q) => p - q);
    for (let i = 1; i < positions.length; i++) {
      expect(positions[i] - positions[i - 1]).toBeGreaterThanOrEqual(fontSize * 1.2 - 1e-6);
    }
  }

  for (const [width, height] of [
    [640, 400],
    [640, 300],
  ]) {
    it(`labels all 12 states at ${width}x${height}`, () => {
      const layout = compileChart(dotPlot(stateRows), { width, height });
      expect(layout.axes.y!.ticks.map((t) => t.label)).toEqual(states.map(([s]) => s));
      expect(layout.axes.y!.gridlines).toHaveLength(12);
    });
  }

  for (const axisTick of [12, 14]) {
    for (const width of [330, 360, 680]) {
      it(`labels every row without overlap at ${width}x400, axisTick ${axisTick}`, () => {
        const layout = compileChart(dotPlot(stateRows, {}, axisTick), { width, height: 400 });
        const ticks = layout.axes.y!.ticks;
        expect(ticks).toHaveLength(12);
        expectNoVerticalOverlap(ticks, axisTick);
      });
    }
  }

  it('still thins 60 categories on a 300px tall chart, without overlap', () => {
    const rows = Array.from({ length: 60 }, (_, i) => ({ state: `Region ${i + 1}`, years: i }));
    const layout = compileChart(dotPlot(rows), { width: 640, height: 300 });
    const ticks = layout.axes.y!.ticks;
    expect(ticks.length).toBeLessThan(60);
    expect(ticks.length).toBeGreaterThanOrEqual(2);
    expectNoVerticalOverlap(ticks, 12);
  });

  it('honors an explicit tickCount cap', () => {
    const layout = compileChart(dotPlot(stateRows, { tickCount: 4 }), {
      width: 640,
      height: 400,
    });
    expect(layout.axes.y!.ticks.length).toBeLessThanOrEqual(4);
  });

  for (const axisTick of [12, 14]) {
    it(`labels every labelField row apart at 360x400, axisTick ${axisTick}`, () => {
      const layout = compileChart(dotPlot(stateRows, { labelField: 'code' }, axisTick), {
        width: 360,
        height: 400,
      });
      const ticks = layout.axes.y!.ticks;
      expect(ticks).toHaveLength(12);
      expect(ticks.every((t) => t.subtitle !== undefined)).toBe(true);
      expectNoVerticalOverlap(ticks, axisTick);
    });
  }
});
