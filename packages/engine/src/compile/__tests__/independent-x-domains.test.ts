/** How each layer's own rows, scale settings and breakpoint shape its x domain. */
import { describe, expect, it } from 'vitest';
import { compile, points, q, ROWS, twoMeasures } from './independent-x.test-support';

const two = (first: object, second: object, extra: object = {}) =>
  twoMeasures({
    layer: [
      { mark: 'point', encoding: { x: first } },
      { mark: 'point', encoding: { x: second } },
    ],
    ...extra,
  });
const domains = (spec: ReturnType<typeof twoMeasures>, options: object = {}) => {
  const { xInvert, x2Invert } = compile(spec, options);
  return [xInvert, x2Invert].map((scale) => scale?.domain ?? [scale?.topData, scale?.bottomData]);
};
const temporal = (extra: object = {}) => ({ field: 'day', type: 'temporal', ...extra });
const days = (year: number) => [
  { day: `${year}-01-01`, score: 1 },
  { day: `${year}-07-01`, score: 3 },
];

describe('independent x domains', () => {
  it('fits each unpinned measure to its own rows without reaching for zero', () => {
    const scale = { nice: false, zero: false };
    expect(domains(two(q('speed', { scale }), q('price', { scale })))).toEqual([
      [4, 7],
      [200, 400],
    ]);
  });

  it('lines up zero when both fitted domains contain it', () => {
    const data = [
      { speed: -5, price: 0, score: 1 },
      { speed: 10, price: 300, score: 2 },
    ];
    const layout = compile(two(q('speed'), q('price'), { data }));
    const zero = [layout.axes.x, layout.axes.x2].map(
      (axis) => axis?.ticks.find(({ value }) => value === 0)?.position,
    );
    expect(zero[0]).toBeGreaterThan(layout.area.x);
    expect(zero[1]).toBeCloseTo(zero[0]!, 6);
  });

  it('keeps bounds, reversal and transforms with the layer that wrote them', () => {
    const spec = twoMeasures({
      layer: [
        {
          mark: 'point',
          encoding: { x: q('speed', { scale: { domain: [4, 7], reverse: true } }) },
        },
        {
          mark: 'point',
          transform: [{ calculate: { field: 'price', op: '/', value: 100 }, as: 'price' }],
          encoding: { x: q('price', { scale: { domainMin: 1, domainMax: 5, nice: false } }) },
        },
      ],
    });
    const layout = compile(spec);
    expect(layout.x2Invert).toMatchObject({ topData: 1, bottomData: 5 });
    const [fast, slow] = [2, 0].map((row) => points(layout, 0)[row].cx);
    expect([fast, slow]).toEqual([
      expect.closeTo(layout.area.x, 6),
      expect.closeTo(layout.area.x + layout.area.width, 6),
    ]);
  });

  it('sorts and names categories per layer', () => {
    const data = [
      { a: 'x', b: 'q', score: 1 },
      { a: 'y', b: 'p', score: 2 },
    ];
    const nominal = (field: string, extra: object = {}) => ({ field, type: 'nominal', ...extra });
    expect(
      domains(
        two(nominal('a', { sort: 'descending' }), nominal('b', { sort: 'ascending' }), { data }),
      ),
    ).toEqual([
      ['y', 'x'],
      ['p', 'q'],
    ]);
  });

  it('gives two periods the same width, one per axis', () => {
    const spec = twoMeasures({
      layer: [
        { mark: 'line', data: days(2007), encoding: { x: temporal() } },
        { mark: 'line', data: days(2020), encoding: { x: temporal() } },
      ],
    });
    const layout = compile(spec);
    const lines = layout.marks.flatMap((mark) => (mark.type === 'line' ? [mark] : []));
    expect(lines.map(({ points }) => points.map(({ x }) => x))).toEqual(
      [0, 1].map(() => [
        expect.closeTo(layout.area.x, 6),
        expect.closeTo(layout.area.x + layout.area.width, 6),
      ]),
    );
    expect([layout.axes.x, layout.axes.x2].map((axis) => axis?.ticks[0].label)).toEqual([
      '2007',
      '2020',
    ]);
  });

  it('mixes a time axis with a number axis', () => {
    const spec = two(temporal(), q('price', { scale: { domain: [200, 400] } }), {
      data: days(2020).map((row, i) => ({ ...row, price: 200 + i * 200 })),
    });
    const { xInvert, x2Invert } = compile(spec);
    expect([xInvert?.scaleType, x2Invert?.scaleType]).toEqual(['utc', 'linear']);
  });

  it('takes each domain from the active breakpoint', () => {
    const layer = [
      { mark: 'point', encoding: { x: q('speed', { scale: { domain: [4, 7] } }) } },
      {
        mark: 'point',
        encoding: { x: q('price', { scale: { domain: [200, 400] } }) },
        overrides: { compact: { encoding: { x: { scale: { domain: [0, 500] } } } } },
      },
    ];
    expect(domains(twoMeasures({ layer }))).toEqual([
      [4, 7],
      [200, 400],
    ]);
    expect(domains(twoMeasures({ layer }), { width: 360 })).toEqual([
      [4, 7],
      [0, 500],
    ]);
  });

  it('refits only the layer that loses a hidden series', () => {
    const scale = { nice: false, zero: false };
    const color = { field: 'kind', type: 'nominal' };
    const spec = twoMeasures({
      hiddenSeries: ['b'],
      layer: [
        { mark: 'point', encoding: { x: q('speed', { scale }) } },
        {
          mark: 'point',
          data: ROWS.map((row, i) => ({ ...row, kind: i === 1 ? 'b' : 'a' })),
          encoding: { x: q('price', { scale }), color },
        },
      ],
    });
    expect(domains(spec)).toEqual([
      [4, 7],
      [200, 300],
    ]);
  });

  it('reports rows outside a pinned domain once, at the layer that pinned it', () => {
    const paths: string[] = [];
    const spec = two(q('speed'), q('price', { scale: { domain: [250, 400] } }));
    compile(spec, {
      onDiagnostic: ({ code, path }: { code: string; path: string }) => {
        if (code === 'data.outside-domain') paths.push(path);
      },
    });
    expect(paths).toEqual(['/layer/1/encoding/x/scale']);
  });
});
