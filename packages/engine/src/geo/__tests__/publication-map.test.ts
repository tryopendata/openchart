/** Negative, zero and missing-region cues in the published key and projected features. */
import { contrastRatio } from '@opendata-ai/openchart-core';
import { expect, it } from 'vitest';
import { compileGeoMap } from '../../compile';
import { publicationTheme } from '../../design/__tests__/publication-theme';
import { colorRegions, MAP_OPTIONS } from './fixtures/color-regions';

it.each([
  'light',
  'dark',
] as const)('separates missing %s regions from zero with a keyed hatch on compact maps', (mode) => {
  const spec = colorRegions({ range: undefined }, [-1, 0, null]);
  const options = { width: 320, height: 420, darkMode: mode === 'dark', theme: publicationTheme };
  const layout = compileGeoMap(spec, options);
  const [negative, zero, hole] = ['FR', 'DE', 'PL'].map(
    (id) => layout.features.find((f) => f.id === id)!,
  );
  expect([negative.pattern, zero.pattern, hole.noData]).toEqual([undefined, undefined, true]);
  expect(negative.fill).not.toBe(zero.fill);
  expect(hole.pattern?.type).toBe('diagonal');
  expect(layout.continuousLegend?.noData?.pattern).toEqual(hole.pattern);
  expect(contrastRatio(hole.pattern!.line, hole.pattern!.base)).toBeGreaterThanOrEqual(3);
  const explicit = compileGeoMap(
    { ...spec, theme: { colors: { mapNoDataFill: '#eee', mapNoDataHatch: '#ccc' } } },
    options,
  );
  expect(explicit.continuousLegend?.noData?.pattern).toEqual({
    type: 'diagonal',
    base: '#eee',
    line: '#ccc',
  });
});

it('qualifies the zero label on a mid-tone diverging class', () => {
  const spec = colorRegions({ scheme: 'redBlue', range: undefined }, [-10, 0, 10]);
  const layout = compileGeoMap(spec, {
    ...MAP_OPTIONS,
    theme: {
      colors: {
        diverging: {
          redBlue: ['#921200', '#ad3d00', '#c15100', '#999999', '#50aaff', '#4088aa', '#001199'],
        },
      },
    },
  });
  const midpoint = layout.continuousLegend?.textRows?.find((row) => row.role === 'midpoint');
  expect(midpoint?.text).toBe('0');
  expect(contrastRatio(midpoint!.style.fill, '#999999')).toBeGreaterThanOrEqual(4.5);
});
