/** `stack` on bars, compiled: grouped slots, overlaid bands and stacks in both orientations. */

import type { ChartSpec, LayerSpec, Mark, RectMark } from '@opendata-ai/openchart-core';
import { contrastRatio } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { compileChart, compileLayer } from '../../../compile';

type Row = Record<string, unknown>;
type Stack = 'zero' | 'group' | 'overlay' | null | false | undefined;

const size = { width: 680, height: 420 };
const POINT: Row[] = [
  { month: 'May', series: 'A', value: 4 },
  { month: 'May', series: 'B', value: 7 },
];
const SIGNED: Row[] = [
  { month: 'May', series: 'A', value: -4 },
  { month: 'May', series: 'B', value: 7 },
  { month: 'Jun', series: 'A', value: -3 },
  { month: 'Jun', series: 'B', value: -6 },
];

function bars(
  stack: Stack,
  data: Row[] = POINT,
  horizontal = false,
  extra: Record<string, unknown> = {},
): ChartSpec {
  const value = { field: 'value', type: 'quantitative', ...(stack === undefined ? {} : { stack }) };
  const category = { field: 'month', type: 'nominal' };
  const { encoding, ...rest } = extra;
  return {
    mark: 'bar',
    data,
    encoding: {
      x: horizontal ? value : category,
      y: horizontal ? category : value,
      color: { field: 'series', type: 'nominal' },
      ...(encoding as object),
    },
    ...rest,
  } as ChartSpec;
}

const rects = (marks: readonly Mark[]) => marks.filter((m): m is RectMark => m.type === 'rect');
const near = (value: number) => expect.closeTo(value, 4);

/** Every bar in paint order, as its band position and signed extent from the baseline. */
function geometry(spec: ChartSpec, options: Record<string, unknown> = size) {
  return rects(compileChart(spec, options as typeof size).marks).map((mark) => {
    const across = mark.orient === 'horizontal';
    const start = across ? mark.x : mark.y + mark.height;
    const end = across ? mark.x + mark.width : mark.y;
    const baseline = mark.baseline ?? Number.NaN;
    return {
      key: mark.key,
      band: across ? mark.y : mark.x,
      thickness: across ? mark.height : mark.width,
      baseline,
      // Pixels toward positive values on either axis.
      from: across ? start - baseline : baseline - start,
      to: across ? end - baseline : baseline - end,
    };
  });
}

describe.each([
  ['vertical', false],
  ['horizontal', true],
])('%s bars sharing a category', (_, horizontal) => {
  it('stacks one category to 11 from the baseline', () => {
    const [a, b] = geometry(bars('zero', POINT, horizontal));
    const unit = a.to / 4;
    expect([a, b]).toEqual([
      { ...a, key: 'A|May', from: near(0), to: near(4 * unit) },
      { ...a, key: 'B|May', from: near(4 * unit), to: near(11 * unit) },
    ]);
  });

  it('ends the value axis at the longest bar unless the bars stack', () => {
    const top = (stack: Stack) => {
      const scale = compileChart(bars(stack, POINT, horizontal), size);
      const { x, y, width, height } = scale.area;
      const longest = Math.max(
        ...rects(scale.marks).map((m) => (horizontal ? m.x + m.width - x : y + height - m.y)),
      );
      return longest / (horizontal ? width : height);
    };
    for (const stack of ['group', 'overlay'] as const) expect(top(stack)).toBeGreaterThan(0.8);
    expect(top('overlay')).toBeCloseTo(top('group'), 4);
  });

  it('places grouped bars in distinct slots', () => {
    const [a, b] = geometry(bars('group', POINT, horizontal));
    expect([a.key, b.key]).toEqual(['A|May', 'B|May']);
    expect(b.band).toBeCloseTo(a.band + a.thickness + 1, 4);
    expect(b.thickness).toBeCloseTo(a.thickness, 4);
    expect(b.to / a.to).toBeCloseTo(7 / 4, 4);
  });

  it('gives overlaid bars one baseline and band, painting the longer first', () => {
    const [first, second] = geometry(bars('overlay', POINT, horizontal));
    const grouped = geometry(bars('group', POINT, horizontal));
    expect([first.key, second.key]).toEqual(['B|May', 'A|May']);
    expect(second).toEqual({
      key: 'A|May',
      band: near(first.band),
      thickness: near(first.thickness),
      baseline: near(first.baseline),
      from: near(0),
      to: near((first.to * 4) / 7),
    });
    // The whole band, which two slots and a 1px gap fill between them.
    expect(first.thickness).toBeCloseTo(2 * grouped[0].thickness + 1, 4);
  });

  it('draws opposite signs away from the baseline and orders equal signs by magnitude', () => {
    const marks = geometry(bars('overlay', SIGNED, horizontal));
    expect(marks.map(({ key }) => key)).toEqual(['B|May', 'A|May', 'B|Jun', 'A|Jun']);
    const unit = marks[0].to / 7;
    expect(marks.map(({ from, to }) => [from, to])).toEqual([
      [near(0), near(7 * unit)],
      [near(-4 * unit), near(0)],
      [near(-6 * unit), near(0)],
      [near(-3 * unit), near(0)],
    ]);
  });

  it('matches the null form with stack: "group", mixed signs and sparse categories included', () => {
    const sparse = [...SIGNED, { month: 'Jul', series: 'B', value: 2 }];
    const labels = { density: 'all' };
    const layout = (stack: Stack) =>
      rects(compileChart(bars(stack, sparse, horizontal, { labels }), size).marks);
    expect(layout('group')).toHaveLength(5);
    expect(layout('group')).toEqual(layout(null));
    expect(layout('group')).toEqual(layout(false));
  });
});

describe('overlaid bar order and paint', () => {
  const equal: Row[] = [
    { month: 'May', series: 'B', value: 5 },
    { month: 'May', series: 'A', value: 5 },
  ];
  const keys = (spec: ChartSpec) => geometry(spec).map(({ key }) => key);

  it('paints equal bars in the order of the color domain', () => {
    expect(keys(bars('overlay', equal))).toEqual(['B|May', 'A|May']);
    const color = { field: 'series', type: 'nominal', scale: { domain: ['A', 'B'] } };
    expect(keys(bars('overlay', equal, false, { encoding: { color } }))).toEqual([
      'A|May',
      'B|May',
    ]);
  });

  it('draws translucent fills that authored opacity replaces', () => {
    const opacity = (mark: unknown) =>
      rects(compileChart({ ...bars('overlay'), mark } as ChartSpec, size).marks).map(
        (bar) => bar.fillOpacity,
      );
    expect(opacity('bar')).toEqual([0.75, 0.75]);
    expect(opacity({ type: 'bar', fillOpacity: 1 })).toEqual([1, 1]);
    expect(opacity({ type: 'bar', opacity: 0.5 })).toEqual([0.375, 0.375]);
  });

  it('draws a lone series as solid as an ordinary bar', () => {
    const [bar] = rects(compileChart(bars('overlay', POINT.slice(0, 1)), size).marks);
    const [plain] = rects(compileChart(bars('zero', POINT.slice(0, 1)), size).marks);
    expect([bar.fillOpacity, bar.fill]).toEqual([plain.fillOpacity, plain.fill]);
  });

  it('keeps the band, colors and opacity when the legend hides a series', () => {
    const y = { field: 'value', type: 'quantitative', stack: 'overlay', scale: { domain: [0, 8] } };
    const all = rects(compileChart(bars('overlay', POINT, false, { encoding: { y } }), size).marks);
    const some = rects(
      compileChart(bars('overlay', POINT, false, { encoding: { y }, hiddenSeries: ['B'] }), size)
        .marks,
    );
    expect(some.map((m) => [m.key, m.x, m.width, m.fill, m.fillOpacity])).toEqual([
      ['A|May', near(all[1].x), near(all[1].width), all[1].fill, 0.75],
    ]);
  });

  it('gives every bar of a band one entrance index, however the marks are staggered', () => {
    const data = [
      { month: 'May', series: 'A', value: 9 },
      { month: 'May', series: 'B', value: 6 },
      { month: 'Jun', series: 'A', value: 1 },
      { month: 'Jun', series: 'B', value: 2 },
    ];
    const indexes = (order: 'index' | 'value') =>
      rects(
        compileChart(
          bars('overlay', data, false, {
            animation: { enter: { stagger: { delay: 40, order } } },
          }),
          size,
        ).marks,
      ).map((mark) => [mark.key, mark.animationIndex]);
    expect(indexes('index')).toEqual([
      ['A|May', 0],
      ['B|May', 0],
      ['B|Jun', 1],
      ['A|Jun', 1],
    ]);
    expect(indexes('value')).toEqual([
      ['A|May', 1],
      ['B|May', 1],
      ['B|Jun', 0],
      ['A|Jun', 0],
    ]);
  });
});

describe('overlaid bar value labels', () => {
  /** Each label as [text, visible, distance from the bar's own end, positive when outside]. */
  function labels(horizontal: boolean, data: Row[], options: Record<string, unknown> = {}) {
    const spec = bars('overlay', data, horizontal, { labels: { density: 'all', ...options } });
    return rects(compileChart(spec, size).marks).map((mark) => {
      const { label } = mark;
      if (!label) return [];
      const outside = horizontal ? label.x > mark.x + mark.width : label.y < mark.y;
      return [label.text, label.visible, outside ? 'outside' : 'inside'];
    });
  }

  it.each([
    ['column', false],
    ['row', true],
  ])('picks ink that reads on a %s painted over the longer one', (_, horizontal) => {
    const scale = { domain: ['A', 'B'], range: ['#808080', '#000000'] };
    const color = { field: 'series', type: 'nominal', scale };
    const spec = bars('overlay', POINT, horizontal, {
      labels: { density: 'all' },
      encoding: { color },
    });
    const label = rects(compileChart(spec, size).marks)[1].label!;
    expect([label.text, label.visible]).toEqual(['4', true]);
    // Three quarters of #808080 over the 75% black bar on white, which is #404040.
    expect(contrastRatio(label.style.fill, '#707070')).toBeGreaterThan(4.5);
  });

  it('puts the longest value past its column and shorter ones on their own visible end', () => {
    expect(labels(false, POINT)).toEqual([
      ['7', true, 'outside'],
      ['4', true, 'inside'],
    ]);
  });

  it('labels opposite signs independently, each past its own end', () => {
    const spec = bars('overlay', SIGNED.slice(0, 2), false, { labels: { density: 'all' } });
    const [up, down] = rects(compileChart(spec, size).marks);
    expect([up.label?.text, up.label?.visible, down.label?.text, down.label?.visible]).toEqual([
      '7',
      true,
      '−4',
      true,
    ]);
    expect(up.label?.y).toBeLessThan(up.y);
    expect(down.label?.y).toBeGreaterThan(down.y + down.height);
  });

  it('hides a value when the bar in front leaves too little of its own bar', () => {
    const close = [
      { month: 'May', series: 'A', value: 100 },
      { month: 'May', series: 'B', value: 99 },
      { month: 'May', series: 'C', value: 98 },
    ];
    expect(labels(false, close)).toEqual([
      ['100', true, 'outside'],
      ['99', false, 'inside'],
      ['98', true, 'inside'],
    ]);
    // The longest row reaches the plot edge, so its value has no room either.
    expect(labels(true, close)).toEqual([
      ['100', false, 'outside'],
      ['99', false, 'outside'],
      ['98', true, 'inside'],
    ]);
  });

  it('keeps authored outside values only where the next longer bar leaves room', () => {
    const outside = { placement: 'outside' };
    const data = (value: number) => [POINT[1], { month: 'May', series: 'A', value }];
    expect(labels(true, data(2), outside)).toEqual([
      ['7', true, 'outside'],
      ['2', true, 'outside'],
    ]);
    expect(labels(true, data(6.9), outside)).toEqual([
      ['7', true, 'outside'],
      ['6.90', false, 'outside'],
    ]);
    expect(labels(false, data(6.9), outside)[1]).toEqual(['6.90', false, 'outside']);
  });
});

describe('arrangement-dependent layout', () => {
  it.each([
    ['zero', true],
    ['group', false],
    ['overlay', false],
  ] as const)('labels the ends of %s columns only when they stack', (stack, labeled) => {
    const layout = compileChart(bars(stack, POINT, false, { endpointLabels: true }), size);
    expect(layout.endpointLabels?.entries.map(({ seriesKey }) => seriesKey) ?? []).toEqual(
      labeled ? ['A', 'B'] : [],
    );
  });

  it.each([
    ['column', false, 13, 10],
    ['row', true, 14, 11],
  ])('gives a plain %s larger values unless a stack is authored', (_, horizontal, large, small) => {
    const data = [
      { month: 'May', value: 4 },
      { month: 'Jun', value: 7 },
    ];
    const sizes = [undefined, null, 'zero'] as const;
    const drawn = sizes.map((stack) => {
      const spec = bars(stack, data, horizontal, { labels: { density: 'all' } });
      const { color: _color, ...encoding } = spec.encoding;
      // Room past the longest bar, which the larger size needs.
      const value = horizontal ? encoding.x : encoding.y;
      Object.assign(value as object, { scale: { domain: [0, 12] } });
      const { marks } = compileChart({ ...spec, encoding } as ChartSpec, size);
      return rects(marks).map((mark) => mark.label?.style.fontSize);
    });
    expect(drawn).toEqual([
      [large, large],
      [large, large],
      [small, small],
    ]);
  });

  it('totals bars whose category channel says normalize, because they stack from zero', () => {
    const x = { field: 'month', type: 'nominal', stack: 'normalize' };
    const layout = compileChart(bars(undefined, POINT, false, { encoding: { x } }), size);
    expect(geometry(bars(undefined, POINT, false, { encoding: { x } }))).toEqual(
      geometry(bars('zero')),
    );
    expect(
      [...layout.tooltipDescriptors.values()].map(({ fields }) => fields.map((f) => f.value)),
    ).toEqual([
      ['A', '4', '11'],
      ['B', '7', '11'],
    ]);
  });
});

describe('overlaid bar tooltips', () => {
  const rows = (spec: ChartSpec) =>
    [...compileChart(spec, size).tooltipDescriptors].map(([id, { title, fields }]) => [
      id,
      title,
      fields.map((field) => [field.label, field.value, field.emphasis ?? false]),
    ]);

  it('lists every series in legend order and emphasizes the hovered bar', () => {
    expect(rows(bars('overlay'))).toEqual([
      [
        'rect-0',
        'May',
        [
          ['A', '4', false],
          ['B', '7', true],
        ],
      ],
      [
        'rect-1',
        'May',
        [
          ['A', '4', true],
          ['B', '7', false],
        ],
      ],
    ]);
  });

  it('repeats authored tooltip fields for each series', () => {
    const data = POINT.map((row, index) => ({ ...row, share: index + 1 }));
    const tooltip = [
      { field: 'month', type: 'nominal' },
      { field: 'value', type: 'quantitative', title: 'Total' },
      { field: 'share', type: 'quantitative' },
    ];
    expect(rows(bars('overlay', data, true, { encoding: { tooltip } }))[0]).toEqual([
      'rect-0',
      'May',
      [
        ['A · Total', '4', false],
        ['A · share', '1', false],
        ['B · Total', '7', true],
        ['B · share', '2', true],
      ],
    ]);
  });

  it('lists only the series a sparse category has', () => {
    const data = [...POINT, { month: 'Jun', series: 'B', value: 3 }];
    expect(rows(bars('overlay', data))[2]).toEqual(['rect-2', 'Jun', [['B', '3', false]]]);
  });
});

describe('overlays through other chart forms', () => {
  it('orders and describes each facet panel on its own', () => {
    const data = [
      ...POINT.map((row) => ({ ...row, city: 'Oslo' })),
      { month: 'May', series: 'A', value: 6, city: 'Rome' },
      { month: 'May', series: 'B', value: 2, city: 'Rome' },
    ];
    const encoding = { facet: { field: 'city', type: 'nominal' } };
    const layout = compileChart(bars('overlay', data, false, { encoding }), size);
    expect(layout.facet?.panels.map((panel) => rects(panel.marks).map((m) => m.key))).toEqual([
      ['B|May', 'A|May'],
      ['A|May', 'B|May'],
    ]);
    expect(
      [...layout.tooltipDescriptors.values()].map(({ fields }) => fields.map((f) => f.value)),
    ).toEqual([
      ['4', '7'],
      ['4', '7'],
      ['6', '2'],
      ['6', '2'],
    ]);
  });

  it('keeps the overlay domain and bands beside another layer', () => {
    const { mark, data, encoding } = bars('overlay');
    const spec = {
      data,
      layer: [
        { mark, encoding },
        {
          mark: 'text',
          encoding: {
            x: { field: 'month', type: 'nominal' },
            y: { field: 'value', type: 'quantitative' },
            text: { field: 'series' },
          },
        },
      ],
    } as unknown as LayerSpec;
    const layout = compileLayer(spec, size);
    const [first, second] = rects(layout.marks);
    expect([first.seriesKey, second.seriesKey]).toEqual(['B', 'A']);
    expect(second.x).toBeCloseTo(first.x, 4);
    expect(second.height / first.height).toBeCloseTo(4 / 7, 4);
    expect(Math.max(...(layout.axes.y?.ticks ?? []).map((t) => Number(t.value)))).toBeLessThan(11);
  });

  it('switches from groups to an overlay at a breakpoint', () => {
    const spec = bars('group', POINT, false, {
      overrides: { compact: { encoding: { y: { stack: 'overlay' } } } },
    });
    const bands = (width: number) =>
      new Set(geometry(spec, { width, height: 420 }).map((mark) => mark.band.toFixed(3))).size;
    expect([bands(680), bands(360)]).toEqual([2, 1]);
  });

  it('shares each temporal slot, sized by an authored interval', () => {
    const data = ['2024-01-01', '2024-02-01'].flatMap((date) => [
      { month: date, series: 'A', value: 4 },
      { month: date, series: 'B', value: 7 },
    ]);
    const x = { field: 'month', type: 'temporal', interval: 'month' };
    const marks = geometry(bars('overlay', data, false, { encoding: { x } }));
    expect(marks.map((mark) => mark.key?.split('|')[0])).toEqual(['B', 'A', 'B', 'A']);
    expect(marks[1].band).toBeCloseTo(marks[0].band, 4);
    expect(marks[2].band).toBeGreaterThan(marks[0].band + marks[0].thickness);
    expect(marks[0].thickness).toBeCloseTo(marks[1].thickness, 4);
  });

  it('draws binned bars with stack: "overlay" as their default', () => {
    const data = [1, 2, 2, 3, 7, 8].map((value, i) => ({ value, series: i % 2 ? 'A' : 'B' }));
    const histogram = (stack?: 'overlay') =>
      compileChart(
        {
          mark: 'bar',
          data,
          encoding: {
            x: { field: 'value', type: 'quantitative', bin: true },
            y: { aggregate: 'count', type: 'quantitative', ...(stack ? { stack } : {}) },
            color: { field: 'series', type: 'nominal' },
          },
        } as unknown as ChartSpec,
        size,
      ).marks;
    expect(histogram('overlay').length).toBeGreaterThan(2);
    expect(histogram('overlay')).toEqual(histogram());
  });

  it('keeps every observation in the data table', () => {
    const table = compileChart(bars('overlay', SIGNED), size).a11y.dataTableFallback;
    expect(table).toEqual(compileChart(bars('group', SIGNED), size).a11y.dataTableFallback);
    expect(table).toHaveLength(SIGNED.length + 1);
  });
});
