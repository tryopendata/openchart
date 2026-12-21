/** Compile reference strokes, automatic line ends and shared event rows. */
import type { ChartSpec, RefLineAnnotation } from '@opendata-ai/openchart-core';
import { expect, it } from 'vitest';
import { compileChart, compileLayer } from '../../compile';
import { migrateSpecV8 } from '../../migration/v8';

const chart: ChartSpec = {
  mark: 'line',
  data: [
    { date: '2004-01-01', rate: 1 },
    { date: '2024-01-01', rate: 2 },
  ],
  encoding: {
    x: { field: 'date', type: 'temporal' },
    y: { field: 'rate', type: 'quantitative', scale: { domain: [0, 12] } },
  },
};
const event: RefLineAnnotation = { type: 'refline', x: '2013-01-01', label: 'Policy change' };
const average: RefLineAnnotation = { type: 'refline', y: 5.8, label: 'Average **5.8%**' };
const size = { width: 680, height: 440 };
const sweep = [330, 360, 680].flatMap((width) => [12, 14].map((axisTick) => ({ width, axisTick })));

it.each(sweep)('sets a flush average and splits close events at $width / $axisTick', ({
  width,
  axisTick,
}) => {
  const {
    area,
    annotations: [rule, first, second],
  } = compileChart(
    {
      ...chart,
      annotations: [average, event, { ...event, x: '2013-04-01', label: 'Next event' }],
    },
    { width, height: 440, theme: { fonts: { sizes: { axisTick } } } },
  );
  expect(rule).toMatchObject({
    strokeDasharray: '0.1 3.4',
    strokeLinecap: 'round',
    strokeWidth: 1.4,
  });
  expect(rule.bounds!.x + rule.bounds!.width).toBeCloseTo(area.x + area.width);
  expect(rule.label!.y).toBeCloseTo(rule.line!.start.y - 6);
  expect(first.bounds!.y).toBeCloseTo(second.bounds!.y);
  // Where the alternate clears the first label by 8px it keeps the first side.
  // Otherwise the earlier label moves left to make space for its neighbor.
  const [left, right] = width === 680 ? [first, second] : [second, first];
  expect(left.bounds!.x + left.bounds!.width).toBeCloseTo(left.line!.start.x - 6);
  expect(right.bounds!.x).toBeCloseTo(right.line!.start.x + 6);
  for (const item of [first, second]) {
    expect(item.strokeDasharray).toBeUndefined();
    expect(item.strokeLinecap).toBeUndefined();
    expect(item.strokeWidth).toBe(1);
    expect(item.bounds!.y + item.bounds!.height).toBeLessThan(area.y);
    expect(item.line!.start.y).toBeCloseTo(item.bounds!.y);
  }
  for (const item of [rule, first, second]) {
    expect(item.label!.background).toBeUndefined();
    expect(item.label!.connector).toBeUndefined();
    expect(item.label!.style).toMatchObject({ fontSize: 12, fontWeight: 400, fill: '#52525b' });
  }
});

it.each([
  'linear',
  'log',
  'pow',
  'sqrt',
  'symlog',
] as const)('dots a %s value rule on a horizontal bar', (type) => {
  const {
    annotations: [rule],
    area,
  } = compileChart(
    {
      mark: 'bar',
      data: [
        { n: 1, group: 'A' },
        { n: 10, group: 'B' },
      ],
      encoding: {
        x: { field: 'n', type: 'quantitative', scale: { type, domain: [1, 10] } },
        y: { field: 'group', type: 'nominal' },
      },
      annotations: [{ type: 'refline', x: 5, label: 'Goal' }],
    },
    size,
  );
  expect(rule).toMatchObject({
    strokeDasharray: '0.1 3.4',
    strokeLinecap: 'round',
    strokeWidth: 1.4,
  });
  expect(rule.line!.start.y).toBeCloseTo(rule.bounds!.y);
  expect(rule.bounds!.y).toBeLessThan(area.y);
});

it('honors custom dashes and widths independently of scale and style', () => {
  const styles: RefLineAnnotation[] = [
    { ...average, strokeWidth: 2.75 },
    { ...event, style: 'dotted' },
    { ...average, style: 'dashed' },
    { ...average, style: 'solid' },
    { ...average, style: 'dotted', strokeDash: [2, 5], strokeWidth: 3 },
    { ...average, strokeDash: [1, 2] },
    { ...average, strokeDash: [] },
  ];
  const { annotations } = compileChart(
    { ...chart, annotations: styles.map((a) => ({ ...a, label: undefined })) },
    size,
  );
  expect(annotations.map((a) => [a.strokeDasharray, a.strokeLinecap, a.strokeWidth])).toEqual([
    ['0.1 3.4', 'round', 2.75],
    ['0.1 3.4', 'round', 1.4],
    ['4 3', undefined, 1],
    [undefined, undefined, 1],
    ['2 5', undefined, 3],
    ['1 2', undefined, 1],
    ['0.1 3.4', 'round', 1.4],
  ]);
});

it('keeps legacy label ink for materialized anchors and rule-only themes', () => {
  const anchored = compileChart(
    { ...chart, annotations: [{ ...event, labelAnchor: 'left' }] },
    size,
  );
  expect(anchored.annotations[0].label!.style.fill).toBe('#27272a');
  const migrated = migrateSpecV8({
    ...chart,
    theme: { colors: { annotationLabel: '#123456' } },
    annotations: [event],
  }).spec as ChartSpec;
  const legacy = compileChart(migrated, size);
  const anchor = legacy.annotations[0];
  expect(anchor.label!.style).toMatchObject({ fill: '#123456', fontSize: 11, textAnchor: 'start' });
  expect(anchor.label!.x).toBeCloseTo(anchor.line!.start.x + 4);
  expect(anchor.label!.y).toBeCloseTo(legacy.area.y + 14);
  const themed = compileChart(
    {
      ...chart,
      annotations: [event, { ...average, labelAnchor: 'left' }],
      theme: { colors: { annotationRule: '#456789' } },
    },
    size,
  );
  expect(themed.annotations.map((a) => a.label!.style.fill)).toEqual(['#456789', '#456789']);
});

it('repacks a vertical rule beside the shared plot of a dual-axis chart', () => {
  const {
    annotations: [rule],
    area,
  } = compileLayer(
    {
      layer: [chart, chart],
      resolve: { scale: { y: 'independent' } },
      annotations: [event],
    },
    size,
  );
  expect(rule.bounds!.y).toBeLessThan(area.y);
  expect(rule.line!.start.y).toBeCloseTo(rule.bounds!.y);
  expect(rule.bounds!.x).toBeCloseTo(rule.line!.start.x + 6);
  expect(rule.line!.end.y).toBeCloseTo(area.y + area.height);
});

it('keeps hidden compact labels out of the budget and preserves source indices', () => {
  const compact = { width: 330, height: 400 };
  const plain = compileChart(chart, compact);
  const retained = compileChart(
    { ...chart, responsive: { autoThin: false }, annotations: [event] },
    compact,
  );
  expect(retained.annotations[0].bounds!.y).toBeLessThan(retained.area.y);
  expect(retained.area).toEqual(compileChart({ ...chart, annotations: [event] }, compact).area);
  const hiddenEvent = { ...event, responsive: 'hide' } as const;
  const hiddenBand = {
    type: 'range',
    x1: event.x,
    x2: event.x,
    label: 'Period',
    responsive: 'hide',
  } as const;
  const suppressed = compileChart({ ...chart, annotations: [hiddenEvent, hiddenBand] }, compact);
  expect(suppressed.annotations).toEqual([]);
  expect(suppressed.area).toEqual(plain.area);
  const visible = compileChart({ ...chart, annotations: [hiddenEvent, event] }, compact);
  expect(visible.annotations.map((a) => a.specIndex)).toEqual([1]);
  expect(visible.annotations[0].bounds!.y).toBeLessThan(visible.area.y);
  expect(visible.area).toEqual(compileChart({ ...chart, annotations: [event] }, compact).area);
});

it('keeps an automatic overflow beside the rule without a lane warning', () => {
  const warnings: string[] = [];
  const { area, annotations } = compileChart(
    { ...chart, annotations: Array.from({ length: 10 }, () => event) },
    { ...size, height: 300, onWarn: (w) => warnings.push(w) },
  );
  const last = annotations.at(-1)!;
  expect(last.line!.start.y).toBeCloseTo(area.y);
  expect(last.label!.y).toBeCloseTo(area.y + 16);
  expect(last.bounds!.x).toBeCloseTo(last.line!.start.x + 6);
  expect(last.label!.connector).toBeUndefined();
  expect(warnings.filter((w) => w.includes('available lane'))).toEqual([]);
});

it.each(sweep)('packs a narrow band by the same edges as its rect at $width / $axisTick', ({
  width,
  axisTick,
}) => {
  const band = { type: 'range', x1: 'B', x2: 'B', label: 'Phase' } as const;
  const spec: ChartSpec = {
    mark: 'bar',
    data: ['A', 'B', 'C'].map((name, n) => ({ name, n })),
    encoding: { x: { field: 'name', type: 'nominal' }, y: { field: 'n', type: 'quantitative' } },
  };
  const options = { width, height: 440, theme: { fonts: { sizes: { axisTick } } } };
  const plain = compileChart(spec, options);
  const wide = compileChart({ ...spec, annotations: [band] }, options);
  expect(wide.area).toEqual(plain.area);
  const {
    area,
    annotations: [narrow],
  } = compileChart({ ...spec, annotations: [{ ...band, extendToEdges: false }] }, options);
  expect(narrow.bounds!.x).toBeCloseTo(narrow.rect!.x);
  expect(narrow.bounds!.y + narrow.bounds!.height).toBeLessThan(area.y);
  expect(narrow.label!.style).toMatchObject({ fontWeight: 500, textAnchor: 'start' });
});

it('uses the drawn weights of both rich spans to decide whether a band fits', () => {
  const spec: ChartSpec = {
    mark: 'point',
    data: [
      { x: 0, rate: 1 },
      { x: 600, rate: 2 },
    ],
    frame: { left: 40, right: 40 },
    encoding: {
      x: { field: 'x', type: 'quantitative', scale: { domain: [0, 600] } },
      y: chart.encoding.y,
    },
    annotations: [
      average,
      { type: 'range', x1: 100, x2: 179, label: average.label },
      { type: 'range', x1: 200, x2: 280, label: average.label },
    ],
  };
  const {
    area,
    annotations: [rule, narrow, wide],
  } = compileChart(spec, {
    ...size,
    measureText: (text, height, weight = 400) => ({ width: (text.length * weight) / 100, height }),
  });
  // Eight regular characters followed by four bold ones, without their delimiters.
  expect(rule.bounds!.width).toBeCloseTo(60);
  expect(narrow.bounds!.width).toBeCloseTo(68);
  expect(wide.bounds!.width).toBeCloseTo(68);
  expect(narrow.bounds!.y + narrow.bounds!.height).toBeLessThan(area.y);
  expect(wide.bounds!.y).toBeGreaterThanOrEqual(area.y);
});

it.each(sweep)('keeps a top legend above the narrow band row at $width / $axisTick', ({
  width,
  axisTick,
}) => {
  const base = {
    ...chart,
    data: ['US', 'China'].flatMap((series) => chart.data.map((row) => ({ ...row, series }))),
    encoding: {
      ...chart.encoding,
      color: { field: 'series', type: 'nominal' as const, legend: { position: 'top' as const } },
    },
    chrome: { title: 'GDP growth' },
  };
  const options = { width, height: 440, theme: { fonts: { sizes: { axisTick } } } };
  const normal = compileChart(base, options);
  const layout = compileChart(
    {
      ...base,
      annotations: [{ type: 'range', x1: '2012-01-01', x2: '2012-02-01', label: 'Recession' }],
    },
    options,
  );
  expect(layout.legend.position).toBe('top');
  expect(layout.legend.bounds.height).toBeGreaterThan(0);
  expect(layout.legend.bounds.y).toBeCloseTo(normal.legend.bounds.y);
  expect(layout.legend.bounds.y + layout.legend.bounds.height).toBeLessThan(
    layout.annotations[0].bounds!.y,
  );
  expect(layout.annotations[0].bounds!.y).toBeLessThan(layout.area.y);
});
