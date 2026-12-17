/** Heatmap scale order, signed observations, missing cells and explicit paint. */
import { expect, it } from 'vitest';
import { compileChart } from '../../../compile';
import { publicationTheme } from '../../../design/__tests__/publication-theme';

const data = [-1, 0, 1, null].map((value, index) => ({ value, column: 'ABCD'[index], row: 'Row' }));
const encoding = { x: { field: 'column', type: 'nominal' }, y: { field: 'row', type: 'nominal' } };
const frame = { width: 320, height: 380, theme: publicationTheme };

it.each([
  'light',
  'dark',
] as const)('keeps %s heatmap order, signed labels and missing gaps with authored opacity', (mode) => {
  const layout = compileChart(
    {
      mark: { type: 'rect', fillOpacity: 0.73 },
      data,
      encoding: { ...encoding, color: { field: 'value', type: 'quantitative' } },
    },
    { ...frame, darkMode: mode === 'dark' },
  );
  const cells = layout.marks.filter((m) => m.type === 'rect');
  expect(cells.map((cell) => [cell.aria?.label, cell.fillOpacity])).toEqual([
    ['A, Row, value: −1', 0.73],
    ['B, Row, value: 0', 0.73],
    ['C, Row, value: 1', 0.73],
  ]);
  expect(cells.map((cell) => cell.fill)).toEqual(
    mode === 'dark'
      ? ['rgb(212, 233, 245)', 'rgb(121, 167, 195)', 'rgb(29, 101, 145)']
      : ['rgb(226, 239, 245)', 'rgb(117, 154, 178)', 'rgb(8, 69, 110)'],
  );
  const ramp = publicationTheme.colors.sequential.blue;
  expect([layout.legend.colorStops?.[0].color, layout.legend.colorStops?.at(-1)?.color]).toEqual([
    ramp[0][mode],
    ramp[5][mode],
  ]);
});

it('respects constant cell fill, zero opacity and explicit outlines without a color encoding', () => {
  const mark = { type: 'rect', fill: '#f09122', opacity: 0, stroke: '#123456', strokeWidth: 2 };
  const layout = compileChart({ mark, data, encoding }, frame);
  expect(
    layout.marks
      .filter((m) => m.type === 'rect')
      .map((m) => [m.fill, m.fillOpacity, m.stroke, m.strokeWidth]),
  ).toEqual(data.map(() => ['#f09122', 0, '#123456', 2]));
});
