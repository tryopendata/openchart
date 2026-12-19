import type { ChartLayout, ChartSpec, Encoding } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { compileChart } from '../compile';

// Six countries by three sources: two rows of three panels at 800px.
const countries = ['A', 'B', 'C', 'D', 'E', 'F'];
const rows = (keys = countries) =>
  keys.flatMap((country, i) =>
    ['Coal', 'Gas', 'Nuclear'].map((source, j) => ({
      country,
      source,
      share: 10 + ((i * 7 + j * 13) % 60),
    })),
  );
const bars = (encoding: Partial<Encoding>, extra: Partial<ChartSpec> = {}): ChartSpec => ({
  mark: 'bar',
  data: rows(),
  encoding: {
    y: { field: 'source', type: 'nominal' },
    x: { field: 'share', type: 'quantitative', axis: { title: 'Share' } },
    ...encoding,
  },
  ...extra,
});
const rowTops = (layout: ChartLayout) =>
  [...new Set(layout.facet!.panels.map((p) => Math.round(p.area.y)))].length;
const labelled = (layout: ChartLayout) =>
  layout.facet!.panels.map(
    (p) => (p.axes.x?.ticks.some((t) => t.label) ?? false) && !!p.axes.x?.label,
  );

describe('column facet layout', () => {
  it('caps panels per row at the authored columns', () => {
    const column = (columns?: number) =>
      compileChart(
        bars({ column: { field: 'country', type: 'nominal', ...(columns ? { columns } : {}) } }),
        { width: 800, height: 600 },
      ).facet!;
    expect(column(2).columns).toBe(2);
    expect(column(3).columns).toBe(3);
    // Unset, it asks for one row and wraps only to keep panels at their minimum width.
    expect(column().columns).toBe(3);
    expect(
      compileChart(bars({ column: { field: 'country', type: 'nominal' } }), {
        width: 1600,
        height: 600,
      }).facet!.columns,
    ).toBe(6);
  });
});

describe('shared x axes in a facet grid', () => {
  const facet = (keys: string[], extra: Partial<Encoding> = {}) =>
    compileChart(
      {
        ...bars({ facet: { field: 'country', type: 'nominal', columns: 3 }, ...extra }),
        data: rows(keys),
      },
      { width: 800, height: 600 },
    );

  it('labels only the lowest panel in each column', () => {
    expect(labelled(facet(countries))).toEqual([false, false, false, true, true, true]);
  });

  it('keeps the axis on a panel above an empty slot in a ragged last row', () => {
    expect(labelled(facet(countries.slice(0, 5)))).toEqual([false, false, true, true, true]);
  });

  it('keeps every axis when x is independent', () => {
    const layout = compileChart(
      {
        ...bars({ facet: { field: 'country', type: 'nominal', columns: 3 } }),
        resolve: { scale: { x: 'independent' } },
      },
      { width: 800, height: 600 },
    );
    expect(labelled(layout)).toEqual([true, true, true, true, true, true]);
  });

  it('gives an unlabelled row no axis band', () => {
    const [a, , , d] = facet(countries).facet!.panels;
    // Row stride is header (20) + plot + gap (12): the 50px axis band is gone.
    expect(d.area.y - (a.area.y + a.area.height)).toBeCloseTo(32);
  });
});

describe('facet grid height', () => {
  const tall = (axis?: false) =>
    compileChart(
      bars(
        {
          x: { field: 'share', type: 'quantitative', ...(axis === false ? { axis: false } : {}) },
          facet: { field: 'country', type: 'nominal', columns: 2 },
        },
        { chromeLayout: 'grow', chrome: { title: 'Tall grid', source: 'Source: test' } },
      ),
      { width: 375, height: 400 },
    );

  it('grows a short grid to exactly the panel minimum, whether or not x is drawn', () => {
    const shown = tall();
    const hidden = tall(false);
    expect(rowTops(shown)).toBe(6);
    for (const layout of [shown, hidden])
      for (const panel of layout.facet!.panels) expect(panel.area.height).toBeCloseTo(100);
    // The only axis band is the bottom row's, so hiding x saves exactly that.
    const extent = shown.facet!.panels.at(-1)!.axes.x!.extent;
    expect(shown.dimensions.height - hidden.dimensions.height).toBeCloseTo(extent);
  });

  it('leaves the same gap above the source line as a single chart', () => {
    const gap = (faceted: boolean) => {
      const layout = compileChart(
        {
          ...bars(
            {
              x: { field: 'share', type: 'quantitative' },
              ...(faceted ? { facet: { field: 'country', type: 'nominal', columns: 3 } } : {}),
            },
            { chromeLayout: 'grow', chrome: { title: 'Footer gap', source: 'Source: test' } },
          ),
          data: faceted ? rows() : rows(['A']),
        },
        { width: 800, height: 400 },
      );
      const plotBottom = faceted
        ? Math.max(
            ...layout.facet!.panels.map((p) => p.area.y + p.area.height + (p.axes.x?.extent ?? 0)),
          )
        : layout.area.y + layout.area.height + (layout.axes.x?.extent ?? 0);
      return {
        gap: layout.dimensions.height - layout.chrome.bottomHeight - plotBottom,
        // The renderer draws source and attribution from this anchor (renderChrome,
        // renderBrand), so it must clear the bottom row's axis.
        anchor: (layout.chrome.bottomAnchorY ?? layout.area.y + layout.area.height) - plotBottom,
      };
    };
    expect(gap(true).gap).toBeCloseTo(gap(false).gap);
    expect(gap(true).anchor).toBeCloseTo(0);
    expect(gap(false).anchor).toBeCloseTo(0);
  });
});
