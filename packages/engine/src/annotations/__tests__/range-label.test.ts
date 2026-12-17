/** Range label fitting on the published line chart and deliberately tight plots. */
import {
  type ChartSpec,
  estimateTextWidth,
  type RangeAnnotation,
} from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import fixtures from '../../../../../scripts/verification/inputs.json';
import { compileChart } from '../../compile';

const chart = fixtures.find((row) => row.id === 'change-over-time/line-series')!.spec as ChartSpec;
const range = chart.annotations![1] as RangeAnnotation;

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
          const layout = render({}, width, axisTick, dark);
          const fixed = render({ labelAnchor: 'top' }, width, axisTick, dark);
          const { bounds, label, rect } = layout.annotations[1];
          const peak = layout.marks
            .flatMap((m) => (m.type === 'line' ? m.points : []))
            .reduce((highest, p) => (p.y < highest.y ? p : highest));
          expect(peak.row).toMatchObject({ country: 'China', date: '2021-01-01', gdp: 8.4 });
          expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(peak.x - 6);
          expect(bounds!.x).toBeGreaterThanOrEqual(layout.area.x);
          expect(bounds!.x + bounds!.width).toBeGreaterThan(rect!.x);
          expect(label).toMatchObject({ text: 'Pandemic', y: rect!.y + 14, visible: true });
          expect(label!.x).toBeCloseTo(bounds!.x + bounds!.width / 2);
          expect(rect).toEqual(fixed.annotations[1].rect);
          expect(layout.annotations[0]).toEqual(fixed.annotations[0]);
          expect(layout.marks).toEqual(fixed.marks);
          if (width === 680) expect(layout.annotations[1]).toEqual(fixed.annotations[1]);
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
      x: rect!.x + rect!.width / 2 + (change.labelOffset?.dx ?? 0),
      y: rect!.y + 14 + (change.labelOffset?.dy ?? 0),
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
        { ...chart, annotations: [{ ...range, label: 'Pandémie' }] },
        {
          width: 320,
          height: 460,
          measureText: (text, size, weight) => ({
            width: text === 'Pandémie' ? width : estimateTextWidth(text, size, weight),
            height: size,
          }),
        },
      );
    const narrow = measured(30).annotations[0];
    const center = narrow.rect!.x + narrow.rect!.width / 2;
    // The coarse bucket crosses the word, but the segment itself is clear.
    expect(narrow.label).toMatchObject({ x: center, text: 'Pandémie' });
    const wide = measured(56);
    const china = wide.marks.find((m) => m.type === 'line' && m.points[0].row.country === 'China');
    if (china?.type !== 'line') throw new Error('Missing China series');
    const [start, peak] = china.points.slice(2, 4);
    const { bounds, label } = wide.annotations[0];
    const bottom = bounds!.y + bounds!.height + 3;
    const crossing = peak.x - ((peak.x - start.x) * (bottom - peak.y)) / (start.y - peak.y);
    expect(bounds!.width).toBe(56);
    expect(bounds!.x + bounds!.width).toBeCloseTo(crossing - 6, 10);
    expect(label).toMatchObject({ text: 'Pandémie', bounds });
  });

  it('slides to the right of an earlier peak when the plot has room', () => {
    const change = { label: 'COVID', x1: '2021-09-01', x2: '2022-06-01' };
    const { bounds, rect } = render(change).annotations[1];
    expect(bounds!.x).toBeGreaterThan(rect!.x + rect!.width / 2 - bounds!.width / 2);
    expect(bounds!.x).toBeLessThan(rect!.x + rect!.width / 2);
  });

  it('preserves the original placement when either slide would leave the band behind', () => {
    const change = { x1: '2020-09-01', x2: '2021-06-01' };
    expect(render(change).annotations[1]).toEqual(
      render({ ...change, labelAnchor: 'top' }).annotations[1],
    );
  });

  it('does not trade a collision with a peak for one with another label', () => {
    const neighbor: RangeAnnotation = { ...range, label: '2019', labelOffset: { dx: -50 } };
    const layout = compileChart(
      { ...chart, annotations: [range, neighbor] },
      { width: 320, height: 460 },
    );
    expect(layout.annotations[0].label).toEqual(
      render({ labelAnchor: 'top' }).annotations[1].label,
    );
    expect(layout.annotations[1].label).toEqual(render(neighbor).annotations[1].label);
  });

  it('retains the full label at its original position when no slide can fit', () => {
    const label = 'Intervalle '.repeat(10);
    const layout = render({ label });
    expect(layout.annotations[1].bounds!.width).toBeGreaterThan(layout.area.width);
    expect(layout.annotations[1]).toEqual(render({ label, labelAnchor: 'top' }).annotations[1]);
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
      annotations: [{ ...range, x1: '2020-02-01', x2: '2020-11-01' }],
      encoding: { ...chart.encoding, row: { field: 'panel', type: 'nominal' } },
    },
    { width: 330, height: 820 },
  );
  const [a, b] = result.facet!.panels;
  const peak = a.marks
    .flatMap((m) => (m.type === 'line' ? m.points : []))
    .reduce((p, q) => (p.y < q.y ? p : q));
  const { bounds, label } = a.annotations[0];
  expect(label?.text).toBe('Pandemic');
  expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(peak.x - 6);
  const { label: clear, rect } = b.annotations[0];
  expect(clear!.x).toBeCloseTo(rect!.x + rect!.width / 2);
});
