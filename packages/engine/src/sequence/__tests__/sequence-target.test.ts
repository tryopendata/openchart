/** Settled sequence views keep drawing geometry separate from inspectable observations. */

import type {
  Annotation,
  ChartSpec,
  DataRow,
  LineMark,
  Mark,
  SequenceDiagnostic,
} from '@opendata-ai/openchart-core';
import { expect, it } from 'vitest';
import { prepareBase } from '../base';
import { compileTarget } from '../target';
import type { SequenceContext, SequenceDomains } from '../types';
import { context, north, rates, value, zoom } from './rates';

it.each([320, 640])('keeps the line crossing the plot but limits inspection at %i', (width) => {
  const c = context(width);
  const t = value(compileTarget(c, 'zoom', north(), zoom, []));
  expect(t.series).toEqual(['North']);
  expect(t.layout.a11y.dataTableFallback).toEqual([
    ['Date', 'Rate', 'Region'],
    ['2024-03-01', 47, 'North'],
    ['2024-04-01', 42, 'North'],
    ['2024-05-01', 45, 'North'],
    ['2024-06-01', 51, 'North'],
  ]);
  const line = t.drawMarks.find((m) => m.type === 'line')!;
  expect(line.points[0].x).toBeLessThan(t.plotClip.x);
  expect(line.points.at(-1)!.x).toBeGreaterThan(t.plotClip.x + t.plotClip.width);
  expect(line.stroke).toEqual(
    c.base.drawMarks.find((m): m is LineMark => m.type === 'line' && m.seriesKey === 'North')
      ?.stroke,
  );
});

function line(marks: Mark[]) {
  return marks.find((m) => m.type === 'line')!;
}

function rejected(diagnostic: Omit<SequenceDiagnostic, 'stepId'>) {
  return { ok: false, diagnostics: [{ ...diagnostic, stepId: 'zoom' }] };
}

function selection(ctx: SequenceContext) {
  return {
    series: ['North'],
    hidden: ['South', 'West'],
    rows: ctx.prepared.chartSpec.data.filter((r) => r.Region === 'North'),
  };
}

const april: Annotation = { id: 'low', type: 'text', text: 'April low', x: '2024-04-01', y: 42 };
const sweep = (widths: number[]) =>
  widths.flatMap((width) => [12, 14].map((axisTick) => ({ width, axisTick })));

/** Zooms the inline-tick rates chart to spring, keeps the April note, and checks the shared frame. */
function zoomToJune(width: number, axisTick: number) {
  const spec: ChartSpec = { ...rates(), responsive: { labelSummary: true } };
  spec.encoding.y = { ...spec.encoding.y!, axis: { tickPosition: 'inline' } };
  const ctx = value(
    prepareBase(spec, { width, height: 420, theme: { fonts: { sizes: { axisTick } } } }),
  );
  const { layout, plotClip } = value(compileTarget(ctx, 'zoom', selection(ctx), zoom, [april]));
  const points = line(layout.marks).dataPoints!;
  expect(layout.theme.fonts.sizes.axisTick).toBe(axisTick);
  expect(plotClip.x).toBeGreaterThan(layout.area.x);
  expect([plotClip.x, plotClip.x + plotClip.width]).toEqual([points[0].x, points[3].x]);
  expect(layout.axes.y!.ticks.map((t) => t.value)).toEqual([42, 44, 46, 48, 50, 52, 54, 56, 58]);
  expect(layout.annotations.map((a) => [a.id, a.dot?.x, a.dot?.y])).toEqual([
    ['low', points[1].x, points[1].y],
  ]);
  return { layout, points };
}

it.each(
  sweep([320, 330, 360]),
)('anchors June and identifies North by legend and summary at $width px with $axisTick px ticks', ({
  width,
  axisTick,
}) => {
  const { layout } = zoomToJune(width, axisTick);
  expect(layout.axes.x!.ticks.map((t) => t.label)).toEqual(['Mar 2024', 'May 2024', 'Jun 2024']);
  expect(
    layout.legend.type === 'categorical' && layout.legend.entries.map((e) => [e.label, e.active]),
  ).toEqual([
    ['South', false],
    ['North', true],
    ['West', false],
  ]);
  expect(layout.chrome.seriesSummary?.map((e) => [e.key, e.text])).toEqual([
    ['North', 'North · 51'],
  ]);
  expect(layout.endpointLabels).toBeUndefined();
});

it.each(
  sweep([640, 680]),
)('anchors June and identifies North by endpoint label at $width px with $axisTick px ticks', ({
  width,
  axisTick,
}) => {
  const { layout, points } = zoomToJune(width, axisTick);
  expect(layout.axes.x!.ticks.map((t) => t.label)).toEqual([
    'Mar 2024',
    'Apr 2024',
    'May 2024',
    'Jun 2024',
  ]);
  expect(layout.endpointLabels?.entries).toMatchObject([
    {
      seriesKey: 'North',
      value: '51',
      source: { x: '2024-06-01' },
      marker: { x: points[3].x, y: points[3].y },
    },
  ]);
  expect(layout.chrome.seriesSummary).toBeUndefined();
});

it('keeps partial palette and dash slots while slicing both axes, point keys and tooltips', () => {
  const spec = rates(true);
  spec.mark = { type: 'line', point: true };
  spec.a11y = { hidden: true, description: 'Regional rates' };
  spec.endpointLabels = { ends: 'both' };
  spec.encoding.color = {
    field: 'Region',
    type: 'nominal',
    scale: { domain: ['West'], range: ['#345678', '#456789', '#56789a'] },
  };
  spec.encoding.strokeDash = { field: 'Region', type: 'nominal', scale: { domain: ['West'] } };
  spec.encoding.x = { ...spec.encoding.x!, scale: { clamp: true } };
  spec.encoding.y = { ...spec.encoding.y!, scale: { clamp: true } };
  for (const row of spec.data) Object.freeze(row);
  Object.freeze(spec.data);
  const ctx = value(prepareBase(spec));
  const { layout, drawMarks } = value(
    compileTarget(ctx, 'zoom', selection(ctx), { ...zoom, y: [45, 47] }, []),
  );
  const visible = line(layout.marks);
  const full = line(drawMarks);
  expect([visible.key, visible.stroke, visible.strokeDasharray]).toEqual([
    'North',
    '#56789a',
    '2 3',
  ]);
  expect(visible.path).toBe(full.path);
  expect(visible.points).toEqual([full.points[2], full.points[4]]);
  expect(full.points[3].y).toBeGreaterThan(layout.area.y + layout.area.height);
  expect(visible.pointKeys).toEqual(['2024-03-01', '2024-05-01']);
  expect(visible.data).toEqual([
    { Date: '2024-03-01', Rate: 47, Region: 'North' },
    { Date: '2024-05-01', Rate: 45, Region: 'North' },
  ]);
  const tips = visible.dataPoints?.map(({ datum, tooltip }) => [
    datum,
    tooltip?.title,
    tooltip?.fields.map((f) => f.value),
  ]);
  expect(tips).toEqual([
    [visible.data[0], 'Mar 2024', ['North', '47']],
    [visible.data[1], 'May 2024', ['North', '45']],
  ]);
  expect(layout.marks.map((m) => m.key)).toEqual(['North', 'North|2024-03-01', 'North|2024-05-01']);
  expect(
    [...layout.tooltipDescriptors].map(([key, t]) => [key, t.title, t.fields.map((f) => f.value)]),
  ).toEqual([
    ['point-1', 'Mar 2024', ['North', '47']],
    ['point-2', 'May 2024', ['North', '45']],
  ]);
  expect(layout.a11y).toEqual({
    role: 'img',
    hidden: true,
    altText: 'Regional rates',
    keyboardNavigable: true,
    dataTableFallback: [
      ['Date', 'Rate', 'Region'],
      ['2024-03-01', 47, 'North'],
      ['2024-05-01', 45, 'North'],
    ],
  });
  expect([
    layout.endpointLabels?.leading?.[0].source?.x,
    layout.endpointLabels?.entries[0].source?.x,
  ]).toEqual(['2024-03-01', '2024-05-01']);
});

it('draws a crossing between observations and preserves a later break with no invented points', () => {
  const data: DataRow[] = [
    ['2024-02-01', 45],
    ['2024-07-01', 52],
    ['2024-08-01', null],
    ['2024-09-01', 55],
    ['2024-10-01', 56],
  ].map(([date, rate]) => ({ Date: date, Rate: rate, Region: 'North' }));
  const mark = { type: 'line', interpolate: 'linear', point: true };
  const ctx = value(prepareBase({ ...rates(true), data, mark }));
  const { layout, drawMarks } = value(compileTarget(ctx, 'zoom', selection(ctx), zoom, []));
  const full = line(drawMarks);
  expect(full.pointKeys).toEqual(['2024-02-01', '2024-07-01', '2024-09-01', '2024-10-01']);
  expect(full.path).toMatch(/^M[^ML]+L[^ML]+ M[^ML]+L[^ML]+$/);
  expect(layout.marks).toMatchObject([
    {
      path: full.path,
      points: [],
      pointKeys: [],
      data: [],
      dataPoints: [],
      aria: { decorative: true },
    },
  ]);
  expect(layout.a11y).toEqual({
    role: 'img',
    keyboardNavigable: false,
    altText: 'Line chart (0 data points)',
    dataTableFallback: [['Date', 'Rate', 'Region']],
  });
  expect(layout.endpointLabels).toBeUndefined();
  expect([...layout.tooltipDescriptors]).toEqual([]);
});

it('reports a hidden note, a footnote and an unplaced anchor separately from authored intent', () => {
  const spec = { ...rates(), responsive: { compactAnnotationLimit: 0 } };
  const ctx = value(prepareBase(spec, { width: 320, height: 420 }));
  const notes: Annotation[] = [
    { ...april, id: 'hide', responsive: 'hide' },
    april,
    { ...april, id: 'invalid', x: 'not a date' },
  ];
  const result = compileTarget(ctx, 'zoom', selection(ctx), zoom, notes);
  const target = value(result);
  expect(target.annotations).toEqual(notes);
  expect(target.layout.annotations.map((a) => [a.id, a.footnoteIndex])).toEqual([['low', 2]]);
  expect(target.layout.unplacedAnnotations).toEqual([2]);
  expect(result.ok && result.warnings.map((w) => [w.code, w.path, w.stepId])).toEqual([
    ['annotation-hidden', 'annotations[0]', 'zoom'],
    ['annotation-thinned', 'annotations[1]', 'zoom'],
    ['annotation-unplaced', 'annotations[2]', 'zoom'],
  ]);
});

it('refuses a missing base capture with a repair at the requested step', () => {
  const ctx = context();
  delete ctx.prepared.options.frameCapture;
  expect(compileTarget(ctx, 'zoom', north(), zoom, [])).toEqual(
    rejected({
      code: 'missing-capture',
      path: 'base',
      message: 'The base chart has no captured line scales or render rows.',
      suggestion: 'Prepare the base chart again before resolving this step.',
    }),
  );
});

it('keeps base point keys when sibling series share an explicit date key', () => {
  const spec = rates(true);
  spec.mark = { type: 'line', point: true };
  spec.encoding.key = { field: 'Date', type: 'temporal' };
  const ctx = value(prepareBase(spec));
  const { drawMarks, layout } = value(compileTarget(ctx, 'zoom', selection(ctx), zoom, []));
  const keys = (marks: Mark[]) =>
    marks.flatMap((m) => (m.type === 'point' && m.data.Region === 'North' ? [m.key] : []));
  expect(keys(drawMarks)).toEqual(keys(ctx.base.drawMarks));
  expect(keys(layout.marks)).toEqual(['03', '04', '05', '06'].map((month) => `2024-${month}-01⸱1`));
});

it('refuses a collapsed scale before returning an unusable layout', () => {
  const result = compileTarget(context(), 'zoom', north(), { ...zoom, y: [45, 45] }, []);
  expect(result).toEqual(
    rejected({
      code: 'unsupported-layout',
      path: 'encoding',
      message: 'The destination has no usable SVG line geometry.',
      suggestion: 'Use a larger plot and finite, distinct scale limits.',
    }),
  );
});

it('reserves the endpoint column from June even if the December value needs more space', () => {
  function frame(december: number) {
    const spec = rates(true);
    spec.endpointLabels = { valueField: 'Forecast', format: ',.2f' };
    for (const row of spec.data) row.Forecast = row.Date === '2024-12-01' ? december : 51;
    const ctx = value(prepareBase(spec));
    const { plotClip, layout } = value(compileTarget(ctx, 'zoom', selection(ctx), zoom, []));
    return [plotClip, layout.endpointLabels];
  }
  expect(frame(123456789)).toEqual(frame(51));
});

it('excludes isolated observations the author chose to hide from the accessible view', () => {
  const spec = rates(true);
  spec.mark = { type: 'line', point: false };
  for (const row of spec.data) {
    if (row.Region === 'North' && (row.Date === '2024-03-01' || row.Date === '2024-05-01'))
      row.Rate = null;
  }
  const ctx = value(prepareBase(spec));
  const { layout } = value(compileTarget(ctx, 'zoom', selection(ctx), zoom, []));
  expect(layout.a11y.dataTableFallback).toEqual([
    ['Date', 'Rate', 'Region'],
    ['2024-06-01', 51, 'North'],
  ]);
  expect(line(layout.marks).pointKeys).toEqual(['2024-06-01']);
});

const aprilOnly = { ...zoom, y: [41.2, 44] } satisfies SequenceDomains;

it.each([
  {
    window: 'April-only',
    domains: aprilOnly,
    label: 'North: line with 1 data point',
    count: '(1 data point)',
  },
  {
    window: 'spring',
    domains: zoom,
    label: 'North: line with 4 data points',
    count: '(4 data points)',
  },
])('counts the observations left inside the $window window', ({ domains, label, count }) => {
  const ctx = context();
  const { layout } = value(compileTarget(ctx, 'zoom', selection(ctx), domains, []));
  expect(line(layout.marks).aria).toEqual({ label });
  expect(layout.a11y.altText).toBe(`Line chart with 1 series (North) ${count}`);
});

it('keeps an authored line description however many observations stay visible', () => {
  const spec = rates(true);
  spec.encoding.description = { field: 'Region' };
  const ctx = value(prepareBase(spec));
  for (const domains of [aprilOnly, zoom]) {
    const { layout } = value(compileTarget(ctx, 'zoom', selection(ctx), domains, []));
    expect(line(layout.marks)).toMatchObject({
      authoredDescription: 'North',
      aria: { label: 'North' },
    });
  }
});

it('rejects an overflowing note projection without returning nonfinite coordinates', () => {
  const result = compileTarget(context(), 'zoom', north(), zoom, [{ ...april, y: 1e308 }]);
  expect(result).toEqual(
    rejected({
      code: 'invalid-annotation-layout',
      path: 'annotations[0]',
      message: 'The annotation cannot be projected to finite coordinates.',
      suggestion: 'Move the annotation closer to the visible scale limits.',
    }),
  );
});

it('clips a retained range before label placement and hides wholly offscreen anchors', () => {
  const notes: Annotation[] = [
    { id: 'jan', type: 'text', x: '2024-01-01', y: 51, text: 'January' },
    { id: 'floor', type: 'refline', y: 12 },
    { id: 'winter', type: 'range', x1: '2024-01-01', x2: '2024-02-01' },
    { id: 'year', type: 'range', x1: '2024-01-01', x2: '2024-12-01', label: 'Year' },
  ];
  const result = compileTarget(context(), 'zoom', north(), zoom, notes);
  const { layout, plotClip } = value(result);
  expect(layout.annotations.map((n) => n.id)).toEqual(['year']);
  const band = layout.annotations[0];
  expect(band.rect!.x).toBeCloseTo(plotClip.x);
  expect(band.rect!.width).toBeCloseTo(plotClip.width);
  expect(band.label!.x).toBeCloseTo(plotClip.x + 6);
  expect(band.label!.y).toBeCloseTo(plotClip.y + 16);
  expect(band.label!.style.textAnchor).toBe('start');
  expect(result.ok && result.warnings.map((w) => [w.code, w.path])).toEqual([
    ['annotation-hidden', 'annotations[0]'],
    ['annotation-hidden', 'annotations[1]'],
    ['annotation-hidden', 'annotations[2]'],
  ]);
});
