import { expect, it } from 'vitest';
import { compileTarget } from '../target';
import { context, north, value, zoom } from './rates';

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
    c.base.drawMarks.find((m) => m.type === 'line' && m.seriesKey === 'North')?.stroke,
  );
});
