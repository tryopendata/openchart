import type { AxisConfig, ScaleConfig, TimeTickStep } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { compileChart } from '../../compile';
import type { InternalCompileOptions, LeafContext } from '../../compile/internal-options';

const numeric = (axis: AxisConfig, domain = [0, 700]) => ({
  mark: 'point',
  data: [
    { x: domain[0], y: domain[0] },
    { x: domain[1], y: domain[1] },
  ],
  encoding: {
    x: { field: 'x', type: 'quantitative', scale: { domain }, axis },
    y: { field: 'y', type: 'quantitative', scale: { domain }, axis },
  },
});
const temporal = (tickStep: TimeTickStep, type: ScaleConfig['type'] = 'utc') => ({
  mark: 'line',
  data: [
    { x: '2023-01-01', y: 1 },
    { x: '2024-12-31', y: 2 },
  ],
  encoding: {
    x: { field: 'x', type: 'temporal', scale: { type }, axis: { tickStep, tickCount: 1 } },
    y: { field: 'y', type: 'quantitative' },
  },
});
const options = { width: 680, height: 400 };

describe('authored tick steps', () => {
  it.each([
    { domain: [0, 700], step: 100, expected: [0, 100, 200, 300, 400, 500, 600, 700] },
    { domain: [0, 0.5], step: 0.1, expected: [0, 0.1, 0.2, 0.3, 0.4, 0.5] },
    { domain: [5, 95], step: 20, expected: [20, 40, 60, 80] },
    { domain: [0.07, 0.1], step: 0.01, expected: [0.07, 0.08, 0.09, 0.1] },
  ])('uses multiples of $step in $domain', ({ domain, step, expected }) => {
    const layout = compileChart(numeric({ tickStep: step, tickCount: 1 }, domain), options);
    for (const axis of [layout.axes.x, layout.axes.y]) {
      expect(axis?.ticks.map((tick) => tick.value)).toEqual(expected);
      expect(axis?.ticks.some((tick) => tick.label.includes('00000000000004'))).toBe(false);
    }
  });

  it.each<TimeTickStep>([
    { interval: 'month', step: 3 },
    { interval: 'quarter' },
  ])('uses calendar quarters for %j', (step) => {
    const layout = compileChart(temporal(step), options);
    expect(layout.axes.x?.ticks.map((tick) => new Date(Number(tick.value)).toISOString())).toEqual(
      [2023, 2024].flatMap((year) =>
        ['01', '04', '07', '10'].map((month) => `${year}-${month}-01T00:00:00.000Z`),
      ),
    );
  });

  it('uses UTC year boundaries', () => {
    const spec = temporal({ interval: 'year' });
    const layout = compileChart(
      {
        ...spec,
        data: [
          { x: '2023-01-01', y: 1 },
          { x: '2027-12-31', y: 2 },
        ],
      },
      options,
    );
    expect(layout.axes.x?.ticks.map((tick) => Number(tick.value))).toEqual([
      Date.UTC(2023, 0, 1),
      Date.UTC(2024, 0, 1),
      Date.UTC(2025, 0, 1),
      Date.UTC(2026, 0, 1),
      Date.UTC(2027, 0, 1),
    ]);
  });

  it('uses local calendar month boundaries on time scales', () => {
    const layout = compileChart(temporal({ interval: 'month', step: 3 }, 'time'), options);
    const dates = layout.axes.x!.ticks.map((tick) => new Date(Number(tick.value)));
    expect(dates).toHaveLength(8);
    for (const date of dates)
      expect([date.getMonth() % 3, date.getDate(), date.getHours()]).toEqual([0, 1, 0]);
  });

  it('falls back to automatic ticks above the 100 tick cap', () => {
    const baseline = compileChart(numeric({}), options);
    const stepped = compileChart(numeric({ tickStep: 1 }), options);
    expect(stepped.axes).toEqual(baseline.axes);
    const spec = temporal({ interval: 'minute' });
    const auto = {
      ...spec,
      encoding: { ...spec.encoding, x: { ...spec.encoding.x, axis: { tickCount: 1 } } },
    };
    expect(compileChart(spec, options).axes).toEqual(compileChart(auto, options).axes);
  });

  it('gives explicit values priority over a step', () => {
    const layout = compileChart(numeric({ values: [25, 125], tickStep: 100 }), options);
    expect(layout.axes.x?.ticks.map((tick) => tick.value)).toEqual([25, 125]);
    expect(layout.axes.y?.ticks.map((tick) => tick.value)).toEqual([25, 125]);
  });

  for (const width of [330, 360, 680])
    for (const axisTick of [12, 14]) {
      it(`preserves authored ticks and plans their labels at ${width}px / ${axisTick}px`, () => {
        const leafContext: LeafContext = {};
        const compileOptions: InternalCompileOptions = {
          width,
          height: 220,
          theme: { fonts: { sizes: { axisTick } } },
          leafContext,
        };
        const layout = compileChart(numeric({ tickStep: 100, tickCount: 1 }), compileOptions);
        const expected = [0, 100, 200, 300, 400, 500, 600, 700];
        expect(layout.axes.x?.ticks.map((tick) => tick.value)).toEqual(expected);
        expect(layout.axes.y?.ticks.map((tick) => tick.value)).toEqual(expected);
        expect(leafContext.plan?.yTickValues).toEqual(expected);
      });
    }
});
