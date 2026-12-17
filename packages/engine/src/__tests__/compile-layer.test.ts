import type {
  ChartLayout,
  ChartSpec,
  LayerSpec,
  Mark,
  RectMark,
  RuleMarkLayout,
} from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { compileChart, compileLayer } from '../compile';
import { compileOpts } from './compile-layer.test-support';

/** Each mark's type, the rows it draws and the y scale it is tagged with, in paint order. */
const drawn = (layout: ChartLayout) =>
  layout.marks.map((mark: Mark) => [
    mark.type,
    'data' in mark ? mark.data : undefined,
    'yScale' in mark ? mark.yScale : undefined,
  ]);
const rects = (layout: ChartLayout) =>
  layout.marks.filter((mark): mark is RectMark => mark.type === 'rect');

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

    // Every bar of both layers, first layer first, each carrying its own row.
    expect(drawn(layout)).toEqual([
      ['rect', { name: 'A', value: 10 }, undefined],
      ['rect', { name: 'B', value: 30 }, undefined],
      ['rect', { name: 'C', value: 20 }, undefined],
      ['rect', { name: 'A', value: 15 }, undefined],
      ['rect', { name: 'B', value: 25 }, undefined],
      ['rect', { name: 'C', value: 18 }, undefined],
    ]);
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
    // Two layers each with 2 data points produce 4 bars, in layer order.
    expect(drawn(layout)).toEqual([
      ['rect', { name: 'A', value: 10 }, undefined],
      ['rect', { name: 'B', value: 20 }, undefined],
      ['rect', { name: 'A', value: 5 }, undefined],
      ['rect', { name: 'B', value: 15 }, undefined],
    ]);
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
    // On the shared zero-based domain the 50-bar is exactly half the 100-bar.
    const [half, full] = rects(layout);
    expect([half.data, full.data]).toEqual([
      { name: 'A', value: 50 },
      { name: 'A', value: 100 },
    ]);
    expect(half.width).toBeCloseTo(full.width / 2, 6);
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
    const chart = compileChart(layerSpec.layer[0] as ChartSpec, compileOpts);
    expect(layout.area).toEqual(chart.area);
    expect(layout.axes).toEqual(chart.axes);
    // Identical marks, except that layer marks namespace their keys by leaf.
    expect(layout.marks.map((mark) => mark.key)).toEqual([
      'layer:0:rect:key:|A',
      'layer:0:rect:key:|B',
    ]);
    expect(layout.marks.map((mark) => ({ ...mark, key: undefined }))).toEqual(
      chart.marks.map((mark) => ({ ...mark, key: undefined })),
    );
    expect(rects(layout).map((bar) => bar.data)).toEqual(chartData);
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
    // Bars on the left axis, then the enrollment line on the right one.
    expect(drawn(layout)).toEqual([
      ['rect', { year: '2025', revenue: 10_000_000 }, undefined],
      ['rect', { year: '2026', revenue: 15_000_000 }, undefined],
      [
        'line',
        [
          { year: '2025', enrollment: 30_000 },
          { year: '2026', enrollment: 40_000 },
        ],
        'y2',
      ],
    ]);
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
    // Exactly 2 legend entries (X, Y), not 4
    expect('entries' in layout.legend && layout.legend.entries.map((e) => e.label)).toEqual([
      'X',
      'Y',
    ]);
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
    const labelsOf = (legend: ChartLayout['legend']) =>
      'entries' in legend ? legend.entries.map((entry) => entry.label) : undefined;

    expect(labelsOf(layout.legends[0])).toEqual(['Bars', 'Trend']);
    // What renders is what `legend` advertises.
    expect(labelsOf(layout.legend)).toEqual(['Bars', 'Trend']);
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

    // The area and its top line come from layer 0 (left axis, no yScale tag);
    // the rects come from layer 1 (right axis, yScale: 'y2').
    const temps = years.map((year, i) => ({ year, temp: 60 + i * 3 }));
    expect(drawn(layout)).toEqual([
      ['area', temps, undefined],
      ['line', temps, undefined],
      ...years.map((year, i) => ['rect', { year, precip: i * 0.5 }, 'y2']),
    ]);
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
    expect(drawn(layout)).toEqual([
      ['rect', { year: '2020', a: 10 }, undefined],
      ['rect', { year: '2021', a: 20 }, undefined],
      ['rect', { year: '2020', b: 5 }, 'y2'],
      ['rect', { year: '2021', b: 15 }, 'y2'],
    ]);

    // Each rect's tooltip sits under its combined-array index and describes its own row,
    // with no stale 'l1-rect-N' keys left behind.
    expect(
      [...layout.tooltipDescriptors].map(([key, descriptor]) => [
        key,
        descriptor.fields.map((field) => [field.label, field.value]),
      ]),
    ).toEqual([
      ['rect-0', [['a', '10']]],
      ['rect-1', [['a', '20']]],
      ['rect-2', [['b', '5']]],
      ['rect-3', [['b', '15']]],
    ]);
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
    const rules = layout.marks.filter((m): m is RuleMarkLayout => m.type === 'rule');
    expect(rules).toHaveLength(1);
    const [rule] = rules;
    expect(Math.abs(rule.x1 - axisX(0))).toBeLessThan(1.5);
    expect(Math.abs(rule.x2 - axisX(100))).toBeLessThan(1.5);
    expect(Math.abs(rule.y1 - axisY(0))).toBeLessThan(1.5);
    expect(Math.abs(rule.y2 - axisY(100))).toBeLessThan(1.5);
  });
});
