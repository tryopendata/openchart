import type { EndpointLabelEntry, MeasureTextFn } from '@opendata-ai/openchart-core';
import { resolveTheme } from '@opendata-ai/openchart-core';
import { expect, it } from 'vitest';
import { buildSeriesSummary } from '../budget';

it('keeps a series summary on one line when its proportional figures fit', () => {
  const theme = resolveTheme();
  const endpoint: EndpointLabelEntry = {
    seriesKey: 'Station 11',
    labelLines: ['Station 11'],
    value: '-11',
    color: '#000',
    dataY: 20,
    labelY: 20,
    showLeader: false,
  };
  const measure: MeasureTextFn = (text, size, _weight, _family, variant) => ({
    width: Array.from(text).reduce(
      (width, char) => width + (variant === 'normal' && char === '1' ? 2 : 6),
      0,
    ),
    height: size,
  });
  expect(buildSeriesSummary([endpoint], 86 + 2 * theme.spacing.padding, theme, measure)).toEqual([
    {
      key: 'Station 11',
      text: 'Station 11 · -11',
      lines: ['Station 11 · -11'],
      color: '#000',
    },
  ]);
});
