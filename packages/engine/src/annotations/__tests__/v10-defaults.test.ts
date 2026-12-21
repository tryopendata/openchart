/** Default annotation geometry in the published unemployment example. */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import { expect, it } from 'vitest';
import { compileChart } from '../../compile';

const rates = [
  5.5, 5.1, 4.6, 4.6, 5.8, 9.3, 9.6, 8.9, 8.1, 7.4, 6.2, 5.3, 4.9, 4.4, 3.9, 3.7, 8.1, 5.3, 3.6,
  3.6, 4,
];
const hero: ChartSpec = {
  mark: 'line',
  data: rates.map((rate, index) => ({ date: `${2004 + index}-01-01`, rate })),
  encoding: {
    x: { field: 'date', type: 'temporal' },
    y: { field: 'rate', type: 'quantitative', scale: { domain: [0, 12] } },
  },
  annotations: [
    { type: 'range', x1: '2007-12-01', x2: '2009-06-01', label: 'Great Recession' },
    { type: 'refline', y: 5.8, label: 'Average **5.8%**' },
    { type: 'refline', x: '2020-03-11', label: 'Pandemic declared' },
    {
      type: 'text',
      x: '2010-01-01',
      y: 9.6,
      text: '**9.6% in 2010,** the highest annual rate since 1983',
    },
  ],
};
const size = { width: 760, height: 440 };

it('aligns the peak callout with the first line and matches the series ink', () => {
  const { annotations, marks } = compileChart(hero, size);
  const note = annotations[3];
  const line = marks.find((mark) => mark.type === 'line')!;
  expect(note.dot).toMatchObject({
    radius: 4,
    fill: line.stroke,
    stroke: '#ffffff',
    strokeWidth: 2,
  });
  const label = note.label!;
  expect(label.lines).toHaveLength(2);
  const leader = label.connector!;
  expect(leader).toMatchObject({ style: 'straight', arrow: false });
  expect(leader.from.y).toBeCloseTo(leader.to.y, 0);
  expect(leader.from.y).toBeCloseTo(label.y - 0.35 * 13, 0);
});

it('sets the dotted average above the line end and extends the solid event into its row', () => {
  const { annotations, area } = compileChart(hero, size);
  const [, average, event] = annotations;
  expect(average).toMatchObject({
    strokeDasharray: '0.1 3.4',
    strokeLinecap: 'round',
    strokeWidth: 1.4,
  });
  expect(average.label!.connector).toBeUndefined();
  expect(average.label!.background).toBeUndefined();
  expect(average.bounds!.x + average.bounds!.width).toBeCloseTo(area.x + area.width);
  expect(average.label!.y).toBeCloseTo(average.line!.start.y - 6);
  expect(event.strokeDasharray).toBeUndefined();
  expect(event.bounds!.y).toBeLessThan(area.y);
  expect(event.bounds!.x).toBeCloseTo(event.line!.start.x + 6);
  expect(event.line!.start.y).toBeCloseTo(event.bounds!.y);
  expect(event.label!.connector).toBeUndefined();
});

it('uses neutral paint for the recession and aligns the narrow label with its left edge above the plot', () => {
  const {
    annotations: [band],
    area,
  } = compileChart(hero, size);
  expect(band).toMatchObject({ fill: '#09090b', opacity: 0.065 });
  expect(band.bounds!.x).toBeCloseTo(band.rect!.x);
  expect(band.bounds!.y + band.bounds!.height).toBeLessThanOrEqual(area.y);
  expect(band.label!.style).toMatchObject({ fontSize: 12, fontWeight: 500, textAnchor: 'start' });
});

it('counts the area and its outline as a single series even with a contrasting stroke', () => {
  const layout = compileChart(
    {
      ...hero,
      mark: { type: 'area', fill: '#c06300', stroke: '#494a53' },
      annotations: [hero.annotations![3]],
    },
    size,
  );
  const area = layout.marks.find((mark) => mark.type === 'area')!;
  expect(area.fill).toBe('#c06300');
  expect(layout.annotations[0].dot).toMatchObject({
    radius: 4,
    fill: area.fill,
    stroke: '#ffffff',
    strokeWidth: 2,
  });
});
