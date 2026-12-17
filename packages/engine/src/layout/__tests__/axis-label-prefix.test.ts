import type { AxisConfig } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { compileChart, compileLayer } from '../../compile';

const chart = (axis: AxisConfig) => ({
  mark: 'line',
  data: [
    { x: '2023', y: 100 },
    { x: '2024', y: 700 },
  ],
  encoding: {
    x: { field: 'x', type: 'temporal' },
    y: { field: 'y', type: 'quantitative', scale: { domain: [0, 700] }, axis },
  },
});

describe('axis label prefix', () => {
  it.each([undefined, ',.0f'])('wraps numeric ticks with affixes (format %s)', (format) => {
    const layout = compileChart(
      chart({ format, values: [100, 700], labelPrefix: '$', labelSuffix: 'bn' }),
      { width: 680, height: 400 },
    );
    expect(layout.axes.y?.ticks.map((tick) => tick.label)).toEqual(['$100bn', '$700bn']);
  });

  it.each([undefined, '%Y'])('prefixes temporal ticks (format %s)', (format) => {
    const spec = chart({});
    const baseline = compileChart(
      {
        ...spec,
        encoding: {
          ...spec.encoding,
          x: { ...spec.encoding.x, axis: { format, values: ['2023', '2024'] } },
        },
      },
      { width: 680, height: 400 },
    );
    const prefixed = compileChart(
      {
        ...spec,
        encoding: {
          ...spec.encoding,
          x: {
            ...spec.encoding.x,
            axis: { format, values: ['2023', '2024'], labelPrefix: 'Year ', labelSuffix: ' AD' },
          },
        },
      },
      { width: 680, height: 400 },
    );
    expect(prefixed.axes.x?.ticks.map((tick) => tick.label)).toEqual(
      baseline.axes.x?.ticks.map((tick) => `Year ${tick.label} AD`),
    );
  });

  it('prefixes explicit string ticks', () => {
    const layout = compileChart(
      {
        mark: 'bar',
        data: [{ x: 'A', y: 1 }],
        encoding: {
          x: {
            field: 'x',
            type: 'nominal',
            axis: { values: ['A'], labelPrefix: '[', labelSuffix: ']' },
          },
          y: { field: 'y', type: 'quantitative' },
        },
      },
      { width: 680, height: 400 },
    );
    expect(layout.axes.x?.ticks.map((tick) => tick.label)).toEqual(['[A]']);
  });

  it('prefixes automatic string ticks', () => {
    const layout = compileChart(
      {
        mark: 'bar',
        data: [{ x: 'A', y: 1 }],
        encoding: {
          x: { field: 'x', type: 'nominal', axis: { labelPrefix: '[', labelSuffix: ']' } },
          y: { field: 'y', type: 'quantitative' },
        },
      },
      { width: 680, height: 400 },
    );
    expect(layout.axes.x?.ticks.map((tick) => tick.label)).toEqual(['[A]']);
  });

  for (const width of [330, 360, 680])
    for (const axisTick of [12, 14]) {
      it(`measures affixes in the y gutter at ${width}px / ${axisTick}px`, () => {
        const options = { width, height: 400, theme: { fonts: { sizes: { axisTick } } } };
        const baseline = compileChart(chart({ tickPosition: 'gutter' }), options);
        const prefixed = compileChart(
          chart({ tickPosition: 'gutter', labelPrefix: 'Revenue USD ' }),
          options,
        );
        expect(prefixed.area.x).toBeGreaterThan(baseline.area.x);
        expect(prefixed.axes.y?.ticks.map((tick) => tick.label)).toEqual(
          baseline.axes.y?.ticks.map((tick) => `Revenue USD ${tick.label}`),
        );
        const empty = compileChart(
          chart({ tickPosition: 'gutter', labelPrefix: '', labelSuffix: '' }),
          options,
        );
        expect(empty.axes.y?.ticks).toEqual(baseline.axes.y?.ticks);
      });

      it(`measures categorical affixes at ${width}px / ${axisTick}px`, () => {
        const spec = {
          mark: 'bar',
          data: [{ x: 1, y: 'A' }],
          encoding: {
            x: { field: 'x', type: 'quantitative' },
            y: { field: 'y', type: 'nominal', axis: {} },
          },
        };
        const options = { width, height: 400, theme: { fonts: { sizes: { axisTick } } } };
        const baseline = compileChart(spec, options);
        const prefixed = compileChart(
          {
            ...spec,
            encoding: {
              ...spec.encoding,
              y: { ...spec.encoding.y, axis: { labelPrefix: 'Region: ' } },
            },
          },
          options,
        );
        expect(prefixed.axes.y?.ticks.map((tick) => tick.label)).toEqual(['Region: A']);
        expect(prefixed.area.x).toBeGreaterThan(baseline.area.x);
      });

      it(`measures right-axis affixes at ${width}px / ${axisTick}px`, () => {
        const leaf = (axis: AxisConfig) => ({
          mark: 'line',
          data: [
            { x: '2023', y: 100 },
            { x: '2024', y: 700 },
          ],
          encoding: {
            x: { field: 'x', type: 'temporal' },
            y: { field: 'y', type: 'quantitative', axis },
          },
        });
        const options = { width, height: 400, theme: { fonts: { sizes: { axisTick } } } };
        const baseline = compileLayer(
          { resolve: { scale: { y: 'independent' } }, layer: [leaf({}), leaf({})] },
          options,
        );
        const prefixed = compileLayer(
          {
            resolve: { scale: { y: 'independent' } },
            layer: [leaf({}), leaf({ labelPrefix: 'Revenue: ' })],
          },
          options,
        );
        const rightMargin = (layout: typeof baseline) =>
          layout.dimensions.width - layout.area.x - layout.area.width;
        expect(prefixed.axes.y2?.ticks).toHaveLength(8);
        expect(prefixed.axes.y2?.ticks.every((tick) => tick.label.startsWith('Revenue: '))).toBe(
          true,
        );
        expect(rightMargin(prefixed)).toBeGreaterThan(rightMargin(baseline));
      });
    }
});
