/** Callout layout, series matching and authored overrides through the chart compiler. */
import type { ChartSpec, TextAnnotation } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { compileChart } from '../../compile';
import { validateSpec } from '../../compiler/validate';
import { layoutAnnotations } from './annotations.test-support';

const chart: ChartSpec = {
  mark: 'point',
  data: [
    { x: 0, y: 0 },
    { x: 10, y: 10 },
  ],
  encoding: { x: { field: 'x', type: 'quantitative' }, y: { field: 'y', type: 'quantitative' } },
};
const callout: TextAnnotation = {
  type: 'text',
  text: '**9.6% in 2010,** the highest annual rate since 1983',
  x: 9.8,
  y: 5,
  anchor: 'bottom',
  responsive: false,
};

describe('callout layout', () => {
  it.each(
    [12, 14].flatMap((axisTick) => [330, 360, 680].map((width) => ({ axisTick, width }))),
  )('wraps at 14 em and mirrors the block at $width px with $axisTick px ticks', ({
    axisTick,
    width,
  }) => {
    const {
      annotations: [note],
    } = compileChart(
      { ...chart, annotations: [callout], theme: { fonts: { sizes: { axisTick } } } },
      { width, height: 400 },
    );
    const { label, bounds, dot } = note;
    expect(label!.lines).toEqual(['**9.6% in 2010,** the highest', 'annual rate since 1983']);
    expect(label!.style).toMatchObject({
      fontSize: 13,
      fontWeight: 400,
      lineHeight: 1.3,
      textAnchor: 'end',
    });
    expect(bounds!.x + bounds!.width).toBeCloseTo(dot!.x);
    expect(label!.connector).toMatchObject({
      style: 'straight',
      exit: 'vertical',
      from: { x: expect.closeTo(dot!.x), y: expect.closeTo(bounds!.y - 6) },
      textAttach: { edge: 'end', first: expect.closeTo(8.45), last: expect.closeTo(25.35) },
    });
  });

  it('keeps an authored offset on the start edge even where the unpinned block mirrors', () => {
    const text: TextAnnotation = {
      ...callout,
      x: '2022-01-01',
      y: 20,
      anchor: 'top',
      text: 'Peak',
      subtitle: 'Much wider than the title',
    };
    const opts = { svg: { width: 800, height: 400 } };
    const [mirrored] = layoutAnnotations([text], opts);
    const [pinned] = layoutAnnotations([{ ...text, offset: { dx: -10, dy: -80 } }], opts);
    expect(mirrored.label!.style.textAnchor).toBe('end');
    expect(mirrored.subtitle!.style.textAnchor).toBe('end');
    expect(mirrored.bounds!.x + mirrored.bounds!.width).toBeCloseTo(mirrored.dot!.x);
    expect(pinned.label!.style.textAnchor).toBe('start');
    expect(pinned.subtitle!.style.textAnchor).toBe('start');
    expect(pinned.bounds!.x).toBeCloseTo(pinned.dot!.x - 10);
    expect(pinned.label!.y).toBeCloseTo(pinned.dot!.y - 108);
  });

  it('recovers the automatic leader after a shifted endpoint suppressed the initial stub', () => {
    const [note] = layoutAnnotations([
      {
        type: 'text',
        x: '2020-01-01',
        y: 20,
        text: 'Short',
        connectorOffset: { to: { dx: 28, dy: -14 } },
      },
    ]);
    expect(note.label!.connector).toMatchObject({
      autoStyle: true,
      style: 'curve',
      exit: 'vertical',
      textAttach: { edge: 'start', first: expect.closeTo(8.45), last: expect.closeTo(8.45) },
      control: { x: expect.closeTo(note.bounds!.x), y: expect.closeTo(note.dot!.y) },
    });
  });

  it('matches a segment once and keeps the open ring for a crossing, a miss or an explicit dot', () => {
    const text: TextAnnotation = {
      type: 'text',
      x: '2020-01-01',
      y: 20,
      text: 'On the boundary',
      anchor: 'right',
    };
    const path = {
      points: [
        { x: 120, y: 226 },
        { x: 350, y: 226 },
      ],
      color: '#128abc',
    };
    const crossing = {
      points: [
        { x: 216, y: 120 },
        { x: 216, y: 330 },
      ],
      color: '#cc7711',
    };
    const dot = (seriesPaths: (typeof path)[], authored?: TextAnnotation['dot']) =>
      layoutAnnotations([{ ...text, dot: authored }], { seriesPaths, isDark: true })[0].dot;
    const position = { x: expect.closeTo(216.5146), y: expect.closeTo(220), radius: 4 };
    const ring = { ...position, fill: '#0a0a0a', stroke: '#9aa0a6', strokeWidth: 1.5 };
    expect(dot([path])).toEqual({
      ...position,
      fill: path.color,
      stroke: '#0a0a0a',
      strokeWidth: 2,
    });
    expect(dot([path, crossing])).toEqual(ring);
    expect(dot([path, structuredClone(path)])).toEqual(ring);
    expect(
      dot([
        {
          ...path,
          points: [
            { x: 100, y: 220 },
            { x: 200, y: 220 },
          ],
        },
      ]),
    ).toEqual(ring);
    expect(dot([path], true)).toEqual(ring);
    expect(dot([path], { stroke: '#fa3412', radius: 6 })).toEqual({
      ...ring,
      stroke: '#fa3412',
      radius: 6,
    });
  });

  it.each(['line', 'area'] as const)('matches the ink between observations on %s marks', (mark) => {
    const layout = compileChart(
      {
        mark,
        data: [
          { year: '2020-01-01', value: 5 },
          { year: '2022-01-01', value: 5 },
        ],
        encoding: {
          x: { field: 'year', type: 'temporal' },
          y: { field: 'value', type: 'quantitative', scale: { domain: [0, 10] } },
        },
        annotations: [
          { type: 'text', x: '2021-01-01', y: 5, text: 'Plateau', connector: 'drop-line' },
        ],
      },
      { width: 680, height: 400 },
    );
    const series = layout.marks.find((m) => m.type === mark)!;
    const ink =
      series.type === 'line'
        ? series.stroke
        : typeof series.fill === 'string'
          ? series.fill
          : series.stroke;
    const note = layout.annotations[0];
    expect(note.dot).toMatchObject({ fill: ink, stroke: '#ffffff', strokeWidth: 2, radius: 4 });
    expect(note.label!.connector!.style).toBe('drop-line');
    expect(note.label!.connector!.textAttach).toBeUndefined();
  });

  it.each([
    ['elbow', 'INVALID_VALUE'],
    ['', 'INVALID_VALUE'],
    [42, 'INVALID_TYPE'],
  ] as const)('rejects an invalid connector %j before placement', (connector, code) => {
    const validation = validateSpec({ ...chart, annotations: [{ ...callout, connector }] });
    expect(validation.errors).toEqual([
      expect.objectContaining({ path: '/annotations/0/connector', code }),
    ]);
  });
});

it('reattaches an automatically mirrored callout at its new right edge', () => {
  const [note] = layoutAnnotations([
    { type: 'text', x: '2021-12-10', y: 20, text: 'Peak above the trend' },
  ]);
  expect(note.label!.style.textAnchor).toBe('end');
  expect(note.label!.connector).toMatchObject({
    style: 'straight',
    exit: 'vertical',
    autoStyle: true,
    textAttach: { edge: 'end', first: expect.closeTo(8.45), last: expect.closeTo(8.45) },
    from: {
      x: expect.closeTo(note.dot!.x),
      y: expect.closeTo(note.bounds!.y + note.bounds!.height + 6),
    },
  });
});

it.each(['line', 'area'] as const)('leaves an open ring across a gap in a %s series', (mark) => {
  const spec: ChartSpec = {
    mark,
    data: [1, 1, null, 1, 1].map((value, i) => ({ date: `202${i}-01-01`, value })),
    encoding: {
      x: { field: 'date', type: 'temporal' },
      y: { field: 'value', type: 'quantitative' },
    },
    annotations: [{ type: 'text', x: '2022-01-01', y: 1, text: 'Missing observation' }],
  };
  const { annotations } = compileChart(spec, { width: 700, height: 440 });
  expect(annotations[0].dot).toMatchObject({
    fill: '#ffffff',
    stroke: '#85858a',
    strokeWidth: 1.5,
    radius: 4,
  });
});

it('matches the painted step rather than a diagonal between its observations', () => {
  const spec: ChartSpec = {
    mark: { type: 'line', interpolate: 'step' },
    data: [
      { date: '2020-01-01', value: 2 },
      { date: '2020-01-11', value: 8 },
    ],
    encoding: {
      x: { field: 'date', type: 'temporal' },
      y: { field: 'value', type: 'quantitative' },
    },
    annotations: [{ type: 'text', x: '2020-01-03', y: 2, text: 'Before the increase' }],
  };
  const { annotations, marks } = compileChart(spec, { width: 700, height: 440 });
  const line = marks.find((m) => m.type === 'line')!;
  expect(annotations[0].dot).toMatchObject({
    fill: line.stroke,
    stroke: '#ffffff',
    strokeWidth: 2,
    radius: 4,
  });
});
