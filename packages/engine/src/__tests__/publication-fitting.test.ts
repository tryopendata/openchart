/**
 * Tick fitting on the promoted 13px default: continuous x labels lost at a
 * rounding edge come back when they fit, and faceted panels draw ticks at the
 * sizes the figure plan reserved room for.
 */
import type { ChartLayout, ChartSpec, ThemeConfig } from '@opendata-ai/openchart-core';
import { estimateTextWidth } from '@opendata-ai/openchart-core';
import { TICK_LABEL_OFFSET } from '@opendata-ai/openchart-core/internal';
import { describe, expect, it } from 'vitest';
import { compileChart, compileLayer } from '../compile';

const sizedTheme = (axisTick: number): ThemeConfig => ({ fonts: { sizes: { axisTick } } });
const TICK_THEMES: Array<[string, ThemeConfig | undefined, number]> = [
  ['default', undefined, 13],
  ['12px', sizedTheme(12), 12],
  ['14px', sizedTheme(14), 14],
];
const xLabels = (layout: ChartLayout) => layout.axes.x?.ticks.map((tick) => tick.label);

// The headless comparison/range-arrow demo: long y names widen the gutter at 13px.
const rangeArrow: ChartSpec = {
  mark: { type: 'range', style: 'arrow', colorByDirection: true },
  data: [
    { source: 'Coal', y2010: 44.8, y2024: 15 },
    { source: 'Natural gas', y2010: 23.9, y2024: 43.2 },
    { source: 'Nuclear', y2010: 19.6, y2024: 18.2 },
    { source: 'Wind', y2010: 2.3, y2024: 10.3 },
    { source: 'Hydro', y2010: 6.3, y2024: 5.6 },
    { source: 'Solar', y2010: 0.1, y2024: 6.9 },
  ],
  encoding: {
    y: { field: 'source', type: 'nominal', sort: { field: 'y2024', order: 'ascending' } },
    x: {
      field: 'y2010',
      type: 'quantitative',
      title: '2010',
      axis: { title: 'Share of US electricity generation (%)' },
    },
    x2: { field: 'y2024', type: 'quantitative', title: '2024' },
  },
  chrome: {
    title: "Coal's share fell from 45% to 15% as gas, wind and solar grew",
    subtitle: 'Share of US electricity generation by source, 2010 to 2024.',
  },
};

function withXAxis(axis: Record<string, unknown>): ChartSpec {
  const x = rangeArrow.encoding.x as Record<string, unknown>;
  return {
    ...rangeArrow,
    encoding: { ...rangeArrow.encoding, x: { ...x, axis: { ...(x.axis as object), ...axis } } },
  };
}

describe('continuous x ticks at a rounding edge of the target count', () => {
  it.each(TICK_THEMES)('recovers 10 and 30 at 680px with %s ticks', (_name, theme, size) => {
    for (const darkMode of ['off', 'force'] as const) {
      const layout = compileChart({ ...rangeArrow, theme }, { width: 680, height: 440, darkMode });
      expect(layout.axes.x?.tickLabelStyle.fontSize).toBe(size);
      expect(xLabels(layout)).toEqual(['0', '10', '20', '30', '40']);
    }
  });

  it.each(TICK_THEMES)('keeps narrow charts at three labels with %s ticks', (_name, theme) => {
    for (const width of [320, 330, 360, 600]) {
      const layout = compileChart({ ...rangeArrow, theme }, { width, height: 440 });
      expect(xLabels(layout)).toEqual(['0', '20', '40']);
    }
  });

  it('stops at the density’s label count on a wide chart', () => {
    // Step 5 would sit nearer the full density's spacing but needs ten labels.
    expect(xLabels(compileChart(rangeArrow, { width: 1000, height: 440 }))).toEqual([
      '0',
      '10',
      '20',
      '30',
      '40',
    ]);
  });

  it.each([100, 160])('recovers the labels at a %ipx height', (height) => {
    expect(xLabels(compileChart(rangeArrow, { width: 680, height }))).toEqual([
      '0',
      '10',
      '20',
      '30',
      '40',
    ]);
  });

  it('recovers the labels through a layer', () => {
    const { chrome, ...layerChild } = rangeArrow;
    const layout = compileLayer({ chrome, layer: [layerChild] }, { width: 680, height: 440 });
    expect(xLabels(layout)).toEqual(['0', '10', '20', '30', '40']);
  });

  it('keeps the sparser set when the denser labels would overlap', () => {
    const layout = compileChart(withXAxis({ labelSuffix: '% of all generation' }), {
      width: 680,
      height: 440,
    });
    expect(xLabels(layout)).toEqual([
      '0% of all generation',
      '20% of all generation',
      '40% of all generation',
    ]);
  });

  it('honors an authored tick count and explicit values', () => {
    const size = { width: 680, height: 440 };
    expect(xLabels(compileChart(withXAxis({ tickCount: 3 }), size))).toEqual(['0', '20', '40']);
    expect(xLabels(compileChart(withXAxis({ values: [0, 25, 50] }), size))).toEqual([
      '0',
      '25',
      '50',
    ]);
  });
});

/** Every left y tick label fits the gutter at its drawn size, so none is truncated. */
function expectYLabelsFitGutter(axis: NonNullable<ChartLayout['axes']['y']>) {
  const { fontSize, fontWeight } = axis.tickLabelStyle;
  for (const tick of axis.ticks) {
    expect(estimateTextWidth(tick.label, fontSize, fontWeight)).toBeLessThanOrEqual(
      axis.start.x - TICK_LABEL_OFFSET,
    );
  }
}

describe('faceted panels draw ticks at the plan’s fitted sizes', () => {
  const countries = ['Republic of North Macedonia', 'Chad'];
  const horizontalBars = (theme?: ThemeConfig): ChartSpec => ({
    mark: 'bar',
    data: ['2010', '2024'].flatMap((year) =>
      countries.map((country, index) => ({ country, year, value: 10 + index * 7 })),
    ),
    encoding: {
      y: { field: 'country', type: 'nominal' },
      x: { field: 'value', type: 'quantitative' },
      facet: { field: 'year', type: 'nominal' },
    },
    theme,
  });

  it('fits long y names to 12px at 360px, as the single chart does', () => {
    const faceted = compileChart(horizontalBars(), { width: 360, height: 400 });
    const single = compileChart(
      { ...horizontalBars(), encoding: { ...horizontalBars().encoding, facet: undefined } },
      { width: 360, height: 400 },
    );
    expect(single.axes.y?.tickLabelStyle.fontSize).toBe(12);
    for (const panel of faceted.facet!.panels) {
      expect(panel.axes.y?.tickLabelStyle.fontSize).toBe(12);
    }
    expectYLabelsFitGutter(faceted.facet!.panels[0].axes.y!);
  });

  it.each([
    [13, 360],
    [14, 680],
  ])('keeps an explicit %ipx size at %ipx', (axisTick, width) => {
    const layout = compileChart(horizontalBars(sizedTheme(axisTick)), { width, height: 400 });
    for (const panel of layout.facet!.panels) {
      expect(panel.axes.y?.tickLabelStyle.fontSize).toBe(axisTick);
      expect(panel.axes.x?.tickLabelStyle.fontSize).toBe(axisTick);
    }
    expectYLabelsFitGutter(layout.facet!.panels[0].axes.y!);
  });

  const regions = Array.from({ length: 16 }, (_, index) => `Region ${index + 1}`);
  const columns = (theme?: ThemeConfig, facet = true): ChartSpec => ({
    mark: 'bar',
    data: (facet ? ['2010', '2024'] : ['2010']).flatMap((year) =>
      regions.map((region, index) => ({ region, year, value: 10 + index })),
    ),
    encoding: {
      x: { field: 'region', type: 'nominal' },
      y: { field: 'value', type: 'quantitative' },
      ...(facet ? { facet: { field: 'year', type: 'nominal', columns: 1 } } : {}),
    },
    theme,
  });

  it('fits sixteen x names to 12px at 360px so every bar keeps its label', () => {
    const faceted = compileChart(columns(), { width: 360, height: 500 });
    const single = compileChart(columns(undefined, false), { width: 360, height: 500 });
    expect(single.axes.x?.tickLabelStyle.fontSize).toBe(12);
    // The stacked panels share x, so only the lower one draws tick labels.
    const [upper, lower] = faceted.facet!.panels;
    expect(upper.axes.x?.ticks).toEqual([]);
    expect(lower.axes.x?.tickLabelStyle.fontSize).toBe(12);
    expect(lower.axes.x?.ticks.map((tick) => tick.label)).toEqual(regions);
  });

  it('thins an explicit 13px x axis instead of shrinking it', () => {
    const layout = compileChart(columns(sizedTheme(13)), { width: 360, height: 500 });
    const lower = layout.facet!.panels.at(-1)!;
    expect(lower.axes.x?.tickLabelStyle.fontSize).toBe(13);
    expect(lower.axes.x?.ticks.map((tick) => tick.label)).toEqual(
      regions.filter((_, index) => index % 2 === 1),
    );
  });
});
