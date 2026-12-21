import type { ChartSpec, LayerSpec } from '@opendata-ai/openchart-core';
import { estimateTextWidth } from '@opendata-ai/openchart-core';
import { AXIS_TITLE_GAP, TICK_LABEL_OFFSET } from '@opendata-ai/openchart-core/internal';
import { describe, expect, it } from 'vitest';
import { compileLayer } from '../compile';
import { compileOpts, sharedData } from './compile-layer.test-support';

describe('compileLayer', () => {
  it('aligns independent axes when folded notes grow the figure late', () => {
    const leaf: ChartSpec = {
      mark: 'point',
      endpointLabels: false,
      data: [
        { x: 0, y: 0 },
        { x: 10, y: 10 },
      ],
      encoding: {
        x: { field: 'x', type: 'quantitative' },
        y: { field: 'y', type: 'quantitative' },
      },
    };
    const options = { width: 390, height: 400 };
    const layout = compileLayer(
      {
        layer: [leaf, leaf],
        responsive: { autoThin: true },
        resolve: { scale: { y: 'independent' } },
        annotations: [2, 3, 4, 5, 6, 7].map((x) => ({
          type: 'text' as const,
          id: `note-${x}`,
          x,
          y: x,
          text: `A long explanatory callout at ${x}`,
        })),
      } as LayerSpec,
      options,
    );
    expect(layout.chrome.footnotes?.length).toBeGreaterThan(0);
    expect(layout.dimensions.height).toBeCloseTo(options.height + layout.chrome.noteBandHeight!, 8);
    expect(layout.axes.y2!.ticks.map((tick) => tick.position)).toEqual(
      layout.axes.y!.ticks.map((tick) => tick.position),
    );
    const points = layout.marks.filter((mark) => mark.type === 'point');
    expect(points.slice(0, 2).map((point) => point.cy)).toEqual(
      points.slice(2).map((point) => point.cy),
    );
  });

  it('produces a y2 axis when resolve.scale.y is independent', () => {
    const spec: LayerSpec = {
      resolve: { scale: { y: 'independent' } },
      layer: [
        {
          mark: 'bar' as const,
          data: [
            { year: '2025', revenue: 10_000_000 },
            { year: '2026', revenue: 15_000_000 },
          ],
          encoding: {
            x: { field: 'year', type: 'ordinal' as const },
            y: { field: 'revenue', type: 'quantitative' as const, axis: { title: 'Revenue ($)' } },
          },
        },
        {
          mark: 'line' as const,
          data: [
            { year: '2025', enrollment: 30_000 },
            { year: '2026', enrollment: 40_000 },
          ],
          encoding: {
            x: { field: 'year', type: 'ordinal' as const },
            y: {
              field: 'enrollment',
              type: 'quantitative' as const,
              axis: { title: 'Enrollment' },
            },
          },
        },
      ],
    };

    const layout = compileLayer(spec, compileOpts);

    expect(layout.axes.y2).toBeDefined();
    expect(layout.axes.y2!.orient).toBe('right');
    expect(layout.axes.y).toBeDefined();
    expect(layout.axes.x).toBeDefined();
  });

  it.each([510, 680, 900])('reserves the untitled right tick labels at %i px', (width) => {
    const spec: LayerSpec = {
      resolve: { scale: { y: 'independent' } },
      layer: ['sales', 'target'].map((field) => ({
        mark: 'line' as const,
        data: sharedData,
        encoding: {
          x: { field: 'month', type: 'ordinal' as const },
          y: { field, type: 'quantitative' as const, axis: { format: ',' } },
        },
      })),
    };
    const glyphWidth = 9;
    const layout = compileLayer(spec, {
      width,
      height: 500,
      measureText: (text) => ({ width: text.length * glyphWidth, height: 12 }),
    });
    const axis = layout.axes.y2!;
    expect(axis.orient).toBe('right');
    expect(axis.titlePosition).toBeUndefined();
    const maxLabel = Math.max(...axis.ticks.map((tick) => tick.label.length * glyphWidth));
    const tickEdge = layout.area.x + layout.area.width + TICK_LABEL_OFFSET + maxLabel;
    // The untitled axis keeps the label estimator's 10px safety allowance.
    expect(width - tickEdge).toBeCloseTo(layout.theme.spacing.padding + 10);
  });

  it('positions y2 axis title on the right side of the chart', () => {
    const spec: LayerSpec = {
      resolve: { scale: { y: 'independent' } },
      layer: [
        {
          mark: 'bar' as const,
          data: [
            { year: '2025', revenue: 10_000_000 },
            { year: '2026', revenue: 15_000_000 },
          ],
          encoding: {
            x: { field: 'year', type: 'ordinal' as const },
            y: { field: 'revenue', type: 'quantitative' as const, axis: { title: 'Revenue ($)' } },
          },
        },
        {
          mark: 'line' as const,
          data: [
            { year: '2025', enrollment: 30_000 },
            { year: '2026', enrollment: 40_000 },
          ],
          encoding: {
            x: { field: 'year', type: 'ordinal' as const },
            y: {
              field: 'enrollment',
              type: 'quantitative' as const,
              axis: { title: 'Enrollment' },
            },
          },
        },
      ],
    };

    const layout = compileLayer(spec, compileOpts);
    const y1Title = layout.axes.y!.titlePosition;
    const y2Title = layout.axes.y2!.titlePosition;

    expect(y1Title).toBeDefined();
    expect(y2Title).toBeDefined();

    // y1 title should be left of chart area, y2 title should be right
    expect(y1Title!.x).toBeLessThan(layout.area.x);
    expect(y2Title!.x).toBeGreaterThan(layout.area.x + layout.area.width);

    // y2 title should rotate clockwise (90), y1 counter-clockwise (-90)
    expect(y1Title!.angle).toBe(-90);
    expect(y2Title!.angle).toBe(90);
  });

  it('right-axis title sits close to tick labels (no excessive gap)', () => {
    // Regression: v8.3.1 introduced a ~15px gap between right-axis tick labels
    // and the title. The visible gap should be ~AXIS_TITLE_GAP (3px).
    const spec: LayerSpec = {
      resolve: { scale: { y: 'independent' } },
      layer: [
        {
          mark: 'bar' as const,
          data: [
            { year: '2025', revenue: 10_000_000 },
            { year: '2026', revenue: 80_000_000 },
          ],
          encoding: {
            x: { field: 'year', type: 'ordinal' as const },
            y: { field: 'revenue', type: 'quantitative' as const, axis: { title: 'Revenue ($)' } },
          },
        },
        {
          mark: 'line' as const,
          data: [
            { year: '2025', dollars: 20_000_000 },
            { year: '2026', dollars: 80_000_000 },
          ],
          encoding: {
            x: { field: 'year', type: 'ordinal' as const },
            y: {
              field: 'dollars',
              type: 'quantitative' as const,
              axis: { title: 'Dollars raised', format: '$~s' },
            },
          },
        },
      ],
    };

    const layout = compileLayer(spec, compileOpts);
    const y2 = layout.axes.y2!;
    const chartRight = layout.area.x + layout.area.width;
    const titleX = y2.titlePosition!.x;
    const titleFontSize = y2.labelStyle.fontSize;
    const halfGlyph = Math.ceil(titleFontSize / 2);

    // Measure the widest right-axis tick label
    const maxTickWidth = y2.ticks.reduce((max, t) => {
      const w = estimateTextWidth(
        t.label,
        y2.tickLabelStyle.fontSize,
        y2.tickLabelStyle.fontWeight ?? 400,
      );
      return Math.max(max, w);
    }, 0);

    // The title center is at titleX from the left edge of the SVG.
    // The title's near edge (facing the ticks) is at titleX - halfGlyph.
    // The tick labels' far edge is at chartRight + TICK_LABEL_OFFSET + maxTickWidth.
    const titleNearEdge = titleX - halfGlyph;
    const tickFarEdge = chartRight + TICK_LABEL_OFFSET + maxTickWidth;
    const visibleGap = titleNearEdge - tickFarEdge;

    // Gap should be AXIS_TITLE_GAP (3px), with a small tolerance for rounding
    expect(visibleGap).toBeGreaterThanOrEqual(AXIS_TITLE_GAP - 1);
    expect(visibleGap).toBeLessThanOrEqual(AXIS_TITLE_GAP + 2);
  });

  it('tags layer-1 marks with yScale y2', () => {
    const spec: LayerSpec = {
      resolve: { scale: { y: 'independent' } },
      layer: [
        {
          mark: 'bar' as const,
          data: [{ year: '2025', revenue: 10_000_000 }],
          encoding: {
            x: { field: 'year', type: 'ordinal' as const },
            y: { field: 'revenue', type: 'quantitative' as const },
          },
        },
        {
          mark: 'line' as const,
          data: [{ year: '2025', enrollment: 30_000 }],
          encoding: {
            x: { field: 'year', type: 'ordinal' as const },
            y: { field: 'enrollment', type: 'quantitative' as const },
          },
        },
      ],
    };

    const layout = compileLayer(spec, compileOpts);
    // The bar stays on the left scale; the one-row line draws as an isolated point on y2.
    expect(
      layout.marks.map((mark) => [
        mark.type,
        'data' in mark ? mark.data : undefined,
        'yScale' in mark ? mark.yScale : undefined,
      ]),
    ).toEqual([
      ['rect', { year: '2025', revenue: 10_000_000 }, undefined],
      ['point', { year: '2025', enrollment: 30_000 }, 'y2'],
    ]);
  });

  it('strips gridlines from y2 axis', () => {
    const spec: LayerSpec = {
      resolve: { scale: { y: 'independent' } },
      layer: [
        {
          mark: 'bar' as const,
          data: [{ year: '2025', revenue: 10_000_000 }],
          encoding: {
            x: { field: 'year', type: 'ordinal' as const },
            y: { field: 'revenue', type: 'quantitative' as const },
          },
        },
        {
          mark: 'line' as const,
          data: [{ year: '2025', enrollment: 30_000 }],
          encoding: {
            x: { field: 'year', type: 'ordinal' as const },
            y: { field: 'enrollment', type: 'quantitative' as const },
          },
        },
      ],
    };

    const layout = compileLayer(spec, compileOpts);
    expect(layout.axes.y2!.gridlines).toEqual([]);
  });

  it('produces no y2 axis when resolve is absent', () => {
    const spec: LayerSpec = {
      layer: [
        {
          mark: 'bar' as const,
          data: [{ name: 'A', value: 10 }],
          encoding: {
            x: { field: 'value', type: 'quantitative' as const },
            y: { field: 'name', type: 'nominal' as const },
          },
        },
        {
          mark: 'bar' as const,
          data: [{ name: 'A', value: 20 }],
          encoding: {
            x: { field: 'value', type: 'quantitative' as const },
            y: { field: 'name', type: 'nominal' as const },
          },
        },
      ],
    };

    const layout = compileLayer(spec, compileOpts);
    expect(layout.axes.y2).toBeUndefined();
  });

  it('throws on >2 layers with independent y-scales', () => {
    const spec: LayerSpec = {
      resolve: { scale: { y: 'independent' } },
      layer: [
        {
          mark: 'bar' as const,
          data: [{ year: '2025', a: 10 }],
          encoding: {
            x: { field: 'year', type: 'ordinal' as const },
            y: { field: 'a', type: 'quantitative' as const },
          },
        },
        {
          mark: 'line' as const,
          data: [{ year: '2025', b: 20 }],
          encoding: {
            x: { field: 'year', type: 'ordinal' as const },
            y: { field: 'b', type: 'quantitative' as const },
          },
        },
        {
          mark: 'area' as const,
          data: [{ year: '2025', c: 30 }],
          encoding: {
            x: { field: 'year', type: 'ordinal' as const },
            y: { field: 'c', type: 'quantitative' as const },
          },
        },
      ],
    };

    expect(() => compileLayer(spec, compileOpts)).toThrow(/exactly two flattened leaves/);
  });

  it('shares one temporal x-domain across dual-axis layers with disjoint ranges', () => {
    // Regression guard: compileLayerIndependent unions the x-domain so both
    // layers render against ONE shared x-scale (see feat 70cf379). If a layer's
    // x-domain were derived only from its own rows, two series covering different
    // date ranges would each stretch to the full plot width and draw on top of
    // each other, with an x-axis labelled from only one layer — visually broken.
    //
    // Here layer A spans Jan–Feb and layer B spans Mar–Apr. On a shared domain
    // (Jan–Apr) A must sit in the LEFT half and B in the RIGHT half, strictly
    // separated. This is exactly the case a "skip x-union for continuous scales"
    // change breaks, so it must stay covered.
    const spec: LayerSpec = {
      resolve: { scale: { y: 'independent' } },
      layer: [
        {
          mark: 'line' as const,
          data: [
            { d: '2024-01-01', a: 10 },
            { d: '2024-02-01', a: 20 },
          ],
          encoding: {
            x: { field: 'd', type: 'temporal' as const },
            y: { field: 'a', type: 'quantitative' as const },
          },
        },
        {
          mark: 'line' as const,
          data: [
            { d: '2024-03-01', b: 5 },
            { d: '2024-04-01', b: 8 },
          ],
          encoding: {
            x: { field: 'd', type: 'temporal' as const },
            y: { field: 'b', type: 'quantitative' as const },
          },
        },
      ],
    };

    const layout = compileLayer(spec, compileOpts);
    const lines = layout.marks.filter((m) => m.type === 'line') as unknown as {
      points: { x: number }[];
    }[];
    expect(lines).toHaveLength(2);

    const areaMidX = layout.area.x + layout.area.width / 2;
    const layerAXs = lines[0].points.map((p) => p.x);
    const layerBXs = lines[1].points.map((p) => p.x);

    // Shared domain ⇒ Jan–Feb (layer A) sits left of centre, Mar–Apr (layer B)
    // sits right of centre, and the two ranges don't overlap.
    expect(Math.max(...layerAXs)).toBeLessThan(areaMidX);
    expect(Math.min(...layerBXs)).toBeGreaterThan(areaMidX);
    expect(Math.max(...layerAXs)).toBeLessThan(Math.min(...layerBXs));
  });

  it('keeps dual-axis lines continuous when the two layers have interleaved x-values', () => {
    // Regression guard for the "line drawn with gaps" bug. The shared x-domain
    // used to be achieved by injecting the OTHER layer's x-values as placeholder
    // rows with no y-field. Those became null-y points, which line compute treats
    // as line breaks — so two temporal series with interleaved dates each drew as
    // disconnected segments. The fix pins an explicit union domain instead of
    // touching mark data, so each series stays a single unbroken path.
    //
    // Layer A: Jan, Mar, May. Layer B: Feb, Apr, Jun. Sorted together the dates
    // interleave, which is exactly the arrangement that produced mid-line breaks.
    const spec: LayerSpec = {
      resolve: { scale: { y: 'independent' } },
      layer: [
        {
          mark: 'line' as const,
          data: [
            { d: '2024-01-01', a: 10 },
            { d: '2024-03-01', a: 20 },
            { d: '2024-05-01', a: 15 },
          ],
          encoding: {
            x: { field: 'd', type: 'temporal' as const },
            y: { field: 'a', type: 'quantitative' as const },
          },
        },
        {
          mark: 'line' as const,
          data: [
            { d: '2024-02-01', b: 5 },
            { d: '2024-04-01', b: 8 },
            { d: '2024-06-01', b: 6 },
          ],
          encoding: {
            x: { field: 'd', type: 'temporal' as const },
            y: { field: 'b', type: 'quantitative' as const },
          },
        },
      ],
    };

    const layout = compileLayer(spec, compileOpts);
    const lines = layout.marks.filter((m) => m.type === 'line') as unknown as {
      path: string;
      points: { x: number }[];
      data: unknown[];
    }[];
    expect(lines).toHaveLength(2);

    for (const line of lines) {
      // Exactly one `M` command ⇒ one unbroken subpath (no injected null breaks).
      expect((line.path.match(/M/g) ?? []).length).toBe(1);
      // No placeholder rows leaked into the mark: 3 real points per series.
      expect(line.points).toHaveLength(3);
      expect(line.data).toHaveLength(3);
    }
  });

  it('remaps a dual-axis line onto all bar band centres across a category union', () => {
    // The bar+line dual-axis path reads band centres for every category from the
    // bar layer's axis ticks. With the union pinned as an explicit discrete
    // domain on both leaves, the band scale must still enumerate categories from
    // BOTH layers so the line's points remap onto real centres.
    const spec: LayerSpec = {
      resolve: { scale: { y: 'independent' } },
      layer: [
        {
          mark: 'bar' as const,
          data: [
            { yr: '2024', bars: 100 },
            { yr: '2025', bars: 120 },
          ],
          encoding: {
            x: { field: 'yr', type: 'ordinal' as const },
            y: { field: 'bars', type: 'quantitative' as const },
          },
        },
        {
          mark: 'line' as const,
          data: [
            { yr: '2025', ln: 3 },
            { yr: '2026', ln: 5 },
          ],
          encoding: {
            x: { field: 'yr', type: 'ordinal' as const },
            y: { field: 'ln', type: 'quantitative' as const },
          },
        },
      ],
    };

    const layout = compileLayer(spec, compileOpts);

    // The x-axis enumerates the ordered union of both layers' categories.
    const tickLabels = (layout.axes.x?.ticks ?? []).map((t) => String(t.label));
    expect(tickLabels).toEqual(['2024', '2025', '2026']);

    const line = layout.marks.find((m) => m.type === 'line') as unknown as {
      points: { x: number }[];
    };
    expect(line).toBeDefined();
    // Every line point remapped to a finite band centre inside the plot area.
    for (const p of line.points) {
      expect(Number.isFinite(p.x)).toBe(true);
      expect(p.x).toBeGreaterThanOrEqual(layout.area.x);
      expect(p.x).toBeLessThanOrEqual(layout.area.x + layout.area.width);
    }
  });
});
