import { estimateTextWidth } from '@opendata-ai/openchart-core';
import { expect, it } from 'vitest';
import { compileChart } from '../../compile';

const data = Array.from({ length: 24 }, (_, index) => ({
  date: new Date(Date.UTC(2023, index, 1)).toISOString().slice(0, 10),
  value: 1234.5 + index,
}));
it.each(
  [330, 360, 680].flatMap((width) =>
    [12, 14].flatMap((tickCount) => [12, 14].map((fontSize) => ({ width, tickCount, fontSize }))),
  ),
)('fits German monthly ticks at $width px / $tickCount ticks / $fontSize px text', ({
  width,
  tickCount,
  fontSize,
}) => {
  const layout = compileChart(
    {
      mark: 'line',
      locale: 'de-DE',
      data,
      encoding: {
        x: { field: 'date', type: 'temporal', axis: { tickCount, format: '%b %Y' } },
        y: {
          field: 'value',
          type: 'quantitative',
          axis: { tickPosition: 'gutter', values: [1234.5], format: ',.1f' },
        },
      },
    },
    { width, height: 400, theme: { fonts: { sizes: { axisTick: fontSize } } } },
  );
  const ticks = layout.axes.x?.ticks ?? [];
  expect(ticks.map((t) => t.label)).toEqual(['Jan. 2023', 'Jan. 2024']);
  const spans = ticks.map((t) => ({
    left: t.position - estimateTextWidth(t.label, layout.axes.x?.tickLabelStyle.fontSize ?? 11) / 2,
    right:
      t.position + estimateTextWidth(t.label, layout.axes.x?.tickLabelStyle.fontSize ?? 11) / 2,
  }));
  expect(spans.slice(1).map((span, index) => span.left >= spans[index].right)).toEqual(
    spans.slice(1).map(() => true),
  );
});
it('plans its y gutter from the exact localized labels that are drawn', () => {
  const layout = compileChart(
    {
      mark: 'line',
      locale: 'de-DE',
      data,
      encoding: {
        x: { field: 'date', type: 'temporal' },
        y: {
          field: 'value',
          type: 'quantitative',
          axis: { tickPosition: 'gutter', values: [1234.5], format: ',.1f' },
        },
      },
    },
    {
      width: 680,
      height: 400,
      measureText: (text) => ({ width: text === '1.234,5' ? 140 : 20, height: 12 }),
    },
  );
  expect(layout.axes.y?.ticks.map((t) => t.label)).toEqual(['1.234,5']);
  expect(layout.area.x).toBe(140 + 27);
});

it('plans temporal y margins from German month names', () => {
  const layout = compileChart(
    {
      mark: 'point',
      locale: 'de-DE',
      data: [
        { value: 1, date: '2024-03-01' },
        { value: 2, date: '2024-04-01' },
      ],
      encoding: {
        x: { field: 'value', type: 'quantitative' },
        y: {
          field: 'date',
          type: 'temporal',
          axis: { tickPosition: 'gutter', values: ['2024-03-01'], format: '%B' },
        },
      },
    },
    {
      width: 680,
      height: 400,
      measureText: (text) => ({ width: text === 'März' ? 140 : 20, height: 12 }),
    },
  );
  expect(layout.axes.y?.ticks.map((t) => t.label)).toEqual(['März']);
  expect(layout.area.x).toBe(140 + 27);
});
