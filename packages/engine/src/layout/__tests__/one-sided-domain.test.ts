import type { ScaleConfig } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { compileChart, compileLayer } from '../../compile';
import type { InternalCompileOptions, LeafContext } from '../../compile/internal-options';

const data = [
  { date: '2023', value: 120 },
  { date: '2024', value: 640 },
];
const specFor = (scale: ScaleConfig) => ({
  mark: 'bar',
  data,
  encoding: {
    x: { field: 'date', type: 'temporal' },
    y: { field: 'value', type: 'quantitative', scale },
  },
});
const options = { width: 680, height: 400 };

describe('one-sided quantitative domains', () => {
  it.each<[ScaleConfig, number[]]>([
    [{ domainMin: 0 }, [0, 650]],
    [{ domainMax: 700 }, [0, 700]],
    [{ domainMax: 700, zero: false }, [100, 700]],
    [{ domainMin: 100, nice: false }, [100, 640]],
    [{ domainMax: 50, zero: false }, [45, 50]],
    [{ domainMin: 1000 }, [1000, 1100]],
    [{ type: 'log', domainMin: 1 }, [1, 1000]],
    [{ type: 'pow', domainMin: 100, nice: false }, [100, 640]],
    [{ type: 'sqrt', domainMin: 100, nice: false }, [100, 640]],
    [{ type: 'symlog', domainMin: 100, nice: false }, [100, 640]],
    [{ domain: [0, 10] }, [0, 10]],
  ])('fits the open end for %j', (scale, expected) => {
    const layout = compileChart(specFor(scale), options);
    // Nonlinear inversion of a domain endpoint introduces floating-point noise.
    expect(layout.yInvert?.topData).toBeCloseTo(expected[0], 10);
    expect(layout.yInvert?.bottomData).toBeCloseTo(expected[1], 10);
  });

  it('nices the free end after fixing a line axis at zero', () => {
    const layout = compileChart({ ...specFor({ domainMin: 0 }), mark: 'line' }, options);
    expect([layout.yInvert?.topData, layout.yInvert?.bottomData]).toEqual([0, 650]);
  });

  it('fits stack sums before applying the fixed end', () => {
    const layout = compileChart(
      {
        mark: 'bar',
        data: [
          { category: 'A', series: 'one', value: 30 },
          { category: 'A', series: 'two', value: 50 },
        ],
        encoding: {
          x: { field: 'category', type: 'nominal' },
          y: { field: 'value', type: 'quantitative', stack: 'zero', scale: { domainMax: 100 } },
          color: { field: 'series', type: 'nominal' },
        },
      },
      options,
    );
    expect([layout.yInvert?.topData, layout.yInvert?.bottomData]).toEqual([0, 100]);
  });

  for (const mark of ['bar', 'area'])
    for (const axis of ['x', 'y']) {
      if (mark === 'area' && axis === 'x') continue;
      for (const stack of ['normalize', 'center']) {
        it(`applies bounds to the ${mark} ${axis} ${stack} stack domain`, () => {
          const domainMin = stack === 'normalize' ? 0.2 : -30;
          const domainMax = stack === 'normalize' ? 0.8 : 30;
          const value = {
            field: 'value',
            type: 'quantitative',
            stack,
            scale: { domainMin, domainMax },
          };
          const category = { field: 'category', type: mark === 'area' ? 'ordinal' : 'nominal' };
          const layout = compileChart(
            {
              mark,
              data: [
                { category: 'A', series: 'one', value: 30 },
                { category: 'A', series: 'two', value: 50 },
              ],
              encoding: {
                x: axis === 'x' ? value : category,
                y: axis === 'y' ? value : category,
                color: { field: 'series', type: 'nominal' },
              },
            },
            options,
          );
          const invert = axis === 'x' ? layout.xInvert : layout.yInvert;
          expect([invert?.topData, invert?.bottomData]).toEqual([domainMin, domainMax]);
        });
      }
    }

  it('keeps the shared facet domain fixed in every panel', () => {
    const base = specFor({ domainMin: 100 });
    const spec = {
      ...base,
      encoding: { ...base.encoding, y: { ...base.encoding.y, axis: { values: [100, 700] } } },
    };
    const layout = compileChart(
      {
        ...spec,
        data: data.flatMap((row) => ['A', 'B'].map((panel) => ({ ...row, panel }))),
        encoding: { ...spec.encoding, facet: { field: 'panel', type: 'nominal', columns: 1 } },
        resolve: { scale: { y: 'shared' } },
      },
      options,
    );
    expect(layout.facet?.panels).toHaveLength(2);
    expect(layout.facet!.panels).toHaveLength(2);
    for (const panel of layout.facet!.panels) {
      const tick = panel.axes.y?.ticks.find((tick) => tick.value === 100);
      expect(tick?.position).toBeCloseTo(panel.area.y + panel.area.height, 8);
    }
  });

  it('keeps a primary fixed top on the shared layer axis and peer marks', () => {
    const primary = specFor({ domainMax: 500 });
    const layout = compileLayer(
      {
        layer: [
          primary,
          {
            mark: 'point',
            data: [
              { date: '2024', value: 250 },
              { date: '2024', value: 900 },
            ],
            encoding: {
              ...primary.encoding,
              y: { field: 'value', type: 'quantitative' },
            },
          },
        ],
      },
      options,
    );
    expect(layout.yInvert?.bottomData).toBe(500);
    const point = layout.marks.find((mark) => mark.type === 'point');
    expect(point?.type === 'point' && point.cy).toBeCloseTo(
      layout.area.y + layout.area.height / 2,
      8,
    );
  });

  it('plans the same y ticks it draws', () => {
    const leafContext: LeafContext = {};
    const compileOptions: InternalCompileOptions = { ...options, leafContext };
    const layout = compileChart(specFor({ domainMin: 100 }), compileOptions);
    expect(leafContext.plan?.yTickValues).toEqual(layout.axes.y?.ticks.map((tick) => tick.value));
  });

  it('shares a fixed x endpoint with the peer of an independent-y layer', () => {
    const layout = compileLayer(
      {
        resolve: { scale: { y: 'independent' } },
        layer: [
          {
            mark: 'point',
            data: [
              { x: 0, y: 0 },
              { x: 640, y: 20 },
            ],
            encoding: {
              x: {
                field: 'x',
                type: 'quantitative',
                scale: { domainMax: 500 },
                axis: { values: [0, 250, 500] },
              },
              y: { field: 'y', type: 'quantitative' },
            },
          },
          {
            mark: 'point',
            data: [
              { x: 250, y: 10 },
              { x: 900, y: 100 },
            ],
            encoding: {
              x: { field: 'x', type: 'quantitative' },
              y: { field: 'y', type: 'quantitative' },
            },
          },
        ],
      },
      options,
    );
    expect(layout.xInvert?.bottomData).toBe(500);
    const peer = layout.marks.filter((mark) => mark.type === 'point')[2];
    const midpoint = layout.axes.x?.ticks.find((tick) => tick.value === 250);
    expect(peer.cx).toBeCloseTo(midpoint!.position, 8);
  });

  for (const side of [0, 1])
    for (const scale of [{ domainMin: 100 }, { domainMax: 500 }]) {
      it(`preserves independent y endpoint ${JSON.stringify(scale)} on side ${side}`, () => {
        const leaf = (fixed: boolean) => ({
          ...specFor(fixed ? scale : {}),
          mark: 'line',
          encoding: {
            ...specFor({}).encoding,
            y: {
              field: 'value',
              type: 'quantitative',
              scale: fixed ? scale : {},
              axis: { values: [100, 500] },
            },
          },
        });
        const layout = compileLayer(
          { resolve: { scale: { y: 'independent' } }, layer: [leaf(side === 0), leaf(side === 1)] },
          options,
        );
        const fixedAxis = side === 0 ? layout.axes.y : layout.axes.y2;
        if ('domainMin' in scale)
          expect(fixedAxis?.ticks.find((tick) => tick.value === 100)?.position).toBeCloseTo(
            layout.area.y + layout.area.height,
            8,
          );
        else
          expect(fixedAxis?.ticks.find((tick) => tick.value === 500)?.position).toBeCloseTo(
            layout.area.y,
            8,
          );
      });
    }
});
