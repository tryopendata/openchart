/** Shared positions must agree in the drawing, the axes and the interaction anchors. */
import type { DesignDiagnostic } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { compileChart, validateSpec } from '../../index';

const size = { width: 660, height: 420 };
const data = ['A', 'B', 'C', 'D'].map((k, i) => ({ k, v: i + 1 }));
const x = { field: 'k', type: 'ordinal' };
const y = { field: 'v', type: 'quantitative' };
const encoding = { x, y };
const line = { mark: 'line' };
const point = { mark: 'point' };
const independent = { scale: { y: 'independent' }, axis: { y: 'independent' } };
const spec = { data, encoding, layer: [line, point] };

describe('shared positions', () => {
  it('keeps reversed and sparse overlays on the ranked primary vertices and appends unseen levels', () => {
    const input = {
      ...spec,
      layer: [
        { ...line, encoding: { x: { ...x, sort: 'descending', scale: { padding: 0.2 } } } },
        { ...point, data: [...data].reverse() },
        { ...point, data: [data[1]] },
        { ...point, data: [{ k: 'E', v: 5 }] },
      ],
    };
    const before = structuredClone(input);
    const layout = compileChart(input, size);
    const [trend, ...dots] = layout.marks;
    if (trend.type !== 'line') throw new Error('Missing trend');
    const levels = ['D', 'C', 'B', 'A', 'E'];
    const positions = levels.map(
      (_, i) =>
        layout.xInvert!.topPixel +
        ((i + 0.2) * (layout.xInvert!.bottomPixel - layout.xInvert!.topPixel)) / 4.4,
    );
    const center = (k: string) => expect.closeTo(positions[levels.indexOf(k)], 6);
    expect(layout.xInvert?.domain).toEqual(levels);
    expect(layout.xInvert?.positions).toEqual(levels.map(center));
    expect(layout.axes.x?.ticks.map((t) => [t.value, t.position])).toEqual(
      levels.map((k) => [k, center(k)]),
    );
    expect(trend.points.map((p) => p.x)).toEqual(data.map((row) => center(row.k)));
    expect(dots.map((m) => m.type === 'point' && [m.data.k, m.cx])).toEqual(
      ['D', 'C', 'B', 'A', 'B', 'E'].map((k) => [k, center(k)]),
    );
    expect(input).toEqual(before);
  });

  it.each([
    330, 360, 680,
  ])('centers a dual-axis line on padded bars with formatted ticks at %i px', (width) => {
    for (const axisTick of [12, 14]) {
      const input = {
        ...spec,
        resolve: independent,
        theme: { fonts: { sizes: { axisTick } } },
        encoding: { x: { ...x, axis: { labelPrefix: 'Team ' } }, y },
        layer: [
          line,
          {
            mark: 'bar',
            encoding: { x: { ...x, scale: { paddingInner: 0.4, paddingOuter: 0.15 } } },
          },
        ],
      };
      const layout = compileChart(input, { ...size, width });
      const [trend, ...bars] = layout.marks;
      if (trend.type !== 'line') throw new Error('Missing trend');
      const centers = bars.map((bar) => {
        if (bar.type !== 'rect') throw new Error('Missing bar');
        return expect.closeTo(bar.x + bar.width / 2, 6);
      });
      expect(trend.points.map((p) => p.x)).toEqual(centers);
      expect(trend.dataPoints?.map((p) => p.x)).toEqual(centers);
      expect(layout.xInvert?.positions).toEqual(centers);
    }
  });

  it('uses one explicit category domain from a peer on a horizontal band and sparse overlay', () => {
    const domain = ['D', 'A', 'B', 'missing', 'C'];
    const layout = compileChart(
      {
        data,
        encoding: { x: y, y: { ...x, sort: 'ascending' } },
        layer: [
          { mark: 'bar' },
          { ...point, data: [data[0]], encoding: { y: { ...x, scale: { domain } } } },
        ],
      },
      size,
    );
    const bars = layout.marks.filter((m) => m.type === 'rect');
    const dot = layout.marks.find((m) => m.type === 'point');
    expect(layout.yInvert?.domain).toEqual(domain);
    expect(bars.map((m) => [m.data.k, m.y + m.height / 2])).toEqual(
      data.map(({ k }) => [k, expect.closeTo(layout.yInvert!.positions![domain.indexOf(k)], 6)]),
    );
    expect(dot?.cy).toBeCloseTo(layout.yInvert!.positions![1], 6);
  });

  it('unions filtered temporal observations from distinct fields without a bar', () => {
    const days = ['2025-01-01', '2025-01-02', '2025-01-03', '2025-01-04'];
    const layout = compileChart(
      {
        encoding: { y },
        layer: [
          {
            ...line,
            data: days.map((day, i) => ({ day, v: i + 1 })),
            transform: [{ filter: { field: 'v', lt: 3 } }],
            encoding: { x: { field: 'day', type: 'temporal' } },
          },
          {
            ...point,
            data: [
              { date: days[1], v: 2 },
              { date: days[2], v: 3 },
            ],
            encoding: { x: { field: 'date', type: 'temporal' } },
          },
        ],
      },
      size,
    );
    const [trend, middle, last] = layout.marks;
    if (trend.type !== 'line' || middle.type !== 'point' || last.type !== 'point')
      throw new Error('Missing observations');
    expect([layout.xInvert?.topData, layout.xInvert?.bottomData]).toEqual([
      Date.parse(days[0]),
      Date.parse(days[2]),
    ]);
    expect([trend.points[1].x, last.cx]).toEqual([
      expect.closeTo(middle.cx, 6),
      expect.closeTo(layout.xInvert!.bottomPixel, 6),
    ]);
  });

  it('combines opposite endpoint controls from different authors with an active override', () => {
    const diagnostics: DesignDiagnostic[] = [];
    const input = {
      ...spec,
      layer: [
        { ...point, encoding: { y: { ...y, scale: { domainMin: -2 } } } },
        { ...point, overrides: { medium: { encoding: { y: { scale: { domainMax: 3 } } } } } },
      ],
    };
    const layout = compileChart(input, { ...size, onDiagnostic: (d) => diagnostics.push(d) });
    expect([layout.yInvert?.topData, layout.yInvert?.bottomData]).toEqual([-2, 3]);
    expect(layout.marks.map((m) => m.type === 'point' && m.cy)).toEqual(
      [...data, ...data].map(({ v }) =>
        expect.closeTo(layout.area.y + (layout.area.height * (3 - v)) / 5, 6),
      ),
    );
    expect(diagnostics.filter((d) => d.code === 'data.outside-domain').map((d) => d.path)).toEqual([
      '/layer/1/overrides/medium/encoding/y/scale',
    ]);
  });

  it('uses the prepared leaf fields and the same non-idempotent values on both axes', () => {
    const layout = compileChart(
      {
        ...spec,
        data: [...data, { k: 'E', v: 5 }],
        resolve: independent,
        transform: [{ calculate: { field: 'v', op: '*', value: 10 }, as: 'v' }],
        layer: [
          { ...point, transform: [{ filter: { field: 'v', lt: 40 } }] },
          {
            ...point,
            transform: [{ filter: { field: 'v', gt: 20 } }, { filter: { field: 'v', lt: 50 } }],
          },
        ],
      },
      size,
    );
    expect(layout.xInvert?.domain).toEqual(['A', 'B', 'C', 'D']);
    expect(layout.marks.map((m) => m.type === 'point' && [m.data.v, m.cx])).toEqual(
      [10, 20, 30, 30, 40].map((v) => [
        v,
        expect.closeTo(layout.xInvert!.positions![v / 10 - 1], 6),
      ]),
    );
  });
});

describe('layer resolution', () => {
  it.each([
    [{ scale: { x: 'independent', y: 'independent' } }, 'scale/x'],
    [{ scale: { color: 'independent' } }, 'scale/color'],
    [{ scale: { size: 'independent' } }, 'scale/size'],
    [{ legend: { color: 'independent' } }, 'legend/color'],
    [{ legend: { size: 'independent' } }, 'legend/size'],
    [{ axis: { x: 'independent' } }, 'axis/x'],
    [{ axis: { y: 'independent' } }, 'axis/y'],
    [{ scale: { y: 'independent' }, axis: { y: 'shared' } }, 'axis/y'],
  ] as const)('rejects unsupported resolution %j at its author', (resolve, path) => {
    expect(validateSpec({ ...spec, resolve }).errors).toEqual([
      expect.objectContaining({
        code: 'INVALID_VALUE',
        path: `/resolve/${path}`,
        suggestion: expect.stringMatching(/shared|independent/),
      }),
    ]);
  });

  it('rejects a single independent y leaf and nested independent policies at their declarations', () => {
    expect(
      validateSpec({ ...spec, resolve: independent, layer: [line] }).errors.map((e) => e.path),
    ).toEqual(['/resolve/scale/y']);
    expect(
      validateSpec({
        ...spec,
        layer: [line, { layer: [point], resolve: { scale: { y: 'independent' } } }],
      }).errors.map((e) => e.path),
    ).toEqual(['/layer/1/resolve/scale/y']);
  });

  it.each([
    [{ sort: 'ascending' }, { sort: 'descending' }, 'sort'],
    [{ scale: { domain: ['B', 'A'] } }, { scale: { domain: ['A', 'B'] } }, 'scale/domain'],
    [{ scale: { reverse: true } }, { scale: { reverse: false } }, 'scale/reverse'],
  ] as const)('identifies the nested conflicting %s setting', (first, second, path) => {
    const input = {
      ...spec,
      encoding: { x: { ...x, ...first }, y },
      layer: [line, { encoding: { x: { ...x, ...second } }, layer: [point] }],
    };
    expect(validateSpec(input).errors.map((e) => e.path)).toEqual([`/layer/1/encoding/x/${path}`]);
  });

  it('reports a transform conflict in the first leaf override even at other widths', () => {
    const input = {
      ...spec,
      layer: [
        { ...point, overrides: { compact: { encoding: { y: { scale: { type: 'log' } } } } } },
        point,
      ],
    };
    const path = '/layer/0/overrides/compact/encoding/y/scale/type';
    expect(validateSpec(input).errors.map((e) => e.path)).toEqual([path]);
    expect(() => compileChart(input, size)).toThrow(path);
  });
});

it('keeps a peer on the same shared axis as a normalized bar stack', () => {
  const layout = compileChart(
    {
      encoding,
      layer: [
        {
          mark: 'bar',
          data: [
            { k: 'A', v: 3, s: 'East' },
            { k: 'A', v: 7, s: 'West' },
          ],
          encoding: { y: { ...y, stack: 'normalize' }, color: { field: 's', type: 'nominal' } },
        },
        {
          ...point,
          data: [{ k: 'A', v: 1 }],
          encoding: { y: { ...y, scale: { domain: [0, 2] } } },
        },
      ],
    },
    size,
  );
  const [first, second, dot] = layout.marks;
  if (first.type !== 'rect' || second.type !== 'rect' || dot.type !== 'point')
    throw new Error('Missing stack');
  expect(layout.yInvert?.bottomData).toBe(2);
  expect(Math.min(first.y, second.y)).toBeCloseTo(dot.cy, 6);
});

it('rejects an override that changes one effective x type across a dual axis', () => {
  const layer = [
    { ...point, overrides: { medium: { encoding: { x: { field: 'v', type: 'quantitative' } } } } },
    point,
  ];
  const input = { ...spec, resolve: independent, layer };
  expect(validateSpec(input).errors.map((e) => e.path)).toEqual([
    '/layer/0/overrides/medium/encoding/x/type',
  ]);
});

it('checks simultaneous overrides across different fixed leaf widths', () => {
  const leaf = (width: number) => ({
    ...point,
    width,
    overrides: {
      compact: { encoding: { y: { scale: { domain: [0, 3] } } } },
      full: { encoding: { y: { scale: { domain: [0, 4] } } } },
    },
  });
  const input = { ...spec, layer: [leaf(330), leaf(820)] };
  expect(validateSpec(input).errors.map((e) => e.path)).toEqual([
    '/layer/1/overrides/full/encoding/y/scale/domain',
  ]);
});

it('identifies the changed child when it replaces a domain inherited by a later leaf', () => {
  const input = {
    ...spec,
    encoding: { x: { ...x, scale: { domain: ['A', 'B'] } }, y },
    layer: [{ ...line, encoding: { x: { ...x, scale: { domain: ['B', 'A'] } } } }, point],
  };
  expect(validateSpec(input).errors.map((e) => e.path)).toEqual([
    '/layer/0/encoding/x/scale/domain',
  ]);
});

it('applies a peer reversal to the axis, annotation and every observation', () => {
  const input = {
    ...spec,
    annotations: [{ type: 'refline', x: 'B' }],
    layer: [line, { ...point, encoding: { x: { ...x, scale: { reverse: true } } } }],
  };
  const layout = compileChart(input, size);
  const [trend, ...dots] = layout.marks;
  if (trend.type !== 'line') throw new Error('Missing line');
  expect(layout.xInvert!.topPixel).toBeGreaterThan(layout.xInvert!.bottomPixel);
  const anchors = trend.points.map((p) => expect.closeTo(p.x, 6));
  expect(layout.xInvert!.positions).toEqual(anchors);
  expect(dots.map((m) => m.type === 'point' && m.cx)).toEqual(anchors);
  expect(layout.annotations.map((a) => [a.line?.start.x, a.line?.end.x])).toEqual([
    [anchors[1], anchors[1]],
  ]);
});

it.each(
  [[], [1], ['bad', 'domain']].map((domain) => ({ domain })),
)('rejects an unusable continuous domain $domain', ({ domain }) => {
  const input = {
    ...spec,
    layer: [line, { ...point, encoding: { y: { ...y, scale: { domain } } } }],
  };
  expect(validateSpec(input).errors.map((e) => e.path)).toEqual([
    '/layer/1/encoding/y/scale/domain',
  ]);
});

it('locates crossing partial domains at the endpoint that closes the invalid pair', () => {
  const leaf = (scale: object) => ({ ...point, encoding: { y: { ...y, scale } } });
  const input = { ...spec, layer: [leaf({ domainMax: 3 }), leaf({ domainMin: 4 })] };
  expect(validateSpec(input).errors.map((e) => e.path)).toEqual([
    '/layer/1/encoding/y/scale/domainMin',
  ]);
});

it('rejects invalid date bounds on a shared temporal position', () => {
  const date = { field: 'k', type: 'temporal' };
  const input = {
    ...spec,
    data: [{ k: '2025-01-01', v: 1 }],
    encoding: { x: date, y },
    layer: [
      line,
      { ...point, encoding: { x: { ...date, scale: { domain: ['2025-01-01', 'invalid'] } } } },
    ],
  };
  expect(validateSpec(input).errors.map((e) => e.path)).toEqual([
    '/layer/1/encoding/x/scale/domain',
  ]);
});

describe('shared quantitative layer keys', () => {
  const magnitude = { field: 'v', type: 'quantitative' };
  const ramp = ['#000000', '#ffffff'];
  const small = {
    ...point,
    data: [
      { k: 'A', v: 10 },
      { k: 'B', v: 20 },
    ],
  };
  const large = {
    ...point,
    data: [
      { k: 'C', v: 1000 },
      { k: 'D', v: 2000 },
    ],
  };

  it.each(['shared', 'independent'])('keys visible prepared bubbles across %s y axes', (mode) => {
    const input = {
      encoding: { x, y, size: magnitude, color: { ...magnitude, scale: { range: ramp } } },
      resolve: { scale: { y: mode } },
      hiddenSeries: ['3000'],
      layer: [
        small,
        {
          ...point,
          data: [100, 200, 300, 400].map((v, i) => ({ k: String(i), v })),
          transform: [
            { calculate: { field: 'v', op: '*', value: 10 }, as: 'v' },
            { filter: { field: 'v', lt: 4000 } },
          ],
        },
      ],
    };
    const before = structuredClone(input);
    const layout = compileChart(input, size);
    const radius = (v: number) =>
      expect.closeTo(
        3 + (27 * (Math.sqrt(v) - Math.sqrt(10))) / (Math.sqrt(2000) - Math.sqrt(10)),
        6,
      );
    expect(layout.marks.map((m) => m.type === 'point' && [m.data.v, m.r, m.fill])).toEqual([
      [10, radius(10), 'rgb(0, 0, 0)'],
      [20, radius(20), 'rgb(1, 1, 1)'],
      [1000, radius(1000), 'rgb(127, 127, 127)'],
      [2000, radius(2000), 'rgb(255, 255, 255)'],
    ]);
    expect(layout.legends).toMatchObject([
      {
        type: 'continuous',
        ticks: [
          { value: 10, label: '10' },
          { value: 2000, label: '2k' },
        ],
      },
      { type: 'size', circles: [2000, 500, 10].map((value) => ({ value, radius: radius(value) })) },
    ]);
    expect(input).toEqual(before);
  });

  it.each(
    [[], [1], ['low', 'high']].map((domain) => ({ domain })),
  )('fits singleton fields together when a continuous domain is unusable ($domain)', ({
    domain,
  }) => {
    const other = { field: 'amount', type: 'quantitative' };
    const layout = compileChart(
      {
        theme: { colors: { sequential: { blue: ramp } } },
        encoding: { x, y },
        layer: [
          {
            ...point,
            data: [small.data[0]],
            encoding: {
              color: { ...magnitude, scale: { domain } },
              size: { ...magnitude, scale: { domain } },
            },
          },
          {
            ...point,
            theme: { colors: { sequential: { blue: ['#ff0000', '#00ff00'] } } },
            data: [{ k: 'B', v: 20, amount: 100 }],
            encoding: { color: other, size: other },
          },
        ],
      },
      size,
    );
    expect(layout.marks.map((m) => m.type === 'point' && [m.r, m.fill])).toEqual([
      [3, 'rgb(0, 0, 0)'],
      [30, 'rgb(255, 255, 255)'],
    ]);
    expect(layout.legends).toMatchObject([
      { type: 'continuous', ticks: [{ value: 10 }, { value: 100 }] },
      { type: 'size', circles: [{ value: 100 }, { value: 20 }, { value: 10 }] },
    ]);
  });

  it('uses explicit domains and ranges from a peer even when its keys are hidden', () => {
    const domain = [0, 4000];
    const layout = compileChart(
      {
        encoding: { x, y, color: magnitude, size: magnitude },
        layer: [
          small,
          {
            ...large,
            encoding: {
              color: { ...magnitude, scale: { domain, range: ramp }, legend: null },
              size: { ...magnitude, scale: { domain, range: [4, 24] }, legend: null },
            },
          },
        ],
      },
      size,
    );
    expect(layout.marks.map((m) => m.type === 'point' && [m.r, m.fill])).toEqual([
      [expect.closeTo(5, 6), 'rgb(1, 1, 1)'],
      [expect.closeTo(4 + Math.sqrt(2), 6), 'rgb(1, 1, 1)'],
      [expect.closeTo(14, 6), 'rgb(64, 64, 64)'],
      [expect.closeTo(4 + Math.sqrt(200), 6), 'rgb(128, 128, 128)'],
    ]);
    expect(layout.legends).toMatchObject([
      { type: 'continuous', ticks: [{ value: 0 }, { value: 4000 }] },
      {
        type: 'size',
        circles: [
          { value: 4000, radius: 24 },
          { value: 1000, radius: 14 },
        ],
      },
    ]);
  });

  it.each([
    ['quantile', 25],
    ['quantize', 1005],
  ])('shares %s swatches and breaks across unequal groups', (type, boundary) => {
    const layout = compileChart(
      {
        encoding: { x, y, color: { ...magnitude, scale: { type, range: ramp, nice: false } } },
        layer: [
          { ...point, data: [...small.data, { k: 'C', v: 30 }] },
          { ...point, data: [large.data[1]] },
        ],
      },
      size,
    );
    expect(layout.marks.map((m) => m.type === 'point' && m.fill)).toEqual([
      ramp[0],
      ramp[0],
      type === 'quantile' ? ramp[1] : ramp[0],
      ramp[1],
    ]);
    expect(layout.legends).toMatchObject([
      { type: 'continuous', bins: ramp.map((color) => ({ color })), ticks: [{ value: boundary }] },
    ]);
  });
});
