/** The room a top x axis takes from the plot, and what it must stay clear of. */
import {
  type AxisLayout,
  type ChartLayout,
  computeLabelBounds,
  estimateTextWidth,
} from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { compile, PRICE, points, q, SPEED, twoMeasures } from './independent-x.test-support';

const CITIES = ['Amsterdam', 'Copenhagen', 'San Francisco', 'Johannesburg', 'Kuala Lumpur', 'Rio'];
const bars = (suffix: string, axis: object = {}) => ({
  mark: 'bar',
  data: CITIES.map((city, i) => ({ city: city + suffix, score: 10 + i })),
  encoding: { x: { field: 'city', type: 'nominal', axis } },
});
const sweep = [12, 14].flatMap((axisTick) =>
  [330, 360, 680].map((width) => [axisTick, width] as const),
);
const themed = (axisTick: number) => ({ fonts: { sizes: { axisTick } } });
const chromeBottom = ({ chrome }: ChartLayout) =>
  Math.max(
    ...[chrome.title, chrome.subtitle].map((text) =>
      text ? text.y + text.style.fontSize * (text.style.lineHeight ?? 1.3) : 0,
    ),
  );
/** Top edge of the band a top axis draws in, title included. */
const bandTop = (axis?: AxisLayout) =>
  axis!.titlePosition ? axis!.titlePosition.y - axis!.labelStyle!.fontSize : axis!.start.y;

describe('the top x axis band', () => {
  it.each(sweep)('fits between the chrome and the plot at axisTick %i, %i px', (size, width) => {
    const layout = compile(
      twoMeasures({
        theme: themed(size),
        chrome: { title: 'Faster cars cost more', subtitle: 'Two measures per model' },
      }),
      { width },
    );
    const { x, x2 } = layout.axes;
    expect(bandTop(x2)).toBeGreaterThanOrEqual(chromeBottom(layout));
    expect(x2!.titlePosition!.y).toBeLessThan(x2!.start.y - size);
    expect(x2!.start.y).toBe(layout.area.y);
    for (const { ticks, tickLabelStyle } of [x!, x2!]) {
      const edges = ticks.map(({ label, position, labelPosition = position }) => {
        const half = estimateTextWidth(label, tickLabelStyle.fontSize) / 2;
        return [labelPosition - half, labelPosition + half];
      });
      expect(ticks.length).toBeGreaterThanOrEqual(2);
      for (const [i, [left, right]] of edges.entries()) {
        expect(left).toBeGreaterThan(i ? edges[i - 1][1] : 0);
        expect(right).toBeLessThan(width);
      }
    }
  });

  it.each(
    sweep,
  )('keeps rotated names apart and inside the figure at axisTick %i, %i px', (size, width) => {
    const layout = compile(
      twoMeasures({
        theme: themed(size),
        chrome: { title: 'Cities' },
        layer: [bars(''), bars(' metro area', { title: 'Metro' })],
      }),
      { width },
    );
    const { x, x2 } = layout.axes;
    expect(x?.orient).toBeUndefined();
    expect(x2?.tickAngle).toBe(45);
    const pivots = x2!.ticks.map(({ position, labelPosition = position }) => labelPosition);
    const reach = x2!.ticks.map(({ label }) => estimateTextWidth(label, size) * Math.SQRT1_2);
    const row = size * 1.2 * Math.SQRT2;
    for (const [i, pivot] of pivots.entries()) {
      expect(pivot - reach[i]).toBeGreaterThan(0);
      if (i) expect(pivot - pivots[i - 1]).toBeGreaterThanOrEqual(row - 1);
    }
    expect(bandTop(x2)).toBeGreaterThanOrEqual(chromeBottom(layout));
  });

  it('honors an authored label angle', () => {
    const layout = compile(twoMeasures({ layer: [bars(''), bars(' metro', { labelAngle: -90 })] }));
    expect(layout.axes.x2?.tickAngle).toBe(-90);
  });

  it('sits below a top legend and the metric bar', () => {
    const metrics = [{ label: 'Models', value: '3' }];
    const color = { field: 'speed', type: 'nominal' };
    const plain = compile(twoMeasures(), { height: 560 });
    const layout = compile(
      twoMeasures({
        encoding: { y: q('score'), color },
        legend: { position: 'top' },
        layer: [
          { mark: 'point', metrics, encoding: { x: SPEED } },
          { mark: 'point', encoding: { x: PRICE } },
        ],
      }),
      { height: 560 },
    );
    const { y, height } = layout.metrics!;
    expect(layout.legend.bounds.y).toBeGreaterThanOrEqual(y + height);
    expect(bandTop(layout.axes.x2)).toBeGreaterThanOrEqual(
      layout.legend.bounds.y + layout.legend.bounds.height,
    );
    expect(layout.area.y).toBeGreaterThan(plain.area.y);
  });

  it('goes under a y title set as a header', () => {
    const y = q('score', { axis: { title: 'Score', titleAngle: 0, titleAnchor: 'end' } });
    const { axes } = compile(twoMeasures({ encoding: { y } }));
    expect(axes.y!.titlePosition!.y).toBeLessThan(bandTop(axes.x2));
  });

  it('moves up for value labels and y labels drawn over the plot', () => {
    const labelled = compile(
      twoMeasures({
        labels: { density: 'all' },
        layer: [
          { mark: 'bar', encoding: { x: { field: 'speed', type: 'ordinal' } } },
          { mark: 'point', encoding: { x: PRICE } },
        ],
      }),
    );
    const tops = labelled.marks.flatMap((mark) =>
      mark.type === 'rect' && mark.label?.visible ? [computeLabelBounds(mark.label).y] : [],
    );
    expect(tops.length).toBeGreaterThan(0);
    // Tick labels stand 6 px off their axis.
    expect(labelled.axes.x2!.start.y - 6).toBeLessThanOrEqual(Math.min(...tops));

    const y = (tickPosition?: string) => q('score', { axis: { tickPosition } });
    const line = (tickPosition?: string) =>
      compile(
        twoMeasures({
          encoding: { y: y(tickPosition) },
          layer: [
            { mark: 'line', encoding: { x: SPEED } },
            { mark: 'line', encoding: { x: PRICE } },
          ],
        }),
      );
    const [gutter, inline] = [line(), line('inline')];
    expect([gutter, inline].map(({ axes }) => axes.y?.tickPosition)).toEqual(['gutter', 'inline']);
    expect(gutter.axes.x2!.start.y).toBe(gutter.area.y);
    const { fontSize } = inline.axes.y!.tickLabelStyle;
    expect(inline.axes.x2!.start.y).toBeLessThanOrEqual(inline.area.y - fontSize);
  });

  it('takes its color from its own layer', () => {
    const color = (labelColor: string) => ({ title: labelColor, labelColor });
    const { axes } = compile(
      twoMeasures({
        layer: [
          { mark: 'point', encoding: { x: q('speed', { axis: color('#c2410c') }) } },
          { mark: 'point', encoding: { x: q('price', { axis: color('#1d4ed8') }) } },
        ],
      }),
    );
    expect(
      [axes.x, axes.x2].map((axis) => [axis?.labelStyle?.fill, axis?.tickLabelStyle.fill]),
    ).toEqual([
      ['#c2410c', '#c2410c'],
      ['#1d4ed8', '#1d4ed8'],
    ]);
  });

  it('leaves no band when the second layer hides its axis', () => {
    const layer = [
      { mark: 'point', encoding: { x: SPEED } },
      { mark: 'point', encoding: { x: { ...PRICE, axis: false } } },
    ];
    const hidden = compile(twoMeasures({ layer }));
    expect(hidden.axes.x2).toBeUndefined();
    expect(hidden.area.y).toBeLessThan(compile(twoMeasures()).area.y);
    expect(hidden.x2Invert).toMatchObject({ topData: 200, bottomData: 400 });
  });
});

describe('the top x axis band under custom styles', () => {
  const chrome = { title: 'Cities' };
  const drawn = (extra: object, size = { width: 680, height: 420 }) =>
    compile(twoMeasures({ chrome, ...extra }), size);
  /** Baseline-to-axis distance the renderer uses, plus the letters above it. */
  const labelTop = ({ axes: { x2 }, theme }: ChartLayout) =>
    x2!.start.y -
    (x2!.labelPadding ?? theme.spacing.xAxisLabelPadding) -
    x2!.tickLabelStyle.fontSize;
  const padded = (labelPadding: number) => ({
    layer: [
      { mark: 'point', encoding: { x: SPEED } },
      { mark: 'point', encoding: { x: { ...PRICE, axis: { title: 'Price ($)', labelPadding } } } },
    ],
  });

  it.each([
    ['the axis', padded(60)],
    ['the theme', { theme: { spacing: { xAxisLabelPadding: 60 } } }],
    [
      "the second layer's theme",
      {
        layer: [
          { mark: 'point', encoding: { x: SPEED } },
          {
            mark: 'point',
            theme: { spacing: { xAxisLabelPadding: 60 } },
            encoding: { x: PRICE },
          },
        ],
      },
    ],
  ])('makes room for label padding set on %s, with and without a title', (_name, extra) => {
    const plain = drawn({});
    const tall = drawn(extra);
    expect(tall.axes.x2!.labelPadding).toBe(60);
    expect(tall.area.y - plain.area.y).toBeCloseTo(56, 6);
    expect(tall.axes.x2!.titlePosition!.y).toBeCloseTo(plain.axes.x2!.titlePosition!.y, 6);
    expect(labelTop(tall)).toBeGreaterThan(tall.axes.x2!.titlePosition!.y);
    const short = drawn(extra, { width: 680, height: 230 });
    expect(short.axes.x2!.label).toBeUndefined();
    expect(labelTop(short)).toBeGreaterThanOrEqual(chromeBottom(short));
  });

  it('leaves the band alone for padding the default already covers', () => {
    expect(drawn(padded(0)).area.y).toBe(drawn({}).area.y);
  });

  it("clears inline y labels drawn in the first layer's larger font", () => {
    const y = q('score', { axis: { tickPosition: 'inline' } });
    const layer = (theme?: object) => [
      { mark: 'line', encoding: { x: SPEED }, ...(theme ? { theme } : {}) },
      { mark: 'line', encoding: { x: PRICE } },
    ];
    const layout = drawn({ encoding: { y }, theme: themed(10), layer: layer(themed(24)) });
    const { y: left, x2 } = layout.axes;
    expect(left!.tickLabelStyle.fontSize).toBe(24);
    const top = Math.min(...left!.ticks.map(({ position }) => position));
    // Inline labels stand on a baseline 4 px above their gridline.
    expect(top - 4 - 24).toBeGreaterThanOrEqual(x2!.start.y);
  });
});

describe('short figures with a top x axis', () => {
  const figure = (axisTick: number, width: number, height: number, independent = true) =>
    compile(
      twoMeasures({
        theme: themed(axisTick),
        chrome: { title: 'Faster cars cost more', subtitle: 'Two measures per model' },
        ...(independent
          ? {}
          : {
              resolve: undefined,
              layer: [0, 1].map(() => ({ mark: 'point', encoding: { x: SPEED } })),
            }),
      }),
      { width, height },
    );
  const titles = ({ axes }: ChartLayout) => [axes.x?.label, axes.x2?.label];

  it.each(
    [...sweep, [12, 400] as const, [14, 400] as const].flatMap(([size, width]) =>
      [140, 160, 200, 220, 260].map((height) => [size, width, height] as const),
    ),
  )('keep a readable plot and the chart title at axisTick %i, %i by %i px', (size, width, height) => {
    const layout = figure(size, width, height);
    const shared = figure(size, width, height, false);
    expect(layout.area.height).toBeGreaterThanOrEqual(Math.min(40, shared.area.height));
    if (shared.chrome.title) expect(layout.chrome.title?.text).toBe(shared.chrome.title.text);
    const { x2 } = layout.axes;
    expect(x2!.ticks.length).toBeGreaterThanOrEqual(2);
    // The labels stand 6 px off the axis and still clear the chrome.
    expect(x2!.start.y - 6 - size).toBeGreaterThanOrEqual(chromeBottom(layout));
  });

  it('drop the top axis title first, then the bottom one, and only when they must', () => {
    expect([420, 220, 160].map((height) => titles(figure(13, 400, height)))).toEqual([
      ['Speed (m/s)', 'Price ($)'],
      ['Speed (m/s)', undefined],
      [undefined, undefined],
    ]);
  });

  it('set the top labels right under the chrome once the title is gone', () => {
    for (const size of [12, 14]) {
      const layout = figure(size, 400, 220);
      expect(layout.axes.x2!.start.y - 6 - size - chromeBottom(layout)).toBeLessThan(17);
    }
  });

  it('name both measures in the tooltips and the data table without the titles', () => {
    const { tooltipDescriptors, a11y } = figure(13, 400, 160);
    const names = [...tooltipDescriptors.values()].flatMap(({ fields }) =>
      fields.map(({ label }) => label),
    );
    expect(new Set(names)).toEqual(new Set(['score', 'Speed (m/s)', 'Price ($)']));
    expect(a11y.dataTableFallback[0]).toEqual(figure(13, 400, 420).a11y.dataTableFallback[0]);
  });
});

describe('figures with a top x axis', () => {
  it('keeps relative positions when the figure is resized', () => {
    const fractions = [360, 680, 1000].map((width) => {
      const layout = compile(twoMeasures(), { width });
      return [0, 1].map((layer) =>
        points(layout, layer).map(({ cx }) => (cx - layout.area.x) / layout.area.width),
      );
    });
    for (const [first, second] of fractions) {
      expect(first).toEqual([0, 1 / 3, 1].map((t) => expect.closeTo(t, 6)));
      expect(second).toEqual([0, 1, 0.5].map((t) => expect.closeTo(t, 6)));
    }
  });

  it('puts endpoint names of both layers in one column beside the plot', () => {
    const data = ['North', 'South'].flatMap((name, i) =>
      [1, 2, 3].map((n) => ({ name, speed: n, price: n * 100, score: n + i * 4 })),
    );
    const color = { field: 'name', type: 'nominal' };
    const layout = compile(
      twoMeasures({
        data,
        encoding: { y: q('score'), color },
        layer: [
          { mark: 'line', encoding: { x: q('speed') } },
          { mark: 'line', encoding: { x: q('price') } },
        ],
      }),
    );
    const { bounds, entries } = layout.endpointLabels!;
    expect(entries.map(({ seriesKey }) => seriesKey).sort()).toEqual([
      'North',
      'North',
      'South',
      'South',
    ]);
    expect(bounds.x).toBeGreaterThan(layout.area.x + layout.area.width);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(680);
    expect(layout.axes.x2!.end.x).toBe(layout.area.x + layout.area.width);
  });

  it('lists every observation of both layers, including equal values on different scales', () => {
    const twin = (label: string) => ({
      mark: 'point',
      data: [{ value: 5, score: 2 }],
      encoding: { x: q('value', { title: label }) },
    });
    const { a11y } = compile(twoMeasures({ layer: [twin('Speed'), twin('Speed')] }));
    expect(a11y.dataTableFallback).toEqual([
      ['Speed', 'score'],
      [5, 2],
      [5, 2],
    ]);
    const separate = compile(twoMeasures());
    expect(separate.a11y.dataTableFallback[0]).toEqual(['speed', 'score', 'price']);
    expect(separate.a11y.dataTableFallback).toHaveLength(7);
  });

  it('reports interior names it cannot place at the x policy', () => {
    const reports: { path: string; message: string }[] = [];
    const endpointLabels = { placement: 'interior' };
    const line = (x: object) => ({ mark: 'line', encoding: { x } });
    compile(twoMeasures({ endpointLabels, layer: [line(SPEED), line(PRICE)] }), {
      onDiagnostic: ({ code, path, message }: { code: string; path: string; message: string }) => {
        if (code === 'LAYER_INTERIOR_LABEL_FALLBACK') reports.push({ path, message });
      },
    });
    expect(reports.map(({ path }) => path)).toEqual(['/resolve/scale/x', '/resolve/scale/x']);
    expect(reports[1].message).toContain('across independent x-scales');
  });
});
