/** Series identity across foreground strokes, keys and endpoint markers. */
import { checkPaletteDistinguishability, contrastRatio } from '@opendata-ai/openchart-core';
import { expect, it } from 'vitest';
import { compileChart } from '../../../compile';
import { publicationTheme } from '../../../design/__tests__/publication-theme';

const series = ['A', 'B', 'C', 'D', 'E', 'F'];
const lines = {
  mark: 'line',
  data: series.flatMap((key, index) =>
    ['Jan', 'Feb'].map((month) => ({ key, month, value: index - 2 })),
  ),
  encoding: {
    x: { field: 'month', type: 'ordinal' },
    y: { field: 'value', type: 'quantitative' },
    color: { field: 'key', type: 'nominal' },
    strokeDash: { field: 'key', type: 'nominal' },
  },
  legend: { show: true },
};
const frame = { width: 680, height: 420, theme: publicationTheme };

it.each([
  'light',
  'dark',
] as const)('preserves six distinct %s strokes, dashes and ordered keys', (mode) => {
  const layout = compileChart(lines, { ...frame, darkMode: mode === 'dark' });
  const strokes = layout.marks.filter((m) => m.type === 'line');
  const palette = publicationTheme.colors.categorical.map((pair) => pair[mode]);
  expect(strokes.map((m) => [m.seriesKey, m.stroke, m.strokeDasharray])).toEqual(
    series.map((key, i) => [
      key,
      palette[i],
      [undefined, '6 4', '2 3', '8 4 2 4', '4 4', '1 3'][i],
    ]),
  );
  expect(layout.legend.entries.map((entry) => [entry.label, entry.color])).toEqual(
    series.map((key, i) => [key, palette[i]]),
  );
  for (const deficiency of ['protanopia', 'deuteranopia', 'tritanopia'] as const) {
    expect(
      checkPaletteDistinguishability(
        strokes.map((m) => m.stroke),
        deficiency,
      ),
    ).toBe(true);
  }
  for (const stroke of strokes)
    expect(
      contrastRatio(stroke.stroke, layout.theme.colors.neutral.surface),
    ).toBeGreaterThanOrEqual(3);
});

it('retains explicit faint ranges, alpha and zero emphasis without weakening bright-palette adaptation', () => {
  const range = ['#06b6d4', 'rgba(255, 160, 0, 0.3)'];
  const input = { ...lines, data: lines.data.slice(0, 4), seriesStyles: { A: { opacity: 0 } } };
  const pinned = compileChart(
    {
      ...input,
      encoding: { ...lines.encoding, color: { ...lines.encoding.color, scale: { range } } },
    },
    frame,
  );
  expect(pinned.marks.filter((m) => m.type === 'line').map((m) => [m.stroke, m.opacity])).toEqual([
    [range[0], 0],
    [range[1], undefined],
  ]);
  const themed = compileChart(input, { ...frame, theme: { colors: range } });
  const strokes = themed.marks.filter((m) => m.type === 'line');
  expect(contrastRatio(strokes[0].stroke, '#fff')).toBeGreaterThanOrEqual(3);
  expect(strokes[1].stroke).toBe(range[1]);
});

it('keeps an authored line stroke and opacity under a series-specific override', () => {
  const layout = compileChart(
    {
      ...lines,
      mark: { type: 'line', stroke: '#ffc344', opacity: 0.4 },
      seriesStyles: { A: { opacity: 0 } },
    },
    frame,
  );
  expect(layout.marks.filter((m) => m.type === 'line').map((m) => [m.stroke, m.opacity])).toEqual(
    series.map((key) => ['#ffc344', key === 'A' ? 0 : 0.4]),
  );
});
