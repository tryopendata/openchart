/** Compiled annotation contracts shared by the chart, panel and mobile renderers. */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import { expect, it } from 'vitest';
import { compileChart } from '../../compile';

const scatter: ChartSpec = {
  mark: { type: 'point', size: 2 },
  data: [
    { x: 0, y: 0 },
    { x: 5, y: 5 },
    { x: 10, y: 10 },
  ],
  encoding: { x: { field: 'x', type: 'quantitative' }, y: { field: 'y', type: 'quantitative' } },
  annotations: [{ type: 'text', x: 5, y: 5, text: 'Halfway', anchor: 'right', offset: { dx: 30 } }],
};

it.each([
  false,
  true,
])('clears the scatter point with both the ring and the leader (faceted=%s)', (faceted) => {
  const layout = compileChart(
    faceted
      ? {
          ...scatter,
          data: ['A', 'B'].flatMap((group) => scatter.data.map((row) => ({ ...row, group }))),
          encoding: { ...scatter.encoding, facet: { field: 'group', type: 'nominal', columns: 2 } },
        }
      : scatter,
    { width: 880, height: 460 },
  );
  const plots = layout.facet?.panels ?? [layout];
  for (const plot of plots) {
    const { dot, label } = plot.annotations[0];
    const point = plot.marks.find((mark) => mark.type === 'point' && mark.data.x === 5);
    if (point?.type !== 'point') throw new Error('Expected the middle point');
    expect(dot).toMatchObject({ x: point.cx, y: point.cy, fill: '#ffffff', radius: 5.5 });
    const { to } = label!.connector!;
    expect(Math.hypot(point.cx - to.x, point.cy - to.y)).toBeCloseTo(
      5.5 + dot!.strokeWidth / 2 + 3,
    );
  }
});

it('retains the point and moves its numeral left at the right plot edge', () => {
  const layout = compileChart(
    {
      ...scatter,
      responsive: { compactAnnotationLimit: 0 },
      annotations: [
        { type: 'text', x: 10, y: 10, text: '**Peak** value' },
        { type: 'text', x: 5, y: 5, text: 'Middle' },
      ],
    },
    { width: 360, height: 440 },
  );
  for (const [i, dx] of [-15, 15].entries()) {
    const { dot, footnote, footnoteIndex } = layout.annotations[i];
    expect(footnoteIndex).toBe(i + 1);
    expect(footnote).toEqual({ x: dot!.x + dx, y: dot!.y - 9 });
  }
});

it('passes the hatch through without changing the authored fill or opacity', () => {
  const layout = compileChart(
    {
      ...scatter,
      annotations: [
        { type: 'range', x1: 2, x2: 5, fillPattern: 'hatch', fill: '#086592', opacity: 0.18 },
      ],
    },
    { width: 680, height: 400 },
  );
  expect(layout.annotations[0]).toMatchObject({
    fillPattern: 'hatch',
    fill: '#086592',
    opacity: 0.18,
  });
});
