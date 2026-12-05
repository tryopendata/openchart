import type { ChartLayout, ChartSpec, DataRow } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { compileChart, compileLayer } from '../../../compile';

const dimensions = { width: 720, height: 440 };
const A = '#146f86';
const B = '#9c3c26';
const C = '#316929';
const MUTED = '#d4d4d8';

function rows(series: string[], panel = 'One'): DataRow[] {
  return series.flatMap((name, i) =>
    [1, 2, 3].map((x) => ({ x, y: 6 + x + i, upper: 12 + x + i, series: name, panel })),
  );
}

function overlap(data = rows(['A', 'B', 'C']), highlight?: string[]): ChartSpec {
  return {
    mark: 'area',
    data,
    encoding: {
      x: { field: 'x', type: 'ordinal' },
      y: { field: 'y', type: 'quantitative', stack: false },
      color: { field: 'series', type: 'nominal', highlight, scale: { range: [A, B, C] } },
    },
  };
}

function fills(marks: ChartLayout['marks']) {
  return marks
    .filter((mark) => mark.type === 'area')
    .map((mark) => [mark.seriesKey, mark.fill, mark.fillOpacity]);
}

function fade(color: string, opacity = 0.2) {
  return {
    gradient: 'linear',
    x1: 0,
    y1: 0,
    x2: 0,
    y2: 1,
    stops: [
      { offset: 0, color, opacity },
      { offset: 1, color, opacity: 0 },
    ],
  };
}

describe('overlap area fills', () => {
  it('keeps the solo fade when another color series has only null y values', () => {
    const absent = rows(['B']).map((row) => ({ ...row, y: null }));
    const { marks } = compileChart(overlap([...rows(['A']), ...absent]), dimensions);
    expect(fills(marks)).toEqual([['A', fade(A), 1]]);
  });

  it('uses flat translucent series colors for a two-series overlap with stack: null', () => {
    const input = overlap(rows(['A', 'B']));
    input.encoding.y = { field: 'y', type: 'quantitative', stack: null };
    expect(fills(compileChart(input, dimensions).marks)).toEqual([
      ['A', A, 0.12],
      ['B', B, 0.12],
    ]);
  });

  it('draws only the lines for three unhighlighted series and retains their observations', () => {
    const input = overlap();
    const { marks } = compileChart(input, dimensions);
    expect(fills(marks)).toEqual([
      ['A', A, 0],
      ['B', B, 0],
      ['C', C, 0],
    ]);
    const areas = marks.filter((mark) => mark.type === 'area');
    const lines = marks.filter((mark) => mark.type === 'line');
    expect(
      lines.map(({ seriesKey, path, dataPoints }) => ({ seriesKey, path, dataPoints })),
    ).toEqual(
      areas.map(({ seriesKey, topPath, dataPoints }) => ({
        seriesKey,
        path: topPath,
        dataPoints,
      })),
    );
    expect(lines.map((line) => line.path)).toEqual(
      ['A', 'B', 'C'].map(() => expect.stringMatching(/^M.+/)),
    );
    expect(lines.flatMap((line) => line.dataPoints?.map((point) => point.datum) ?? [])).toEqual(
      input.data,
    );
  });

  it('gives the sole highlighted series a solo fade in dark mode', () => {
    const layout = compileChart(overlap(undefined, ['B']), { ...dimensions, darkMode: true });
    expect(layout.theme.isDark).toBe(true);
    expect(fills(layout.marks)).toEqual([
      ['A', layout.theme.colors.muted, 0],
      ['C', layout.theme.colors.muted, 0],
      ['B', fade(B), 1],
    ]);
  });

  it('gives multiple highlighted series flat fills and leaves the muted series clear', () => {
    const { marks } = compileChart(overlap(undefined, ['A', 'C']), dimensions);
    expect(fills(marks)).toEqual([
      ['B', MUTED, 0],
      ['A', A, 0.12],
      ['C', C, 0.12],
    ]);
  });

  it('keeps flat fills when three of four series are highlighted', () => {
    const input = overlap(rows(['A', 'B', 'C', 'D']), ['A', 'B', 'C']);
    expect(fills(compileChart(input, dimensions).marks)).toEqual([
      ['D', MUTED, 0],
      ['A', A, 0.12],
      ['B', B, 0.12],
      ['C', C, 0.12],
    ]);
  });

  it('counts series across the figure even when each facet resolves its own color scale', () => {
    const input = overlap([
      ...rows(['A']),
      ...rows(['A', 'B'], 'Two'),
      ...rows(['A', 'B', 'C'], 'Three'),
    ]);
    input.encoding.facet = { field: 'panel', type: 'nominal', columns: 3, sort: null };
    input.resolve = { scale: { color: 'independent' } };
    const layout = compileChart(input, dimensions);
    expect(layout.facet?.panels.map(({ key, marks }) => [key, fills(marks)])).toEqual([
      ['One', [['A', A, 0]]],
      [
        'Two',
        [
          ['A', A, 0],
          ['B', B, 0],
        ],
      ],
      [
        'Three',
        [
          ['A', A, 0],
          ['B', B, 0],
          ['C', C, 0],
        ],
      ],
    ]);
  });

  it.each([
    { highlight: undefined },
    { highlight: ['C'] },
  ])('keeps three interval bands filled with highlight $highlight', ({ highlight }) => {
    const input = overlap(undefined, highlight);
    input.encoding.y2 = { field: 'upper', type: 'quantitative' };
    expect(fills(compileChart(input, dimensions).marks)).toEqual([
      ['A', fade(highlight ? MUTED : A, 0.14), 1],
      ['B', fade(highlight ? MUTED : B, 0.14), 1],
      ['C', fade(C, 0.14), 1],
    ]);
  });

  it('honors an explicit gradient and an explicit flat fill opacity on muted series', () => {
    const input = overlap(undefined, ['C']);
    const gradient = fade('#445566', 0.6);
    expect(
      fills(compileChart({ ...input, mark: { type: 'area', fill: gradient } }, dimensions).marks),
    ).toEqual([
      ['A', gradient, 1],
      ['B', gradient, 1],
      ['C', gradient, 1],
    ]);
    expect(
      fills(
        compileChart({ ...input, mark: { type: 'area', fillOpacity: 0.35 } }, dimensions).marks,
      ),
    ).toEqual([
      ['A', MUTED, 0.35],
      ['B', MUTED, 0.35],
      ['C', C, 0.35],
    ]);
    expect(
      fills(
        compileChart(
          {
            ...input,
            mark: { type: 'area', fill: '#445566', fillOpacity: 0.5 },
          },
          dimensions,
        ).marks,
      ),
    ).toEqual([
      ['A', '#445566', 0.5],
      ['B', '#445566', 0.5],
      ['C', '#445566', 0.5],
    ]);
  });

  it('keeps density curves flat and filled through density sugar', () => {
    const input = overlap(undefined, ['C']);
    const layout = compileChart(
      {
        mark: 'density',
        data: input.data,
        encoding: {
          x: { field: 'y', type: 'quantitative' },
          color: input.encoding.color,
        },
      },
      dimensions,
    );
    expect(fills(layout.marks)).toEqual([
      ['A', MUTED, 0.4],
      ['B', MUTED, 0.4],
      ['C', C, 0.4],
    ]);
  });

  it('keeps the overlap fill rules in an area layer', () => {
    const input = overlap();
    const layout = compileLayer({ layer: [input, { ...input, mark: 'line' }] }, dimensions);
    expect(fills(layout.marks)).toEqual([
      ['A', A, 0],
      ['B', B, 0],
      ['C', C, 0],
    ]);
  });
});
