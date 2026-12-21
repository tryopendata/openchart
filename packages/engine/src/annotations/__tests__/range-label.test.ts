/** Range label fitting on the published line chart and deliberately tight plots. */
import {
  type ChartSpec,
  estimateTextWidth,
  type RangeAnnotation,
} from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import fixtures from '../../../../../scripts/verification/inputs.json';
import { compileChart } from '../../compile';
import { layoutAnnotations } from './annotations.test-support';

const chart = fixtures.find((row) => row.id === 'change-over-time/line-series')!.spec as ChartSpec;
const range = chart.annotations![1] as RangeAnnotation;

const peakBand = { ...range, x1: '2020-11-01', x2: '2024-01-01', label: 'Peak' };

function render(
  change: Partial<RangeAnnotation> = {},
  width = 320,
  axisTick = 13,
  darkMode = false,
) {
  return compileChart(
    { ...chart, annotations: [chart.annotations![0], { ...range, ...change }] },
    { width, height: 460, darkMode, theme: { fonts: { sizes: { axisTick } } } },
  );
}

describe('automatic range labels', () => {
  for (const width of [320, 330, 360, 680]) {
    for (const axisTick of [12, 13, 14]) {
      it(`keeps the 2021 peak legible at ${width}px with ${axisTick}px ticks`, () => {
        for (const dark of [false, true]) {
          const layout = render(peakBand, width, axisTick, dark);
          const fixed = render({ ...peakBand, labelAnchor: 'top' }, width, axisTick, dark);
          const { bounds, label, rect } = layout.annotations[1];
          const peak = layout.marks
            .flatMap((m) => (m.type === 'line' ? m.points : []))
            .reduce((highest, p) => (p.y < highest.y ? p : highest));
          expect(peak.row).toMatchObject({ country: 'China', date: '2021-01-01', gdp: 8.4 });
          expect(bounds!.x).toBeGreaterThanOrEqual(peak.x + 6);
          expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(rect!.x + rect!.width);
          expect(label).toMatchObject({
            text: 'Peak',
            x: expect.closeTo(bounds!.x),
            y: expect.closeTo(rect!.y + 16),
            style: { textAnchor: 'start' },
            visible: true,
            bounds,
          });
          expect(rect).toEqual(fixed.annotations[1].rect);
          expect(layout.annotations[0]).toEqual(fixed.annotations[0]);
          expect(layout.marks).toEqual(fixed.marks);
        }
      });
    }
  }

  it.each([
    { labelAnchor: 'top' },
    { labelAnchor: 'auto' },
    { labelAnchor: 'bottom' },
    { labelOffset: {} },
    { labelOffset: { dx: 0, dy: 0 } },
    { labelOffset: { dx: 2, dy: 3 } },
  ] satisfies Partial<RangeAnnotation>[])('honors an explicit %j over a peak', (change) => {
    const { label, rect } = render(change).annotations[1];
    expect(label).toMatchObject({
      x: expect.closeTo(rect!.x + rect!.width / 2 + (change.labelOffset?.dx ?? 0)),
      y: expect.closeTo(rect!.y + 14 + (change.labelOffset?.dy ?? 0)),
      style: { textAnchor: 'middle', fill: '#27272a' },
      text: 'Pandemic',
    });
  });

  it.each([
    [null, 'Expected object at /annotations/1/labelOffset, got null'],
    ['', 'Expected object at /annotations/1/labelOffset, got ""'],
    [{ dx: '1' }, 'Expected number at /annotations/1/labelOffset/dx, got "1"'],
    [{ dy: Infinity }, 'Expected number at /annotations/1/labelOffset/dy, got Infinity'],
  ] as const)('rejects malformed offsets %j before placement', (labelOffset, message) => {
    expect(() => render({ labelOffset } as Partial<RangeAnnotation>)).toThrow(message);
  });

  it('uses the measured word and the part of the slope at label height', () => {
    const measured = (width: number) =>
      compileChart(
        { ...chart, annotations: [{ ...peakBand, x1: '2020-05-01', label: 'Pandémie' }] },
        {
          width: 680,
          height: 460,
          measureText: (text, size, weight) => ({
            width: text === 'Pandémie' ? width : estimateTextWidth(text, size, weight),
            height: size,
          }),
        },
      );
    const narrow = measured(30).annotations[0];
    // The coarse bucket crosses the word, but the segment itself is clear.
    expect(narrow.label).toMatchObject({ x: expect.closeTo(narrow.rect!.x + 6), text: 'Pandémie' });
    const wide = measured(56);
    const china = wide.marks.find((m) => m.type === 'line' && m.points[0].row.country === 'China');
    if (china?.type !== 'line') throw new Error('Missing China series');
    const [peak, end] = china.points.slice(3, 5);
    const { bounds, label } = wide.annotations[0];
    const bottom = bounds!.y + bounds!.height + 3;
    const crossing = peak.x + ((end.x - peak.x) * (bottom - peak.y)) / (end.y - peak.y);
    expect(bounds!.width).toBe(56);
    expect(bounds!.x).toBeCloseTo(crossing + 6, 10);
    expect(label).toMatchObject({ text: 'Pandémie', bounds });
  });

  it('keeps the inset when clearing a peak would put the end of the word outside the band', () => {
    const { rect, bounds, label } = render({ ...peakBand, x2: '2022-10-15' }).annotations[1];
    const clear = render(peakBand).annotations[1];
    expect(rect!.width).toBeGreaterThan(bounds!.width + 12);
    expect(clear.bounds!.x + clear.bounds!.width).toBeGreaterThan(rect!.x + rect!.width);
    expect(label).toMatchObject({
      x: expect.closeTo(rect!.x + 6),
      y: expect.closeTo(rect!.y + 16),
      text: 'Peak',
      style: { textAnchor: 'start' },
      visible: true,
    });
  });

  it('does not trade a collision with a peak for one with another label', () => {
    const neighbor: RangeAnnotation = { ...peakBand, label: '2022', labelAnchor: 'right' };
    const layout = compileChart(
      { ...chart, annotations: [peakBand, neighbor] },
      { width: 320, height: 460 },
    );
    const [blocked, pinned] = layout.annotations;
    const clear = render(peakBand).annotations[1];
    expect(clear.bounds!.x + clear.bounds!.width).toBeGreaterThan(pinned.bounds!.x);
    expect(blocked.label!.x).toBeCloseTo(blocked.rect!.x + 6);
    expect(pinned.label).toMatchObject({
      text: '2022',
      x: expect.closeTo(pinned.rect!.x + pinned.rect!.width - 4),
      y: expect.closeTo(pinned.rect!.y + 14),
      style: { textAnchor: 'end', fill: '#27272a' },
    });
  });

  it('keeps the full unwrapped label at the inside inset without a lane', () => {
    const label = 'Intervalle '.repeat(10);
    const [band] = layoutAnnotations([{ ...range, label }]);
    expect(band.bounds!.width).toBeGreaterThan(band.rect!.width);
    expect(band.label).toMatchObject({
      text: label,
      visible: true,
      x: expect.closeTo(band.rect!.x + 6),
      y: expect.closeTo(band.rect!.y + 16),
      style: { textAnchor: 'start' },
    });
    expect(band.label!.lines).toBeUndefined();
    expect(band.label!.connector).toBeUndefined();
  });
});

it('avoids each panel’s own peak without shifting an adjacent clear label', () => {
  const data = ['A', 'B'].flatMap((panel) =>
    chart.data.map((row) => ({
      ...row,
      panel,
      gdp: panel === 'A' ? row.gdp : 1,
    })),
  );
  const result = compileChart(
    {
      ...chart,
      data,
      annotations: [peakBand],
      encoding: { ...chart.encoding, row: { field: 'panel', type: 'nominal' } },
    },
    { width: 330, height: 820 },
  );
  const [a, b] = result.facet!.panels;
  const peak = a.marks
    .flatMap((m) => (m.type === 'line' ? m.points : []))
    .reduce((p, q) => (p.y < q.y ? p : q));
  const { bounds, label } = a.annotations[0];
  expect(label?.text).toBe('Peak');
  expect(bounds!.x).toBeGreaterThanOrEqual(peak.x + 6);
  expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(
    a.annotations[0].rect!.x + a.annotations[0].rect!.width,
  );
  const { label: clear, rect } = b.annotations[0];
  expect(clear!.x).toBeCloseTo(rect!.x + 6);
});
