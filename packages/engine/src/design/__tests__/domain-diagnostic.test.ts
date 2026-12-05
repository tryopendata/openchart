import type {
  ChartSpec,
  DesignDiagnostic,
  LayerSpec,
  ScaleConfig,
} from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { compileChart, compileLayer, diagnoseChart } from '../../index';

function spec(
  scale?: ScaleConfig,
  values: unknown[] = [10, 20, 30, 40, 50, 100, 400, 501, 600, 700],
): ChartSpec {
  return {
    mark: 'bar',
    data: values.map((value, i) => ({ category: `C${i}`, value })),
    encoding: {
      x: { field: 'category', type: 'nominal' },
      y: { field: 'value', type: 'quantitative', scale },
    },
  };
}
function diagnostics(input: ChartSpec) {
  const layout = compileChart(input, { width: 680, height: 400 });
  return diagnoseChart(input, layout).filter((d) => d.code === 'data.outside-domain');
}

describe('authored domains hiding observations', () => {
  const domain = spec({ domain: [0, 500] }, [10, 501]);
  const inside = spec(undefined, [10, 20]);
  const outside = spec(undefined, [10, 501]);
  const inherited = { mark: 'bar' } as const;
  it.each([
    {
      name: 'root',
      input: {
        encoding: domain.encoding,
        layer: [outside, outside].map(({ data }) => ({ ...inherited, data })),
      },
      path: '/encoding/y/scale',
    },
    {
      name: 'sibling leaf',
      input: { layer: [outside, { ...inside, encoding: domain.encoding }] },
      path: '/layer/1/encoding/y/scale',
    },
    {
      name: 'intermediate layer',
      input: {
        layer: [
          inside,
          { encoding: domain.encoding, data: outside.data, layer: [inherited, inherited] },
        ],
      },
      path: '/layer/1/encoding/y/scale',
    },
  ] satisfies {
    name: string;
    input: LayerSpec;
    path: string;
  }[])('reports a domain from the $name once at its authored path', ({ input, path }) => {
    const reports: DesignDiagnostic[] = [];
    const layout = compileLayer(input, {
      width: 680,
      height: 400,
      onDiagnostic: (report) => reports.push(report),
    });
    expect(reports.filter(({ code }) => code === 'data.outside-domain')).toEqual([
      {
        code: 'data.outside-domain',
        path,
        severity: 'warning',
        status: 'failed',
        origin: 'author',
        viewport: layout.dimensions,
        message: '1 observation falls outside the y axis domain (0 to 500).',
      },
    ]);
  });

  it('reports out-of-domain observations at the nested leaf that contains them', () => {
    const input = spec({ domain: [0, 500] }, [10, 501]);
    const reports: DesignDiagnostic[] = [];
    const layout = compileLayer(
      { layer: [spec(undefined, [10]), { layer: [input] }] },
      { width: 680, height: 400, onDiagnostic: (report) => reports.push(report) },
    );
    expect(reports.filter(({ code }) => code === 'data.outside-domain')).toEqual([
      {
        code: 'data.outside-domain',
        path: '/layer/1/layer/0/encoding/y/scale',
        severity: 'warning',
        status: 'failed',
        origin: 'author',
        viewport: layout.dimensions,
        message: '1 observation falls outside the y axis domain (0 to 500).',
      },
    ]);
  });

  it.each([
    'nominal',
    'ordinal',
  ] as const)('detects the renderer default stack on %s columns', (type) => {
    const input: ChartSpec = {
      mark: 'bar',
      data: [
        { category: 'A', value: 60, series: 'One' },
        { category: 'A', value: 60, series: 'Two' },
      ],
      encoding: {
        x: { field: 'category', type },
        y: { field: 'value', type: 'quantitative', scale: { domain: [0, 100] } },
        color: { field: 'series', type: 'nominal' },
      },
    };
    expect(diagnostics(input)).toEqual([
      expect.objectContaining({
        message: '1 observation falls outside the y axis domain (0 to 100).',
      }),
    ]);
  });
  it('groups equivalent temporal objects into the same stack', () => {
    const input: ChartSpec = {
      mark: 'bar',
      data: [
        { date: new Date('2024-01-01'), value: 60, series: 'One' },
        { date: new Date('2024-01-01'), value: 60, series: 'Two' },
      ],
      encoding: {
        x: { field: 'date', type: 'temporal' },
        y: { field: 'value', type: 'quantitative', stack: 'zero', scale: { domain: [0, 100] } },
        color: { field: 'series', type: 'nominal' },
      },
    };
    expect(diagnostics(input)).toEqual([
      expect.objectContaining({
        message: '1 observation falls outside the y axis domain (0 to 100).',
      }),
    ]);
  });
  it.each([
    [
      [
        { series: 'A', value: 60 },
        { series: 'A', value: 60 },
      ],
      [0, 100],
      0,
    ],
    [
      [
        { series: 'A', value: 80 },
        { series: 'B', value: -60 },
        { series: 'C', value: 60 },
      ],
      [0, 100],
      0,
    ],
    [
      [
        { series: 'A', value: 80 },
        { series: 'B', value: 80 },
        { series: 'C', value: -100 },
      ],
      [0, 100],
      1,
    ],
  ] satisfies [
    { series: string; value: number }[],
    number[],
    number,
  ][])('uses drawn area boundaries for %j', (rows, domain, count) => {
    const input: ChartSpec = {
      mark: 'area',
      data: rows.map((row) => ({ ...row, date: '2024-01-01' })),
      encoding: {
        x: { field: 'date', type: 'temporal' },
        y: { field: 'value', type: 'quantitative', scale: { domain } },
        color: { field: 'series', type: 'nominal' },
      },
    };
    expect(diagnostics(input)).toEqual(
      count
        ? [
            expect.objectContaining({
              message: '1 observation falls outside the y axis domain (0 to 100).',
            }),
          ]
        : [],
    );
  });
  it.each([
    [{ domain: [0, 500] }, undefined, 3, '0 to 500'],
    [{ domain: [0, 500] }, [10, 501], 1, '0 to 500'],
    [{ domainMax: 500 }, undefined, 3, 'auto to 500'],
    [{ domainMin: 0 }, [-1, 10], 1, '0 to auto'],
  ] satisfies [
    ScaleConfig,
    unknown[] | undefined,
    number,
    string,
  ][])('counts values with %j', (scale, values, count, bounds) => {
    const input = spec(scale, values);
    const layout = compileChart(input, { width: 680, height: 400 });
    expect(diagnostics(input)).toEqual([
      {
        code: 'data.outside-domain',
        path: '/encoding/y/scale',
        severity: 'warning',
        status: 'failed',
        origin: 'author',
        viewport: layout.dimensions,
        message: `${count} ${count === 1 ? 'observation falls' : 'observations fall'} outside the y axis domain (${bounds}).`,
      },
    ]);
  });

  it('handles the quantitative x channel', () => {
    const input = spec({ domain: [0, 500] });
    input.encoding = { x: input.encoding.y, y: input.encoding.x };
    expect(diagnostics(input)).toEqual([
      expect.objectContaining({
        path: '/encoding/x/scale',
        message: '3 observations fall outside the x axis domain (0 to 500).',
      }),
    ]);
  });

  it('parses temporal values and preserves authored date bounds', () => {
    const input: ChartSpec = {
      mark: 'line',
      data: [
        { date: '2024-01-01', value: 1 },
        { date: '2024-07-01', value: 2 },
      ],
      encoding: {
        x: { field: 'date', type: 'temporal', scale: { domain: ['2024-01-01', '2024-06-30'] } },
        y: { field: 'value', type: 'quantitative' },
      },
    };
    expect(diagnostics(input)).toEqual([
      expect.objectContaining({
        path: '/encoding/x/scale',
        message: '1 observation falls outside the x axis domain (2024-01-01 to 2024-06-30).',
      }),
    ]);
  });

  it.each([
    spec(),
    spec({ domain: [0, 500], clip: true }),
    spec({ domain: [0, 500] }, [0, 500]),
  ])('does not warn for clipping, automatic domains, inside or invalid values', (input) => {
    expect(diagnostics(input)).toEqual([]);
  });

  it('does not count missing and nonnumeric observations', () => {
    const layout = compileChart(spec(), { width: 680, height: 400 });
    expect(
      diagnoseChart(
        spec({ domain: [0, 500] }, [null, undefined, '', 'no', Infinity, 10]),
        layout,
      ).filter((d) => d.code === 'data.outside-domain'),
    ).toEqual([]);
  });

  it.each([
    true,
    'zero',
    'normalize',
    'center',
    null,
  ] as const)('compares signed stack sums for %s', (stack) => {
    const input = spec({ domain: [-100, 100] });
    input.data = [60, 60, -60, -60].map((value, i) => ({ category: 'A', value, series: `S${i}` }));
    input.encoding = {
      ...input.encoding,
      y: { ...input.encoding.y, field: 'value', type: 'quantitative', stack },
      color: { field: 'series', type: 'nominal' },
    };
    expect(diagnostics(input)).toEqual(
      stack === true || stack === 'zero'
        ? [
            expect.objectContaining({
              message: '2 observations fall outside the y axis domain (-100 to 100).',
            }),
          ]
        : [],
    );
  });

  it('recognizes default stacking on temporal columns and areas', () => {
    const input: ChartSpec = {
      ...spec({ domainMax: 100 }),
      data: [
        { category: '2024-01-01', value: 60, series: 'A' },
        { category: '2024-01-01', value: 60, series: 'B' },
      ],
      encoding: {
        x: { field: 'category', type: 'temporal' },
        y: { field: 'value', type: 'quantitative', scale: { domainMax: 100 } },
        color: { field: 'series', type: 'nominal' },
      },
    };
    for (const mark of ['bar', 'area'] as const) {
      expect(diagnostics({ ...input, mark })).toEqual([
        expect.objectContaining({
          message: '1 observation falls outside the y axis domain (auto to 100).',
        }),
      ]);
    }
  });
});
