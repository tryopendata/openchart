import type { EncodingChannel } from '@opendata-ai/openchart-core';
import { resolveTheme } from '@opendata-ai/openchart-core';
import { expect, it } from 'vitest';
import { buildSizeScale } from '../../compile/size-scale';
import { computeLineSizeLegendContent } from '../line-size';

it('measures the title and rows with relative coordinates and localized labels', () => {
  const channel: EncodingChannel = {
    field: 'trips',
    type: 'quantitative',
    format: '.1f',
    scale: { domain: [0, 10], range: [2, 22] },
  };
  const scale = buildSizeScale(channel, [{ trips: 5 }], { curve: 'linear', range: [1, 7] })!;
  const theme = resolveTheme({ fonts: { sizes: { small: 10 } } });
  const key = computeLineSizeLegendContent(scale, channel, theme, {
    locale: 'de-DE',
    fields: { trips: { label: 'Annual trips' } },
    measureText: (text) => ({ width: text.length * 8, height: 16 }),
  });
  expect(key).toEqual({
    title: 'Annual trips',
    titleY: 10,
    titleStyle: {
      fontFamily: theme.fonts.family,
      fontSize: 10,
      fontWeight: theme.fonts.weights.medium,
      fill: theme.colors.neutral.secondary,
      lineHeight: 1.3,
    },
    labelStyle: {
      fontFamily: theme.fonts.family,
      fontSize: 10,
      fontWeight: theme.fonts.weights.normal,
      fill: theme.colors.neutral.secondary,
      lineHeight: 1.2,
      fontVariant: 'tabular-nums',
    },
    width: 96,
    height: 86,
    samples: [
      { value: 0, label: '0,0', strokeWidth: 2, x1: 0, x2: 28, y: 28, labelX: 36, labelY: 31.5 },
      { value: 5, label: '5,0', strokeWidth: 12, x1: 0, x2: 28, y: 48, labelX: 36, labelY: 51.5 },
      { value: 10, label: '10,0', strokeWidth: 22, x1: 0, x2: 28, y: 71, labelX: 36, labelY: 74.5 },
    ],
  });
});
