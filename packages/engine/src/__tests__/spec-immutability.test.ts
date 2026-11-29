/**
 * Compiling a spec must never write into it. Hosts persist the specs they
 * render, so a default stamped onto the caller's object comes back on save as
 * config the author never wrote, and a later change to that default would not
 * reach charts that were rendered once.
 *
 * Each spec is deeply frozen: in strict-mode ESM any write throws, so these
 * tests catch a mutation wherever in the pipeline it happens.
 */

import type { ChartSpec, LayerSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { compileChart, compileLayer } from '../compile';

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
  }
  return value;
}

const size = { width: 600, height: 400 };

const numeric = [
  { a: 3, b: 12, c: 15, g: 'p' },
  { a: 5, b: 17, c: 21, g: 'q' },
  { a: 8, b: 14, c: 19, g: 'r' },
];

const positionMarks: Array<{ name: string; spec: ChartSpec }> = [
  {
    name: 'line over a temporal x',
    spec: {
      mark: 'line',
      data: [
        { year: '2023', revenue: 5 },
        { year: '2024', revenue: 7 },
      ],
      encoding: {
        x: { field: 'year', type: 'temporal' },
        y: { field: 'revenue', type: 'quantitative' },
      },
    },
  },
  {
    name: 'line whose y already carries a scale object',
    spec: {
      mark: 'line',
      data: [
        { year: '2023', revenue: 5 },
        { year: '2024', revenue: 7 },
      ],
      encoding: {
        x: { field: 'year', type: 'temporal' },
        y: { field: 'revenue', type: 'quantitative', scale: { nice: true } },
      },
    },
  },
  {
    name: 'point',
    spec: {
      mark: 'point',
      data: numeric,
      encoding: {
        x: { field: 'a', type: 'quantitative' },
        y: { field: 'b', type: 'quantitative' },
      },
    },
  },
  {
    name: 'beeswarm',
    spec: {
      mark: 'beeswarm',
      data: numeric,
      encoding: {
        x: { field: 'b', type: 'quantitative' },
        y: { field: 'g', type: 'nominal' },
      },
    },
  },
  {
    name: 'range',
    spec: {
      mark: 'range',
      data: numeric,
      encoding: {
        x: { field: 'b', type: 'quantitative' },
        x2: { field: 'c' },
        y: { field: 'g', type: 'nominal' },
      },
    },
  },
  {
    name: 'text',
    spec: {
      mark: 'text',
      data: numeric,
      encoding: {
        x: { field: 'a', type: 'quantitative' },
        y: { field: 'b', type: 'quantitative' },
        text: { field: 'g' },
      },
    },
  },
  {
    name: 'area over a quantitative x',
    spec: {
      mark: 'area',
      data: numeric,
      encoding: {
        x: { field: 'a', type: 'quantitative' },
        y: { field: 'b', type: 'quantitative' },
      },
    },
  },
  {
    name: 'binned bar',
    spec: {
      mark: 'bar',
      data: [
        { lo: 40, hi: 50, n: 2 },
        { lo: 50, hi: 60, n: 5 },
        { lo: 60, hi: 70, n: 3 },
      ],
      encoding: {
        x: { field: 'lo', type: 'quantitative' },
        x2: { field: 'hi' },
        y: { field: 'n', type: 'quantitative' },
      },
    },
  },
];

describe('compileChart leaves the input spec untouched', () => {
  it.each(positionMarks)('$name', ({ spec }) => {
    const before = structuredClone(spec);
    deepFreeze(spec);

    expect(() => compileChart(spec, size)).not.toThrow();
    expect(spec).toEqual(before);
  });

  it('compiles the same spec object to the same layout every time', () => {
    const spec = structuredClone(positionMarks[1].spec);
    const first = compileChart(spec, size);
    const second = compileChart(spec, size);
    expect(second.axes).toEqual(first.axes);
    expect(second.marks).toEqual(first.marks);
  });

  it('still applies the zero: false default to the compiled scale', () => {
    // y spans 12..17: a zero-anchored domain would start at 0.
    const spec = deepFreeze(structuredClone(positionMarks[2].spec));
    const layout = compileChart(spec, size);
    const ticks = layout.axes.y?.ticks.map((tick) => Number(tick.value)) ?? [];
    expect(ticks.length).toBeGreaterThan(0);
    expect(Math.min(...ticks)).toBeGreaterThan(0);
  });
});

describe('compileLayer leaves the input spec untouched', () => {
  const dualAxis = (): LayerSpec => ({
    layer: [
      {
        mark: 'bar',
        data: [
          { m: 'Jan', v: 10 },
          { m: 'Feb', v: 14 },
        ],
        encoding: {
          x: { field: 'm', type: 'ordinal' },
          y: { field: 'v', type: 'quantitative' },
        },
      },
      {
        mark: 'line',
        data: [
          { m: 'Jan', r: 40 },
          { m: 'Feb', r: 55 },
        ],
        encoding: {
          x: { field: 'm', type: 'ordinal' },
          y: { field: 'r', type: 'quantitative' },
        },
      },
    ],
    resolve: { scale: { y: 'independent' } },
  });

  it('dual-axis layer', () => {
    const spec = dualAxis();
    const before = structuredClone(spec);
    deepFreeze(spec);

    expect(() => compileLayer(spec, size)).not.toThrow();
    expect(spec).toEqual(before);
  });

  it('compiles the same dual-axis layer to the same layout every time', () => {
    const spec = dualAxis();
    const first = compileLayer(spec, size);
    const second = compileLayer(spec, size);
    expect(second.axes).toEqual(first.axes);
    expect(second.marks).toEqual(first.marks);
  });
});
