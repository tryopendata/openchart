/** Visible state codes and numeric ink over sequential and categorical tiles. */
import { contrastRatio, isOpaqueColor } from '@opendata-ai/openchart-core';
import { interpolateRgb } from 'd3-interpolate';
import { expect, it } from 'vitest';
import { compileTileMap } from '../../compile';
import { publicationTheme } from '../../design/__tests__/publication-theme';

const frame = { width: 320, height: 520, theme: publicationTheme };
const values = { type: 'tilemap', data: { CA: -1, TX: 0, NY: 1 } };

it.each([
  'light',
  'dark',
] as const)('qualifies %s code and value ink over the rendered ramp, including absent states', (mode) => {
  for (const width of [320, 330, 360, 680]) {
    const layout = compileTileMap(values, { ...frame, width, darkMode: mode === 'dark' });
    const surface = layout.theme.colors.neutral.surface;
    expect([
      layout.gradientLegend?.minLabel,
      layout.gradientLegend?.maxLabel,
      layout.gradientLegend?.noData?.label,
    ]).toEqual(['−1', '1', 'No data']);
    expect(
      layout.tiles.filter((t) => t.hasData).map((t) => [t.label.text, t.formattedValue]),
    ).toEqual([
      ['NY', '1'],
      ['CA', '−1'],
      ['TX', '0'],
    ]);
    for (const tile of layout.tiles) {
      const paint = interpolateRgb(surface, tile.fill)(tile.fillOpacity);
      expect(contrastRatio(tile.label.style.fill, paint)).toBeGreaterThanOrEqual(4.5);
      if (!tile.hasData) expect(contrastRatio(tile.stroke, paint)).toBeGreaterThanOrEqual(3);
      expect(tile.valueLabel.visible).toBe(tile.size >= 24);
      if (tile.valueLabel.visible) {
        expect(tile.valueLabel.text).toBe(tile.formattedValue);
        expect(isOpaqueColor(tile.valueLabel.style.fill)).toBe(true);
        expect(contrastRatio(tile.valueLabel.style.fill, paint)).toBeGreaterThanOrEqual(4.5);
      }
    }
  }
});

it('fits compact codes using measured semibold text with tracking and keeps the prior size on overflow', () => {
  const sizes = (width: number, height: number, advance: number) => {
    const layout = compileTileMap(values, {
      ...frame,
      width,
      height,
      measureText: (text, size, weight, family, _variant, tracking) => ({
        width:
          text !== 'CA'
            ? 12
            : weight === 600 && family?.includes('Inter') && tracking === 0.22
              ? advance
              : 100,
        height: size,
      }),
    });
    const tile = layout.tiles.find((t) => t.stateCode === 'CA')!;
    return [tile.size, tile.label.style.fontSize, tile.label.x - tile.x, tile.label.y - tile.y];
  };
  expect(sizes(320, 520, 19)).toEqual([20, 11, 10, 10]);
  expect(sizes(320, 520, 19.01)).toEqual([21, 11, 10.5, 10.5]);
  expect(sizes(320, 520, 20.01)).toEqual([20, 10, 10, 10]);
  expect(sizes(330, 520, 20)).toEqual([21, 11, 10.5, 10.5]);
});

it('follows the mode palette in legend order, leaving named colors and their alpha untouched', () => {
  const layout = compileTileMap(
    { type: 'tilemap', data: { CA: 'east', TX: 'west' }, colors: { east: 'rgba(0, 0, 0, 0.1)' } },
    frame,
  );
  const tiles = layout.tiles.filter((tile) => tile.hasData);
  expect(tiles.map((tile) => [tile.label.text, tile.fill])).toEqual([
    ['CA', 'rgba(0, 0, 0, 0.1)'],
    ['TX', '#9b6d1d'],
  ]);
  expect(contrastRatio(tiles[0].label.style.fill, '#e6e6e6')).toBeGreaterThanOrEqual(4.5);
  expect(layout.categoricalLegend?.entries.map((entry) => [entry.label, entry.color])).toEqual([
    ['East', 'rgba(0, 0, 0, 0.1)'],
    ['West', '#9b6d1d'],
  ]);
  const dark = compileTileMap(
    { type: 'tilemap', data: { CA: 'east', TX: 'west' } },
    { ...frame, darkMode: true },
  );
  expect(dark.categoricalLegend?.entries.map((entry) => entry.color)).toEqual([
    '#75c2f2',
    '#fecf7e',
  ]);
});

it('qualifies mid-tone tile values when both white and near-black fall short', () => {
  const shades = { type: 'tilemap', data: { CA: 2.3, TX: 4.3, ME: 3.3, NY: 5.7 } };
  for (const darkMode of [false, true]) {
    const layout = compileTileMap(shades, { ...frame, width: 680, darkMode });
    const tiles = layout.tiles.filter((t) => t.hasData);
    for (const tile of tiles) {
      const surface = interpolateRgb(
        layout.theme.colors.neutral.surface,
        tile.fill,
      )(tile.fillOpacity);
      expect(contrastRatio(tile.label.style.fill, surface)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(tile.valueLabel.style.fill, surface)).toBeGreaterThanOrEqual(4.5);
    }
  }
});

it('uses the measured grid for both tile modes across short frames, retaining the cramped fit', () => {
  for (const width of [320, 330, 360, 680])
    for (const height of [99, 100, 150, 199, 200, 520])
      for (const axisTick of [12, 14]) {
        for (const spec of [values, { type: 'tilemap', data: { CA: 'a', TX: 'b' } }]) {
          const layout = compileTileMap(spec, {
            width,
            height,
            theme: { fonts: { sizes: { axisTick } } },
          });
          const tile = layout.tiles.find((t) => t.stateCode === 'CA')!;
          expect(tile.label.text).toBe('CA');
          expect(tile.label.x).toBeCloseTo(tile.x + tile.size / 2);
          if (height === 520) expect(tile.label.style.fontSize).toBeGreaterThanOrEqual(11);
          if (tile.size < 14) expect(tile.label.style.fontSize).toBe(7);
        }
      }
});

it('keeps the first tile below the subtitle when compact margins widen the grid', () => {
  const chrome = {
    title: 'Quarterly employment',
    subtitle: 'Change by state, in percentage points',
  };
  for (const width of [320, 330, 360, 680]) {
    for (const input of [values, { type: 'tilemap', data: { CA: 'a', TX: 'b' } }]) {
      for (const chromeLayout of ['subtract', 'grow']) {
        const layout = compileTileMap({ ...input, chrome, chromeLayout }, { ...frame, width });
        const top = layout.theme.spacing.padding + layout.chrome.topHeight;
        expect(layout.chrome.subtitle?.text).toBe(chrome.subtitle);
        expect(layout.area.y).toBe(top);
        expect(Math.min(...layout.tiles.map((tile) => tile.y))).toBe(top);
      }
    }
  }
});
