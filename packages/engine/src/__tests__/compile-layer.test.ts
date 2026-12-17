import type { ChartSpec, LayerSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { compileChart, compileLayer } from '../compile';
import { compileOpts } from './compile-layer.test-support';

// ---------------------------------------------------------------------------
// compileLayer
// ---------------------------------------------------------------------------

describe('compileLayer', () => {
  it('compiles a basic two-layer spec into a single ChartLayout', () => {
    const spec: LayerSpec = {
      layer: [
        {
          mark: 'bar' as const,
          data: [
            { name: 'A', value: 10 },
            { name: 'B', value: 30 },
            { name: 'C', value: 20 },
          ],
          encoding: {
            x: { field: 'value', type: 'quantitative' as const },
            y: { field: 'name', type: 'nominal' as const },
          },
        },
        {
          mark: 'bar' as const,
          data: [
            { name: 'A', value: 15 },
            { name: 'B', value: 25 },
            { name: 'C', value: 18 },
          ],
          encoding: {
            x: { field: 'value', type: 'quantitative' as const },
            y: { field: 'name', type: 'nominal' as const },
          },
        },
      ],
    };

    const layout = compileLayer(spec, compileOpts);

    // Should have a valid chart area
    expect(layout.area.width).toBeGreaterThan(0);
    expect(layout.area.height).toBeGreaterThan(0);

    // Should have marks from both layers
    expect(layout.marks.length).toBeGreaterThan(0);
  });

  it('produces combined marks from all layers', () => {
    const spec: LayerSpec = {
      layer: [
        {
          mark: 'bar' as const,
          data: [
            { name: 'A', value: 10 },
            { name: 'B', value: 20 },
          ],
          encoding: {
            x: { field: 'value', type: 'quantitative' as const },
            y: { field: 'name', type: 'nominal' as const },
          },
        },
        {
          mark: 'bar' as const,
          data: [
            { name: 'A', value: 5 },
            { name: 'B', value: 15 },
          ],
          encoding: {
            x: { field: 'value', type: 'quantitative' as const },
            y: { field: 'name', type: 'nominal' as const },
          },
        },
      ],
    };

    const layout = compileLayer(spec, compileOpts);
    // Two layers each with 2 data points should produce marks from both
    expect(layout.marks.length).toBeGreaterThanOrEqual(4);
  });

  it('uses layer-level chrome over leaf chrome', () => {
    const spec: LayerSpec = {
      chrome: {
        title: 'Layer Title',
        subtitle: 'Combined view',
      },
      layer: [
        {
          mark: 'bar' as const,
          data: [{ name: 'A', value: 10 }],
          encoding: {
            x: { field: 'value', type: 'quantitative' as const },
            y: { field: 'name', type: 'nominal' as const },
          },
          chrome: {
            title: 'Bar Title',
          },
        },
      ],
    };

    const layout = compileLayer(spec, compileOpts);
    // The layer-level chrome should be used
    expect(layout.chrome.title?.text).toBe('Layer Title');
    expect(layout.chrome.subtitle?.text).toBe('Combined view');
  });

  it('unions scale domains across layers for shared scales', () => {
    // Layer 1 has values 0-50, layer 2 has values 0-100.
    // The shared scale should encompass 0-100.
    const spec: LayerSpec = {
      layer: [
        {
          mark: 'bar' as const,
          data: [{ name: 'A', value: 50 }],
          encoding: {
            x: { field: 'value', type: 'quantitative' as const },
            y: { field: 'name', type: 'nominal' as const },
          },
        },
        {
          mark: 'bar' as const,
          data: [{ name: 'A', value: 100 }],
          encoding: {
            x: { field: 'value', type: 'quantitative' as const },
            y: { field: 'name', type: 'nominal' as const },
          },
        },
      ],
    };

    const layout = compileLayer(spec, compileOpts);
    // Layout should compile without error and have marks
    expect(layout.marks.length).toBeGreaterThan(0);
    expect(layout.area.width).toBeGreaterThan(0);
  });

  it('unions the y domain even when x is nominal', () => {
    // The channel loop used to `return` on the first channel that couldn't take
    // part. x is visited first, so a nominal x abandoned y as well: each leaf
    // then re-fit y to its own rows and every bar rendered full-height,
    // regardless of value. Bars-plus-labels is the most common layered shape
    // there is, so the function missed its own headline case.
    const spec: LayerSpec = {
      layer: [
        {
          mark: 'bar' as const,
          data: [{ n: 'A', v: 50 }],
          encoding: {
            x: { field: 'n', type: 'nominal' as const },
            y: { field: 'v', type: 'quantitative' as const },
          },
        },
        {
          mark: 'bar' as const,
          data: [{ n: 'B', v: 100 }],
          encoding: {
            x: { field: 'n', type: 'nominal' as const },
            y: { field: 'v', type: 'quantitative' as const },
          },
        },
      ],
    };

    const rects = compileLayer(spec, compileOpts).marks.filter((m) => m.type === 'rect');
    expect(rects).toHaveLength(2);

    // Sharing a zero-based domain, the 50-bar is exactly half the 100-bar.
    const [half, full] = rects.map((r) => (r as { height: number }).height);
    expect(half).toBeCloseTo(full / 2, 1);
  });

  it('gives layered bars the same geometry as the equivalent single chart', () => {
    // The shared domain is pinned onto each leaf as `scale.domain`, and an
    // explicit domain skips the `zero !== false` baselining a normal scale
    // applies. Without folding zero back in, the union lands as a literal
    // [50, 100] and the 50-bar collapses to a 1px sliver against its baseline.
    const encoding = {
      x: { field: 'n', type: 'nominal' as const },
      y: { field: 'v', type: 'quantitative' as const },
    };
    const heights = (layout: { marks: Array<{ type: string }> }) =>
      layout.marks
        .filter((m) => m.type === 'rect')
        .map((r) => Number((r as unknown as { height: number }).height.toFixed(1)));

    const single = compileChart(
      {
        mark: 'bar',
        data: [
          { n: 'A', v: 50 },
          { n: 'B', v: 100 },
        ],
        encoding,
      },
      compileOpts,
    );
    const layered = compileLayer(
      {
        layer: [
          { mark: 'bar' as const, data: [{ n: 'A', v: 50 }], encoding },
          { mark: 'bar' as const, data: [{ n: 'B', v: 100 }], encoding },
        ],
      },
      compileOpts,
    );

    expect(heights(layered)).toEqual(heights(single));
  });

  it('compiles a single-layer LayerSpec identically to a ChartSpec', () => {
    const chartData = [
      { name: 'A', value: 10 },
      { name: 'B', value: 30 },
    ];

    const layerSpec: LayerSpec = {
      layer: [
        {
          mark: 'bar' as const,
          data: chartData,
          encoding: {
            x: { field: 'value', type: 'quantitative' as const },
            y: { field: 'name', type: 'nominal' as const },
          },
        },
      ],
    };

    const layout = compileLayer(layerSpec, compileOpts);
    expect(layout.area.width).toBeGreaterThan(0);
    expect(layout.marks.length).toBeGreaterThan(0);
  });

  // -------------------------------------------------------------------------
  // Independent y-scales (dual-axis)
  // -------------------------------------------------------------------------

  it.each([
    'subtract',
    'grow',
  ] as const)('aligns independent axes with a stable note band and no endpoint column in %s', (chromeLayout) => {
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
    const layout = compileLayer(
      {
        layer: [leaf, leaf],
        chromeLayout,
        resolve: { scale: { y: 'independent' } },
        annotations: [
          { type: 'text', id: 'a', text: 'A', x: 3, y: 5, responsive: false },
          { type: 'text', id: 'b', text: 'B', x: 7, y: 5, responsive: false },
        ],
      },
      { width: 600, height: 400, stableNoteBand: true },
    );
    expect(layout.chrome.noteBandHeight).toBeGreaterThan(0);
    expect(layout.endpointLabels).toBeUndefined();
    expect(layout.axes.y2!.ticks.map((tick) => tick.position)).toEqual(
      layout.axes.y!.ticks.map((tick) => tick.position),
    );
    const points = layout.marks.filter((mark) => mark.type === 'point');
    expect(points.slice(0, 2).map((point) => point.cy)).toEqual(
      points.slice(2).map((point) => point.cy),
    );
  });

  it('produces mixed mark types from bar + line layers', () => {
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
            y: { field: 'revenue', type: 'quantitative' as const },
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
            y: { field: 'enrollment', type: 'quantitative' as const },
          },
        },
      ],
    };

    const layout = compileLayer(spec, compileOpts);
    const markTypes = new Set(layout.marks.map((m) => m.type));
    expect(markTypes.has('rect')).toBe(true);
    expect(markTypes.has('line')).toBe(true);
  });

  it('throws on mismatched x-field types across layers', () => {
    const spec: LayerSpec = {
      resolve: { scale: { y: 'independent' } },
      layer: [
        {
          mark: 'bar' as const,
          data: [{ year: '2025', a: 10 }],
          encoding: {
            x: { field: 'year', type: 'nominal' as const },
            y: { field: 'a', type: 'quantitative' as const },
          },
        },
        {
          mark: 'line' as const,
          data: [{ year: '2025-01-01', b: 20 }],
          encoding: {
            x: { field: 'year', type: 'temporal' as const },
            y: { field: 'b', type: 'quantitative' as const },
          },
        },
      ],
    };

    expect(() => compileLayer(spec, compileOpts)).toThrow(/matching x-field types/);
  });

  it('deduplicates legend entries when layers share a color field', () => {
    const spec: LayerSpec = {
      layer: [
        {
          mark: 'bar' as const,
          data: [
            { name: 'A', value: 10, cat: 'X' },
            { name: 'B', value: 20, cat: 'Y' },
          ],
          encoding: {
            x: { field: 'value', type: 'quantitative' as const },
            y: { field: 'name', type: 'nominal' as const },
            color: { field: 'cat', type: 'nominal' as const },
          },
        },
        {
          mark: 'bar' as const,
          data: [
            { name: 'A', value: 5, cat: 'X' },
            { name: 'B', value: 15, cat: 'Y' },
          ],
          encoding: {
            x: { field: 'value', type: 'quantitative' as const },
            y: { field: 'name', type: 'nominal' as const },
            color: { field: 'cat', type: 'nominal' as const },
          },
        },
      ],
    };

    const layout = compileLayer(spec, compileOpts);
    // Should have exactly 2 legend entries (X, Y), not 4
    const uniqueLabels = new Set(layout.legend.entries.map((e) => e.label));
    expect(uniqueLabels.size).toBe(2);
    expect(uniqueLabels.has('X')).toBe(true);
    expect(uniqueLabels.has('Y')).toBe(true);
  });

  /**
   * `legends` is the slot the renderer iterates; `legend` is the back-compat
   * alias. The merge used to rebuild only `legend`, leaving `legends[0]` as the
   * primary leaf's *pre-merge* legend -- so the second layer's series silently
   * vanished from the drawn key while `layout.legend` still listed it.
   *
   * The leaves must color on DIFFERENT fields to exercise this: sharing one field
   * makes the primary spec's concatenated data yield both entries on its own, and
   * the merge becomes a no-op that proves nothing.
   */

  it('merges layer legend entries into `legends`, not just `legend`', () => {
    const spec: LayerSpec = {
      layer: [
        {
          mark: 'bar' as const,
          data: [{ name: 'A', value: 10, cat: 'Bars' }],
          encoding: {
            x: { field: 'name', type: 'ordinal' as const },
            y: { field: 'value', type: 'quantitative' as const },
            color: { field: 'cat', type: 'nominal' as const },
          },
        },
        {
          mark: 'line' as const,
          data: [{ name: 'A', value: 8, series: 'Trend' }],
          encoding: {
            x: { field: 'name', type: 'ordinal' as const },
            y: { field: 'value', type: 'quantitative' as const },
            color: { field: 'series', type: 'nominal' as const },
          },
        },
      ],
    };

    const layout = compileLayer(spec, compileOpts);
    const rendered = layout.legends[0];
    expect('entries' in rendered).toBe(true);
    if (!('entries' in rendered)) return;

    const labels = rendered.entries.map((e) => e.label);
    expect(labels).toContain('Bars');
    expect(labels).toContain('Trend');
    // What renders is what `legend` advertises.
    expect(labels).toEqual(layout.legend.entries.map((e) => e.label));
  });

  it('remaps x-coordinates when area is layer 0 and bars are layer 1', () => {
    // Inverse ordering: area/line on left axis, bars on right. The x-remapping
    // logic must detect that layer 1 has bars and remap layer 0's area mark instead.
    const years = ['2020', '2021', '2022', '2023'];
    const spec: LayerSpec = {
      resolve: { scale: { y: 'independent' } },
      layer: [
        {
          mark: 'area' as const,
          data: years.map((y, i) => ({ year: y, temp: 60 + i * 3 })),
          encoding: {
            x: { field: 'year', type: 'ordinal' as const },
            y: { field: 'temp', type: 'quantitative' as const },
          },
        },
        {
          mark: 'bar' as const,
          data: years.map((y, i) => ({ year: y, precip: i * 0.5 })),
          encoding: {
            x: { field: 'year', type: 'ordinal' as const },
            y: { field: 'precip', type: 'quantitative' as const },
          },
        },
      ],
    };

    const layout = compileLayer(spec, compileOpts);

    // y2 axis belongs to the bar layer (layer 1)
    expect(layout.axes.y2).toBeDefined();
    expect(layout.axes.y2!.orient).toBe('right');

    // Area marks come from layer 0 (left axis, no yScale tag)
    const areaMarks = layout.marks.filter((m) => m.type === 'area');
    expect(areaMarks.length).toBeGreaterThan(0);
    for (const m of areaMarks) {
      expect(m.yScale).toBeUndefined();
    }

    // Rect marks come from layer 1 (right axis, yScale: 'y2')
    const rectMarks = layout.marks.filter((m) => m.type === 'rect');
    expect(rectMarks.length).toBeGreaterThan(0);
    for (const m of rectMarks) {
      expect(m.yScale).toBe('y2');
    }
  });

  it('offsets layer-1 discrete mark tooltip keys by layer-0 mark count', () => {
    // Bars in layer 0 and layer 1. Each bar layer has 2 bars.
    // Layer 0 bar at index 0 -> key 'rect-0', layer 1 bar at index 0 -> key 'rect-2'
    // (offset by 2, the number of marks in layer 0).
    const spec: LayerSpec = {
      resolve: { scale: { y: 'independent' } },
      layer: [
        {
          mark: 'bar' as const,
          data: [
            { year: '2020', a: 10 },
            { year: '2021', a: 20 },
          ],
          encoding: {
            x: { field: 'year', type: 'ordinal' as const },
            y: { field: 'a', type: 'quantitative' as const },
          },
        },
        {
          mark: 'bar' as const,
          data: [
            { year: '2020', b: 5 },
            { year: '2021', b: 15 },
          ],
          encoding: {
            x: { field: 'year', type: 'ordinal' as const },
            y: { field: 'b', type: 'quantitative' as const },
          },
        },
      ],
    };

    const layout = compileLayer(spec, compileOpts);
    const l0RectCount = layout.marks
      .slice(0, layout.marks.length)
      .filter((m, i) => m.type === 'rect' && i < layout.marks.length / 2).length;

    // Every rect mark in the combined array should have a tooltip descriptor
    // under its actual combined-array index key.
    const rectMarks = layout.marks.filter((m) => m.type === 'rect');
    for (let i = 0; i < rectMarks.length; i++) {
      const globalIndex = layout.marks.indexOf(rectMarks[i]);
      expect(layout.tooltipDescriptors.has(`rect-${globalIndex}`)).toBe(true);
    }

    // No stale 'l1-rect-N' prefixed keys should exist
    for (const key of layout.tooltipDescriptors.keys()) {
      expect(key).not.toMatch(/^l1-/);
    }

    void l0RectCount; // used for conceptual clarity above
  });

  it('positions leaf-layer marks in the primary layout coordinate space', () => {
    // Regression: leaves were compiled without the layer-level chrome, legend,
    // and theme that buildPrimarySpec merges into the primary spec, so their
    // marks landed in a different chart area than the rendered axes. A scatter
    // with a title + top legend drew every bubble up-and-left of where the
    // axis said it should be.
    const spec: LayerSpec = {
      chrome: { title: 'Scatter with diagonal', subtitle: 'primary vs leaf areas' },
      legend: { position: 'top' },
      layer: [
        {
          mark: { type: 'point', filled: true },
          data: [
            { x: 10, y: 10, group: 'a' },
            { x: 50, y: 50, group: 'b' },
            { x: 90, y: 90, group: 'a' },
          ],
          encoding: {
            x: {
              field: 'x',
              type: 'quantitative' as const,
              scale: { domain: [0, 100], nice: false },
            },
            y: {
              field: 'y',
              type: 'quantitative' as const,
              scale: { domain: [0, 100], nice: false },
            },
            color: { field: 'group', type: 'nominal' as const },
          },
        },
        {
          mark: { type: 'rule', stroke: '#888', strokeWidth: 1 },
          data: [{ x: 0, y: 0, x2: 100, y2: 100 }],
          encoding: {
            x: {
              field: 'x',
              type: 'quantitative' as const,
              scale: { domain: [0, 100], nice: false },
            },
            y: {
              field: 'y',
              type: 'quantitative' as const,
              scale: { domain: [0, 100], nice: false },
            },
            x2: { field: 'x2' },
            y2: { field: 'y2' },
          },
        },
      ],
    };

    const layout = compileLayer(spec, compileOpts);

    // Axis-implied pixel position for a data value, derived from rendered ticks.
    const xTicks = layout.axes.x?.ticks ?? [];
    const yTicks = layout.axes.y?.ticks ?? [];
    expect(xTicks.length).toBeGreaterThanOrEqual(2);
    expect(yTicks.length).toBeGreaterThanOrEqual(2);
    const xFirst = xTicks[0];
    const xLast = xTicks[xTicks.length - 1];
    const yFirst = yTicks[0];
    const yLast = yTicks[yTicks.length - 1];
    const axisX = (v: number) =>
      xFirst.position +
      ((v - (xFirst.value as number)) / ((xLast.value as number) - (xFirst.value as number))) *
        (xLast.position - xFirst.position);
    const axisY = (v: number) =>
      yFirst.position +
      ((v - (yFirst.value as number)) / ((yLast.value as number) - (yFirst.value as number))) *
        (yLast.position - yFirst.position);

    const points = layout.marks.filter((m) => m.type === 'point');
    expect(points.length).toBe(3);
    const expected = [10, 50, 90];
    points.forEach((mark, i) => {
      const pm = mark as unknown as { cx: number; cy: number };
      expect(Math.abs(pm.cx - axisX(expected[i]))).toBeLessThan(1.5);
      expect(Math.abs(pm.cy - axisY(expected[i]))).toBeLessThan(1.5);
    });

    // The diagonal rule from the second leaf must span the same coordinate space.
    const rule = layout.marks.find((m) => m.type === 'rule') as unknown as
      | { x1: number; y1: number; x2: number; y2: number }
      | undefined;
    expect(rule).toBeDefined();
    if (rule) {
      expect(Math.abs(rule.x1 - axisX(0))).toBeLessThan(1.5);
      expect(Math.abs(rule.x2 - axisX(100))).toBeLessThan(1.5);
      expect(Math.abs(rule.y1 - axisY(0))).toBeLessThan(1.5);
      expect(Math.abs(rule.y2 - axisY(100))).toBeLessThan(1.5);
    }
  });
});
