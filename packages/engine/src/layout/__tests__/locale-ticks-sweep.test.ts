import { estimateTextWidth } from '@opendata-ai/openchart-core';
import { expect, it } from 'vitest';
import { compileChart } from '../../compile';

const data = Array.from({ length: 24 }, (_, index) => ({
  date: new Date(Date.UTC(2023, index, 1)).toISOString().slice(0, 10),
  value: 1234.5 + index,
}));
const monthly = Array.from({ length: 12 }, (_, index) => ({
  date: new Date(Date.UTC(2024, index + 2, 1)).toISOString().slice(0, 10),
  value: index,
}));
it.each(
  [330, 360, 680].flatMap((width) =>
    [12, 14].flatMap((tickCount) => [12, 14].map((fontSize) => ({ width, tickCount, fontSize }))),
  ),
)('fits localized monthly ticks at $width px / $tickCount ticks / $fontSize px text', ({
  width,
  tickCount,
  fontSize,
}) => {
  const chart = (locale: string) =>
    compileChart(
      {
        mark: 'line',
        watermark: false,
        locale,
        data: monthly,
        encoding: {
          x: {
            field: 'date',
            type: 'temporal',
            scale: { nice: false },
            axis: { tickCount, format: '%B %Y' },
          },
          y: { field: 'value', type: 'quantitative' },
        },
      },
      { width, height: 400, theme: { fonts: { sizes: { axisTick: fontSize } } } },
    );
  const de = chart('de-DE').axes.x?.ticks ?? [];
  const us = chart('en-US').axes.x?.ticks ?? [];
  const expectedDe =
    width === 680
      ? ['April 2024', 'Juli 2024', 'Oktober 2024', 'Januar 2025']
      : fontSize === 12
        ? ['April 2024', 'Oktober 2024', 'Januar 2025']
        : ['April 2024', 'Januar 2025'];
  const expectedUs =
    width === 680
      ? ['April 2024', 'July 2024', 'October 2024', 'January 2025']
      : width === 360 && fontSize === 12
        ? ['April 2024', 'October 2024', 'January 2025']
        : ['April 2024', 'January 2025'];
  expect(de.map((t) => t.label)).toEqual(expectedDe);
  expect(us.map((t) => t.label)).toEqual(expectedUs);
  if (width === 330 && fontSize === 12)
    expect(de.map((t) => t.value)).not.toEqual(us.map((t) => t.value));
  for (const ticks of [de, us]) {
    const spans = ticks.map((t) => ({
      left: t.position - estimateTextWidth(t.label, fontSize) / 2,
      right: t.position + estimateTextWidth(t.label, fontSize) / 2,
    }));
    expect(spans.slice(1).map((span, i) => span.left >= spans[i].right)).toEqual(
      spans.slice(1).map(() => true),
    );
  }
});
it.each([
  12, 14,
])('keeps a different localized tick set at 380px with 14px text and %s requested ticks', (tickCount) => {
  const chart = (locale: string) =>
    compileChart(
      {
        mark: 'line',
        watermark: false,
        locale,
        data: monthly,
        encoding: {
          x: {
            field: 'date',
            type: 'temporal',
            scale: { nice: false },
            axis: { tickCount, format: '%B %Y' },
          },
          y: { field: 'value', type: 'quantitative' },
        },
      },
      { width: 380, height: 400, theme: { fonts: { sizes: { axisTick: 14 } } } },
    );
  const de = chart('de-DE').axes.x?.ticks ?? [];
  const us = chart('en-US').axes.x?.ticks ?? [];
  expect(de.map((t) => t.label)).toEqual(['April 2024', 'Oktober 2024', 'Januar 2025']);
  expect(us.map((t) => t.label)).toEqual(['April 2024', 'January 2025']);
  expect(de.map((t) => t.value)).not.toEqual(us.map((t) => t.value));
  for (const ticks of [de, us])
    expect(
      ticks
        .slice(1)
        .map(
          (t, i) =>
            t.position - estimateTextWidth(t.label, 14) / 2 >=
            ticks[i].position + estimateTextWidth(ticks[i].label, 14) / 2,
        ),
    ).toEqual(ticks.slice(1).map(() => true));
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

it.each(
  [330, 360, 680].flatMap((width) =>
    [12, 14].flatMap((tickCount) => [12, 14].map((fontSize) => ({ width, tickCount, fontSize }))),
  ),
)('fits the original 24-month domain at $width px / $tickCount ticks / $fontSize px text', ({
  width,
  tickCount,
  fontSize,
}) => {
  const layout = compileChart(
    {
      mark: 'line',
      locale: 'de-DE',
      watermark: false,
      data: Array.from({ length: 24 }, (_, index) => ({
        date: new Date(Date.UTC(2024, index + 2, 1)).toISOString().slice(0, 10),
        value: index,
      })),
      encoding: {
        x: {
          field: 'date',
          type: 'temporal',
          scale: { nice: false },
          axis: { tickCount, format: '%B %Y' },
        },
        y: { field: 'value', type: 'quantitative' },
      },
    },
    { width, height: 400, theme: { fonts: { sizes: { axisTick: fontSize } } } },
  );
  const ticks = layout.axes.x?.ticks ?? [];
  expect(ticks.map((tick) => tick.label)).toEqual(['Januar 2025', 'Januar 2026']);
  expect(
    ticks
      .slice(1)
      .map(
        (tick, i) =>
          tick.position - estimateTextWidth(tick.label, fontSize) / 2 >=
          ticks[i].position + estimateTextWidth(ticks[i].label, fontSize) / 2,
      ),
  ).toEqual([true]);
});
