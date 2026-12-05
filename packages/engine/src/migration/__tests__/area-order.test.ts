import { expect, it } from 'vitest';
import { compileChart } from '../../compile';
import { migrateSpecV8 } from '../v8';

it('preserves the v8 area stack order when migrating an authored order channel', () => {
  const source = {
    mark: 'area',
    data: [
      { x: 1, y: 2, series: 'B' },
      { x: 1, y: 3, series: 'A' },
      { x: 2, y: 3, series: 'B' },
      { x: 2, y: 4, series: 'A' },
    ],
    encoding: {
      x: { field: 'x', type: 'quantitative' },
      y: { field: 'y', type: 'quantitative' },
      color: { field: 'series', type: 'nominal' },
      order: { field: 'series' },
    },
  };
  // v8 ignored order. Honoring the old channel would reorder the migrated stack.
  const { spec } = migrateSpecV8(source, { styling: 'v9' });
  expect(spec.encoding).not.toHaveProperty('order');
  const { marks } = compileChart(spec, { width: 680, height: 400 });
  expect(marks.flatMap((mark) => (mark.type === 'area' ? [mark.seriesKey] : []))).toEqual([
    'B',
    'A',
  ]);
});
