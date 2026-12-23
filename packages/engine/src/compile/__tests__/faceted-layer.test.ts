/** What each panel of a faceted layer draws, in which order, and what a reader can reach. */
import type { LayerSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import {
  at,
  centers,
  compile,
  lineAndPoints,
  lines,
  n,
  panel,
  panels,
  points,
  q,
  ROWS,
  rects,
  vertices,
} from './faceted-layer.test-support';

const pointKeys = (region: string) =>
  ['0', '10'].map((x) => `layer:1:point:facet:"${region}":key:${x}`);

describe('panels of a faceted layer', () => {
  it.each([
    'facet',
    'row',
    'column',
  ] as const)('draws a line through both points of every %s panel', (channel) => {
    const y = { ...q('v'), scale: { domain: [0, 50] } };
    const layout = compile(lineAndPoints({ encoding: { x: q('x'), y, [channel]: n('region') } }));
    expect(panels(layout).map(({ key }) => key)).toEqual(['North', 'South']);
    for (const { key, area, marks } of panels(layout)) {
      const expected = ROWS.filter(({ region }) => region === key).map(({ x, v }) =>
        at(area, [x, v], [0, 10], [0, 50]),
      );
      expect(vertices(marks)).toEqual(expected);
      expect(centers(marks)).toEqual(expected);
    }
  });

  it('uses the same marks, in panel order, for the figure list, tooltips and table', () => {
    const layout = compile(lineAndPoints());
    expect(layout.marks).toEqual(panels(layout).flatMap(({ marks }) => marks));
    expect(layout.marks.map(({ key }) => key)).toEqual([
      'layer:0:line:facet:"North":key:series',
      ...pointKeys('North'),
      'layer:0:line:facet:"South":key:series',
      ...pointKeys('South'),
    ]);
    const tooltips = [1, 2, 4, 5].map((index) => {
      const { title, fields } = layout.tooltipDescriptors.get(`point-${index}`)!;
      return [
        title,
        ...fields.map(({ label, value, source }) => [label, value, source!.layer, source!.panel]),
      ];
    });
    expect(tooltips).toEqual(
      ROWS.map(({ region, x, v }) => [
        region,
        ['v', String(v), 'layer:1', `facet:${region}`],
        ['x', String(x), 'layer:1', `facet:${region}`],
      ]),
    );
    expect(layout.a11y.dataTableFallback).toEqual([
      ['region', 'x', 'v'],
      ...ROWS.map(({ region, x, v }) => [region, x, v]),
    ]);
    expect(layout.a11y.altText).toContain('2 panels by region');
  });

  it('keeps marks in their panel when the layers are reordered or the rows are interleaved', () => {
    const forward = compile(lineAndPoints());
    const reversed = compile(
      lineAndPoints({
        data: [ROWS[3], ROWS[0], ROWS[2], ROWS[1]],
        layer: [{ mark: 'point' }, { mark: 'line' }],
      }),
    );
    for (const { key, marks } of panels(forward)) {
      const other = panel(reversed, key);
      expect(other.marks.map(({ type }) => type)).toEqual(['point', 'point', 'line']);
      const byX = points(other.marks).sort((a, b) => a.cx - b.cx);
      expect(vertices(other.marks)).toEqual(centers(byX));
      expect(byX.map(({ data }) => data)).toEqual(points(marks).map(({ data }) => data));
    }
  });

  it('paints each panel by zIndex while keys keep the authored layer number', () => {
    const layout = compile(
      lineAndPoints({
        layer: [
          { mark: 'line', zIndex: 2 },
          { mark: 'point', zIndex: 1 },
        ],
      }),
    );
    expect(panel(layout, 'South').marks.map(({ key }) => key)).toEqual([
      ...pointKeys('South'),
      'layer:0:line:facet:"South":key:series',
    ]);
    expect(layout.marks).toEqual(panels(layout).flatMap(({ marks }) => marks));
    expect(layout.tooltipDescriptors.get('point-0')?.title).toBe('North');
    expect(layout.tooltipDescriptors.get('point-3')?.title).toBe('South');
  });

  it('draws nothing for a layer whose rows skip a panel', () => {
    const layout = compile(
      lineAndPoints({
        layer: [
          { mark: 'line' },
          { mark: 'point', transform: [{ filter: { field: 'region', equal: 'South' } }] },
        ],
      }),
    );
    expect(panel(layout, 'North').marks.map(({ type }) => type)).toEqual(['line']);
    expect(centers(panel(layout, 'South').marks)).toEqual(vertices(panel(layout, 'South').marks));
  });

  const ownRows = [
    { region: 'West', x: 5, v: 30 },
    { region: 'South', x: 5, v: 25 },
  ];
  it.each([
    [undefined, ['North', 'South', 'West']],
    [null, ['South', 'North', 'West']],
  ])('gives a region found in one layer its own panel (sort %s)', (sort, order) => {
    const layout = compile(
      lineAndPoints({
        data: [...ROWS].reverse(),
        encoding: {
          x: q('x'),
          y: q('v'),
          facet: { ...n('region'), ...(sort === null && { sort }) },
        },
        layer: [{ mark: 'line' }, { mark: 'point', data: ownRows }],
      }),
    );
    expect(panels(layout).map(({ key }) => key)).toEqual(order);
    expect(panel(layout, 'North').marks.map(({ type }) => type)).toEqual(['line']);
    expect(panel(layout, 'West').marks.map(({ key }) => key)).toEqual([
      'layer:1:point:facet:"West":key:5',
    ]);
    expect(points(panel(layout, 'South').marks).map(({ data }) => data.v)).toEqual([25]);
    expect(layout.a11y.altText).toContain('3 panels by region');
  });

  it('renders every panel at a new size and with a breakpoint override', () => {
    const spec = lineAndPoints({
      layer: [
        { mark: 'line', overrides: { compact: { chrome: { title: 'Compact' } } } },
        { mark: 'point' },
      ],
    });
    for (const width of [330, 360, 680]) {
      const layout = compile(spec, { width });
      expect(layout.chrome.title?.text).toBe(width < 400 ? 'Compact' : undefined);
      for (const { area, marks } of panels(layout)) {
        expect(centers(marks)).toEqual(vertices(marks));
        expect(centers(marks)[0].x).toBeCloseTo(area.x, 4);
        expect(centers(marks)[1].x).toBeCloseTo(area.x + area.width, 4);
        expect(area.x + area.width).toBeLessThanOrEqual(width);
      }
    }
  });

  it('repeats a figure annotation once in every panel at its own value', () => {
    const layout = compile(
      lineAndPoints({ annotations: [{ type: 'refline', y: 30, label: 'Limit' }] }),
    );
    for (const { area, annotations } of panels(layout)) {
      expect(annotations).toHaveLength(1);
      const y = at(area, [0, 30], [0, 10], [2, 40]).y;
      expect(annotations![0].line).toMatchObject({
        start: { x: expect.closeTo(area.x, 4), y },
        end: { x: expect.closeTo(area.x + area.width, 4), y },
      });
    }
    expect(layout.annotations).toEqual([]);
  });
});

describe('mark mixes in faceted layers', () => {
  const data = ['North', 'South'].flatMap((region, panelIndex) =>
    ['2020', '2021', '2022'].map((year, index) => ({
      region,
      year,
      v: 10 + panelIndex * 30 + index * 5,
      goal: 12 + panelIndex * 30,
    })),
  );
  const mix = (layer: object[], type = 'nominal', channel = 'facet') =>
    compile({
      data,
      encoding: { x: { field: 'year', type }, y: q('v'), [channel]: n('region') },
      layer,
    } as unknown as LayerSpec);

  it.each(
    ['nominal', 'temporal'].flatMap((type) =>
      ['facet', 'row', 'column'].map((channel) => [type, channel]),
    ),
  )('centers points and labels on their bars (%s x, %s)', (type, channel) => {
    const layout = mix(
      [{ mark: 'bar' }, { mark: 'point' }, { mark: 'text', encoding: { text: q('v') } }],
      type,
      channel,
    );
    for (const { key, marks } of panels(layout)) {
      const bars = rects(marks);
      expect(bars.map((bar) => bar.data.v)).toEqual(
        data.filter(({ region }) => region === key).map(({ v }) => v),
      );
      const middles = bars.map((bar) => expect.closeTo(bar.x + bar.width / 2, 4));
      expect(points(marks).map(({ cx }) => cx)).toEqual(middles);
      expect(points(marks).map(({ cy }) => cy)).toEqual(bars.map((b) => expect.closeTo(b.y, 4)));
      const texts = marks.flatMap((mark) => (mark.type === 'textMark' ? [mark] : []));
      expect(texts.map(({ x }) => x)).toEqual(middles);
      expect(texts.map(({ text }) => text)).toEqual(bars.map((bar) => String(bar.data.v)));
    }
  });

  it('puts a rule at its own value in every panel of bars', () => {
    const layout = compile({
      data,
      encoding: { y: q('v'), facet: n('region') },
      layer: [
        { mark: 'bar', encoding: { x: n('year') } },
        { mark: 'rule', encoding: { y: q('goal') } },
      ],
    } as unknown as LayerSpec);
    for (const { key, area, marks } of panels(layout)) {
      const rules = marks.flatMap((mark) => (mark.type === 'rule' ? [mark] : []));
      const goal = key === 'North' ? 12 : 42;
      const [bar] = rects(marks);
      // Bars start at zero, so a bar's height gives the panel's pixels per unit.
      const perUnit = bar.height / (bar.data.v as number);
      const y = expect.closeTo(area.y + area.height - goal * perUnit, 3);
      expect(rules).toHaveLength(3);
      for (const rule of rules)
        expect(rule).toMatchObject({ x1: area.x, x2: area.x + area.width, y1: y, y2: y });
    }
  });

  it('puts a line on the top edge of the area it is layered over', () => {
    for (const { marks } of panels(mix([{ mark: 'area' }, { mark: 'line' }], 'temporal'))) {
      const tops = marks.flatMap((mark) => (mark.type === 'area' ? mark.topPoints : []));
      const own = marks.filter(({ key }) => key?.startsWith('layer:1:'));
      expect(vertices(own)).toHaveLength(3);
      expect(vertices(own)).toEqual(
        tops.map(({ x, y }) => ({ x: expect.closeTo(x, 4), y: expect.closeTo(y, 4) })),
      );
    }
  });

  it('centers labels on heatmap cells', () => {
    const cells = compile({
      data,
      encoding: { x: n('year'), y: n('goal'), facet: n('region') },
      layer: [
        { mark: 'rect', encoding: { color: q('v') } },
        { mark: 'text', encoding: { text: q('v') } },
      ],
    } as unknown as LayerSpec);
    for (const { marks } of panels(cells)) {
      const texts = marks.flatMap((mark) => (mark.type === 'textMark' ? [mark] : []));
      expect(texts.map(({ x, y, text }) => ({ x, y, text }))).toEqual(
        rects(marks).map((cell) => ({
          x: expect.closeTo(cell.x + cell.width / 2, 4),
          y: expect.closeTo(cell.y + cell.height / 2, 4),
          text: String(cell.data.v),
        })),
      );
      expect(texts).toHaveLength(3);
    }
  });

  it.each([
    'histogram',
    'density',
    'beeswarm',
  ])('keeps a %s and a rule on one x scale in every panel', (mark) => {
    const x = { ...q('v'), scale: { domain: [0, 60], nice: false } };
    const layout = compile({
      data,
      encoding: { facet: n('region') },
      layer: [
        { mark, encoding: { x } },
        { mark: 'rule', encoding: { x } },
      ],
    } as unknown as LayerSpec);
    for (const { key, area, marks } of panels(layout)) {
      const values = data.filter(({ region }) => region === key).map(({ v }) => v);
      const xs = values.map((v) => expect.closeTo(area.x + (v / 60) * area.width, 3));
      expect(marks.flatMap((m) => (m.type === 'rule' ? [m.x1] : []))).toEqual(xs);
      expect(marks.filter((m) => m.key?.startsWith('layer:0:')).length).toBeGreaterThan(0);
      if (mark === 'beeswarm') expect(points(marks).map(({ cx }) => cx)).toEqual(xs);
      if (mark === 'histogram') {
        const inBins = rects(marks).every((bar) => bar.x >= area.x - 0.01);
        expect(inBins).toBe(true);
      }
    }
  });
});

describe('series shared by faceted layers', () => {
  const data = ROWS.flatMap((row) => [
    { ...row, team: 'A' },
    { ...row, team: 'B', v: row.v + 5 },
  ]);
  const colored = (extra: object = {}) =>
    lineAndPoints({
      data,
      encoding: { x: q('x'), y: q('v'), color: n('team'), facet: n('region') },
      ...extra,
    });
  it('gives a series one color and one legend entry across layers and panels', () => {
    const layout = compile(colored());
    if (!('entries' in layout.legend)) throw new Error('expected a categorical legend');
    const colors = Object.fromEntries(
      layout.legend.entries.map(({ label, color }) => [label, color]),
    );
    expect(Object.keys(colors)).toEqual(['A', 'B']);
    expect(colors.A).not.toBe(colors.B);
    for (const { marks } of panels(layout)) {
      expect(lines(marks).map(({ stroke }) => stroke)).toEqual([colors.A, colors.B]);
      expect(
        points(marks).map(({ data: row, fill }) => fill === colors[row.team as string]),
      ).toEqual([true, true, true, true]);
    }
  });

  it('hides a series in every layer and panel and keeps its color and the panels', () => {
    const all = compile(colored());
    const hidden = compile(colored({ hiddenSeries: ['A'] }));
    expect(panels(hidden).map(({ key }) => key)).toEqual(['North', 'South']);
    expect(lines(hidden.marks).map(({ stroke }) => stroke)).toEqual(
      lines(all.marks)
        .filter(({ seriesKey }) => seriesKey === 'B')
        .map(({ stroke }) => stroke),
    );
    expect(points(hidden.marks).map(({ data: row }) => row.team)).toEqual(['B', 'B', 'B', 'B']);
    if (!('entries' in hidden.legend)) throw new Error('expected a categorical legend');
    expect(hidden.legend.entries.map(({ label }) => label)).toEqual(['A', 'B']);
  });
});
