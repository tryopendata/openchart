import { contrastRatio } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { compileChart } from '../compile';
import { lineSpec } from './compile-chart.test-support';

describe('compileChart', () => {
  // ---------------------------------------------------------------------------
  // display field + breakpoint override
  // ---------------------------------------------------------------------------

  it('display defaults to "full" when not specified', () => {
    const layout = compileChart(lineSpec, { width: 600, height: 400 });
    expect(layout.display).toBe('full');
  });

  it('display: "sparkline" propagates through to ChartLayout', () => {
    const layout = compileChart(
      { ...lineSpec, display: 'sparkline' as const },
      { width: 400, height: 80 },
    );
    expect(layout.display).toBe('sparkline');
  });

  it('breakpoint override flips display at compact width', () => {
    const spec = {
      ...lineSpec,
      overrides: {
        compact: { display: 'sparkline' as const },
      },
    };

    const compactLayout = compileChart(spec, { width: 320, height: 200 });
    expect(compactLayout.display).toBe('sparkline');

    const desktopLayout = compileChart(spec, { width: 1200, height: 600 });
    expect(desktopLayout.display).toBe('full');
  });

  it('sparkline mode forces watermark off when not user-explicit', () => {
    const layout = compileChart(
      { ...lineSpec, display: 'sparkline' as const },
      { width: 400, height: 80 },
    );
    expect(layout.watermark).toBe(false);
  });

  it('sparkline mode respects explicit watermark: true', () => {
    const layout = compileChart(
      { ...lineSpec, display: 'sparkline' as const, watermark: true },
      { width: 400, height: 80 },
    );
    expect(layout.watermark).toBe(true);
  });

  it('cramped height forces watermark off when not user-explicit', () => {
    const layout = compileChart(lineSpec, { width: 600, height: 180 });
    expect(layout.watermark).toBe(false);
  });

  it('cramped height respects explicit watermark: true', () => {
    const layout = compileChart({ ...lineSpec, watermark: true }, { width: 600, height: 180 });
    expect(layout.watermark).toBe(true);
  });

  it('cramped height respects explicit watermark: false', () => {
    const layout = compileChart({ ...lineSpec, watermark: false }, { width: 600, height: 180 });
    expect(layout.watermark).toBe(false);
  });

  it('watermark stays on at and above the cramped height boundary', () => {
    expect(compileChart(lineSpec, { width: 600, height: 200 }).watermark).toBe(true);
    expect(compileChart(lineSpec, { width: 600, height: 300 }).watermark).toBe(true);
  });

  it('cramped height respects a breakpoint override watermark: true', () => {
    const layout = compileChart(
      { ...lineSpec, overrides: { full: { watermark: true } } },
      { width: 900, height: 180 },
    );
    expect(layout.watermark).toBe(true);
  });

  it('cramped height respects the compile-option watermark override', () => {
    const layout = compileChart(lineSpec, { width: 600, height: 180, watermark: true });
    expect(layout.watermark).toBe(true);
  });

  it('explicit watermark: true at minimal height reserves the brand band', () => {
    // height: 80 is below HEIGHT_MINIMAL_MAX, so chromeMode is 'hidden' (unlike
    // the cramped 100-199px range, which now renders a compact title).
    const withBrand = compileChart({ ...lineSpec, watermark: true }, { width: 600, height: 80 });
    const withoutBrand = compileChart(
      { ...lineSpec, watermark: false },
      { width: 600, height: 80 },
    );
    // The hidden-chrome branch of computeChrome must reserve bottom space for
    // the opted-in brand, shrinking the plot rather than painting over it.
    expect(withBrand.area.height).toBeLessThan(withoutBrand.area.height);
  });

  it('guardrail fallback to hidden chrome still reserves the default brand band', () => {
    // Heavy chrome at a small (but not cramped) fixed height trips the
    // chromeEatsPlot/min-dims fallback to chromeMode 'hidden'. The default
    // watermark is never suppressed at this height, so the hidden branch must
    // reserve the brand band instead of letting the brand overlap the plot.
    const heavyChrome = {
      ...lineSpec,
      chrome: {
        title: 'A very long headline that wraps across multiple lines to eat the height budget',
        subtitle:
          'An equally long subtitle explaining methodology in enough detail to wrap as well',
        source: 'Illustrative data',
        byline: 'Chart: OpenChart',
      },
    };
    const layout = compileChart(heavyChrome, { width: 320, height: 210 });
    expect(layout.watermark).toBe(true);
    // Prove the fallback went all the way to 'hidden' (compact would still
    // render the title); otherwise this test would pass without exercising
    // the hidden branch.
    expect(layout.chrome.title).toBeUndefined();
    const stripped = compileChart(
      { ...heavyChrome, watermark: false },
      { width: 320, height: 210 },
    );
    expect(layout.area.height).toBeLessThan(stripped.area.height);
  });

  it('sparkline at a normal height still forces watermark off', () => {
    const layout = compileChart(
      { ...lineSpec, display: 'sparkline' as const },
      { width: 600, height: 400 },
    );
    expect(layout.watermark).toBe(false);
  });

  it('sparkline mode forces crosshair off when not user-explicit', () => {
    const layout = compileChart(
      { ...lineSpec, display: 'sparkline' as const },
      { width: 400, height: 80 },
    );
    expect(layout.crosshair).toBe(false);
  });

  it('sparkline mode respects explicit crosshair: true', () => {
    const layout = compileChart(
      { ...lineSpec, display: 'sparkline' as const, crosshair: true },
      { width: 400, height: 80 },
    );
    expect(layout.crosshair).toBe(true);
  });

  it('crosshair defaults on for line marks in full mode', () => {
    const layout = compileChart(lineSpec, { width: 400, height: 300 });
    expect(layout.crosshair).toBe(true);
  });

  it('crosshair respects explicit crosshair: false on a line chart', () => {
    const layout = compileChart({ ...lineSpec, crosshair: false }, { width: 400, height: 300 });
    expect(layout.crosshair).toBe(false);
  });

  // ---------------------------------------------------------------------------
  // Sparkline layout profile (dimensions, axes, legend)
  // ---------------------------------------------------------------------------

  it('sparkline produces near-edge-to-edge chart area (margins <= 4px per side)', () => {
    const layout = compileChart(
      { ...lineSpec, chrome: undefined, display: 'sparkline' as const },
      { width: 400, height: 80 },
    );

    // No chrome, no axes, no legend by default. Mark area should be tight.
    expect(layout.area.x).toBeLessThanOrEqual(4);
    expect(layout.area.y).toBeLessThanOrEqual(4);
    const rightMargin = 400 - (layout.area.x + layout.area.width);
    const bottomMargin = 80 - (layout.area.y + layout.area.height);
    expect(rightMargin).toBeLessThanOrEqual(4);
    expect(bottomMargin).toBeLessThanOrEqual(4);
  });

  it('sparkline returns no axes by default', () => {
    const layout = compileChart(
      { ...lineSpec, chrome: undefined, display: 'sparkline' as const },
      { width: 400, height: 80 },
    );
    expect(layout.axes.x).toBeUndefined();
    expect(layout.axes.y).toBeUndefined();
  });

  it('sparkline + explicit encoding.x.axis still reserves x-axis', () => {
    const layout = compileChart(
      {
        ...lineSpec,
        chrome: undefined,
        display: 'sparkline' as const,
        encoding: {
          ...lineSpec.encoding,
          x: { ...lineSpec.encoding.x, axis: { title: 'date' } },
        },
      },
      { width: 400, height: 200 },
    );
    expect(layout.axes.x!.label).toBe('date');
    expect(layout.axes.x!.ticks.length).toBeGreaterThan(0);
  });

  it('sparkline + explicit chrome.title still renders chrome', () => {
    const layout = compileChart(
      {
        ...lineSpec,
        chrome: { title: 'Q4 Revenue' },
        display: 'sparkline' as const,
      },
      { width: 400, height: 200 },
    );
    expect(layout.chrome.title).toBeDefined();
    expect(layout.chrome.title?.text).toBe('Q4 Revenue');
  });

  it('sparkline hides legend by default even with color encoding', () => {
    const layout = compileChart(
      {
        ...lineSpec,
        chrome: undefined,
        display: 'sparkline' as const,
      },
      { width: 400, height: 80 },
    );
    expect('entries' in layout.legend && layout.legend.entries.length).toBe(0);
  });

  it('sparkline + explicit legend.show: true renders legend', () => {
    const layout = compileChart(
      {
        ...lineSpec,
        chrome: undefined,
        display: 'sparkline' as const,
        legend: { show: true },
      },
      { width: 400, height: 200 },
    );
    expect('entries' in layout.legend && layout.legend.entries.length).toBeGreaterThan(0);
  });

  it('sparkline works at heights as low as 30px', () => {
    const layout = compileChart(
      { ...lineSpec, chrome: undefined, display: 'sparkline' as const },
      { width: 200, height: 30 },
    );
    expect(layout.area.height).toBeGreaterThan(0);
    expect(layout.area.width).toBeGreaterThan(0);
  });

  it('chrome: {} does not count as user-explicit chrome (still stripped in sparkline)', () => {
    // Empty chrome object is the idiom for "silence defaults" — should not
    // opt-in to chrome rendering in sparkline mode.
    const layout = compileChart(
      { ...lineSpec, chrome: {}, display: 'sparkline' as const },
      { width: 400, height: 80 },
    );
    expect(layout.chrome.title).toBeUndefined();
    expect(layout.chrome.topHeight).toBe(0);
  });

  // -------------------------------------------------------------------------
  // Sparkline visual defaults (trend color, endpoint dot, gradient, bar pill)
  // -------------------------------------------------------------------------

  const upTrendData = [
    { date: '2026-01-01', value: 10 },
    { date: '2026-01-02', value: 12 },
    { date: '2026-01-03', value: 14 },
    { date: '2026-01-04', value: 18 },
    { date: '2026-01-05', value: 22 },
  ];

  const downTrendData = [
    { date: '2026-01-01', value: 22 },
    { date: '2026-01-02', value: 18 },
    { date: '2026-01-03', value: 14 },
    { date: '2026-01-04', value: 12 },
    { date: '2026-01-05', value: 10 },
  ];

  const sparkLineSpec = {
    mark: 'line' as const,
    data: upTrendData,
    encoding: {
      x: { field: 'date', type: 'temporal' as const },
      y: { field: 'value', type: 'quantitative' as const },
    },
    display: 'sparkline' as const,
  };

  it('sparkline line emits a single decorative endpoint dot at the last point', () => {
    const layout = compileChart(sparkLineSpec, { width: 200, height: 40 });
    const points = layout.marks.filter((m) => m.type === 'point');
    expect(points.length).toBe(1);
    expect(points[0].aria?.decorative).toBe(true);
  });

  it('a default line stroke clears 3:1 on white after light-stroke adaptation', () => {
    // The palette accent is tuned as a fill and only clears 2.4:1 on white,
    // which is too thin for a 2px line. computeLineMarks routes palette-derived
    // strokes through adaptForLightLineStroke on light canvases.
    const layout = compileChart(
      {
        mark: 'line' as const,
        data: [
          { x: 'Jan', y: 10 },
          { x: 'Feb', y: 20 },
          { x: 'Mar', y: 15 },
        ],
        encoding: {
          x: { field: 'x', type: 'ordinal' as const },
          y: { field: 'y', type: 'quantitative' as const },
        },
      },
      { width: 400, height: 200 },
    );
    const lineMark = layout.marks.find((m) => m.type === 'line');
    expect(lineMark?.stroke).toBeDefined();
    expect(contrastRatio(lineMark?.stroke as string, '#ffffff')).toBeGreaterThanOrEqual(3);
  });

  it('sparkline line uses the positive theme token for an up-trending series', () => {
    const layout = compileChart(sparkLineSpec, { width: 200, height: 40 });
    const lineMark = layout.marks.find((m) => m.type === 'line');
    expect(lineMark?.stroke).toBe('#15803d');
  });

  it('sparkline line uses the negative theme token for a down-trending series', () => {
    const layout = compileChart(
      { ...sparkLineSpec, data: downTrendData },
      { width: 200, height: 40 },
    );
    const lineMark = layout.marks.find((m) => m.type === 'line');
    expect(lineMark?.stroke).toBe('#dc2626');
  });

  it('explicit markDef.stroke wins over the trend default in sparkline mode', () => {
    const layout = compileChart(
      { ...sparkLineSpec, mark: { type: 'line' as const, stroke: '#ff00ff' } },
      { width: 200, height: 40 },
    );
    const lineMark = layout.marks.find((m) => m.type === 'line');
    expect(lineMark?.stroke).toBe('#ff00ff');
  });

  it('explicit markDef.point: false suppresses the auto-injected endpoint dot', () => {
    const layout = compileChart(
      { ...sparkLineSpec, mark: { type: 'line' as const, point: false } },
      { width: 200, height: 40 },
    );
    const points = layout.marks.filter((m) => m.type === 'point');
    expect(points.length).toBe(0);
  });

  it('sparkline area injects a trend-colored gradient fill by default', () => {
    const layout = compileChart(
      { ...sparkLineSpec, mark: 'area' as const },
      { width: 200, height: 40 },
    );
    const areaMark = layout.marks.find((m) => m.type === 'area');
    // fill should be a gradient object (not a flat string)
    expect(typeof areaMark?.fill).toBe('object');
    expect((areaMark?.fill as { gradient?: string }).gradient).toBe('linear');
  });

  it('sparkline single-series vertical bars use a [min, max] domain', () => {
    // With values 100, 105, 110, 120 and zero: false, the y-domain should
    // start near 100 — not 0 — so the shortest bar is still visible.
    const layout = compileChart(
      {
        mark: 'bar' as const,
        data: [
          { cat: 'a', value: 100 },
          { cat: 'b', value: 105 },
          { cat: 'c', value: 110 },
          { cat: 'd', value: 120 },
        ],
        encoding: {
          x: { field: 'cat', type: 'nominal' as const },
          y: { field: 'value', type: 'quantitative' as const },
        },
        display: 'sparkline' as const,
      },
      { width: 200, height: 40 },
    );
    // The shortest bar (value 100) should NOT have a height that fills the
    // chart down from y=0; with zero:false it sits near the bottom.
    const rects = layout.marks.filter((m) => m.type === 'rect');
    expect(rects.length).toBe(4);
    // Heights should differ meaningfully across the four bars.
    const heights = rects.map((r) => (r as { height: number }).height);
    const maxH = Math.max(...heights);
    const minH = Math.min(...heights);
    expect(maxH - minH).toBeGreaterThan(maxH * 0.5);
  });

  it('sparkline stacked vertical bars retain the [0, max] baseline', () => {
    // Stacked bars MUST baseline at zero — non-zero baselines break stack
    // arithmetic. The total bar should equal the category sum.
    const layout = compileChart(
      {
        mark: 'bar' as const,
        data: [
          { cat: 'a', series: 's1', value: 50 },
          { cat: 'a', series: 's2', value: 50 },
          { cat: 'b', series: 's1', value: 30 },
          { cat: 'b', series: 's2', value: 70 },
        ],
        encoding: {
          x: { field: 'cat', type: 'nominal' as const },
          y: { field: 'value', type: 'quantitative' as const, stack: 'zero' as const },
          color: { field: 'series', type: 'nominal' as const },
        },
        display: 'sparkline' as const,
      },
      { width: 200, height: 80 },
    );
    const rects = layout.marks.filter((m) => m.type === 'rect');
    expect(rects.length).toBe(4);
    // For stacked bars, both categories sum to the same total (100), so the
    // tallest stacked column should fill close to the full chart area height.
    // Verify by checking that at least one bar starts at the chart-area top
    // (its y matches chartArea.y within a rounding tolerance).
    const minY = Math.min(...rects.map((r) => (r as { y: number }).y));
    expect(minY).toBeCloseTo(layout.area.y, -1);
  });

  it('sparkline bar gets pill cornerRadius by default', () => {
    const layout = compileChart(
      {
        mark: 'bar' as const,
        data: [
          { cat: 'a', value: 5 },
          { cat: 'b', value: 8 },
          { cat: 'c', value: 6 },
        ],
        encoding: {
          x: { field: 'cat', type: 'nominal' as const },
          y: { field: 'value', type: 'quantitative' as const },
        },
        display: 'sparkline' as const,
      },
      { width: 200, height: 40 },
    );
    const rects = layout.marks.filter((m) => m.type === 'rect');
    expect(rects.length).toBeGreaterThan(0);
    // 'pill' translates to rx = barWidth / 2 in column compute. Each rect's
    // cornerRadius should equal half the bar's width (or thickness).
    const r = rects[0] as { width: number; cornerRadius: number };
    expect(r.cornerRadius).toBeCloseTo(r.width / 2, 1);
  });

  it('sparkline stacked bars: only top segment per stack gets pill rounding (top corners)', () => {
    // Stacked segments below the top stay square so the seams between
    // segments are flush. Each topmost segment receives the pill radius
    // with `cornerRadiusSides` constrained to the top corners — the
    // renderer emits a path with rounded top + square bottom.
    const layout = compileChart(
      {
        mark: 'bar' as const,
        data: [
          { cat: 'a', series: 's1', value: 50 },
          { cat: 'a', series: 's2', value: 50 },
          { cat: 'b', series: 's1', value: 30 },
          { cat: 'b', series: 's2', value: 70 },
        ],
        encoding: {
          x: { field: 'cat', type: 'nominal' as const },
          y: { field: 'value', type: 'quantitative' as const, stack: 'zero' as const },
          color: { field: 'series', type: 'nominal' as const },
        },
        display: 'sparkline' as const,
      },
      { width: 200, height: 80 },
    );
    type Rect = {
      type: 'rect';
      cornerRadius?: number;
      cornerRadiusSides?: { tl?: boolean; tr?: boolean; br?: boolean; bl?: boolean };
      stackGroup?: string;
      y: number;
    };
    const rects = layout.marks.filter((m): m is Rect => m.type === 'rect') as Rect[];

    // Group by stackGroup, find topmost (smallest y) per group.
    const tops = new Map<string, Rect>();
    for (const r of rects) {
      if (!r.stackGroup) continue;
      const cur = tops.get(r.stackGroup);
      if (!cur || r.y < cur.y) tops.set(r.stackGroup, r);
    }
    expect(tops.size).toBe(2);

    for (const r of rects) {
      const isTop = tops.get(r.stackGroup ?? '') === r;
      if (isTop) {
        expect(r.cornerRadius).toBeGreaterThan(0);
        expect(r.cornerRadiusSides).toEqual({
          tl: true,
          tr: true,
          br: false,
          bl: false,
        });
      } else {
        expect(r.cornerRadius ?? 0).toBe(0);
      }
    }
  });

  // ---------------------------------------------------------------------------
  // Explicit-at-any-level wins (precedence matrix)
  // ---------------------------------------------------------------------------

  it('top-level animation: true wins even when breakpoint flips to sparkline', () => {
    const spec = {
      ...lineSpec,
      animation: true as const,
      overrides: { compact: { display: 'sparkline' as const } },
    };
    const layout = compileChart(spec, { width: 320, height: 200 });
    expect(layout.display).toBe('sparkline');
    expect(layout.animation?.enter?.duration).toBe(1100);
  });

  it('breakpoint chrome wins when top-level is sparkline', () => {
    const spec = {
      ...lineSpec,
      chrome: undefined,
      display: 'sparkline' as const,
      overrides: { full: { chrome: { title: 'Q4 revenue' } } },
    };
    const layout = compileChart(spec, { width: 1200, height: 600 });
    // At full breakpoint, chrome.title from override should render even
    // though display is sparkline at top-level.
    expect(layout.chrome.title?.text).toBe('Q4 revenue');
  });

  it('top-level display: sparkline + breakpoint display: full restores all defaults', () => {
    const spec = {
      ...lineSpec,
      display: 'sparkline' as const,
      overrides: { full: { display: 'full' as const } },
    };
    const layout = compileChart(spec, { width: 1200, height: 600 });
    expect(layout.display).toBe('full');
    // Watermark default is true in full mode.
    expect(layout.watermark).toBe(true);
  });

  it('explicit watermark: true in sparkline mode actually paints the watermark', () => {
    const layout = compileChart(
      {
        ...lineSpec,
        chrome: undefined,
        display: 'sparkline' as const,
        watermark: true,
      },
      { width: 400, height: 200 },
    );
    expect(layout.watermark).toBe(true);
  });

  it('breakpoint encoding.x.axis opts back into x-axis at that breakpoint', () => {
    const spec = {
      ...lineSpec,
      chrome: undefined,
      display: 'sparkline' as const,
      overrides: {
        full: {
          encoding: {
            x: { field: 'date', type: 'temporal' as const, axis: { title: 'date' } },
          },
        },
      },
    };
    const layoutFull = compileChart(spec, { width: 1200, height: 600 });
    expect(layoutFull.axes.x!.label).toBe('date');
    const layoutCompact = compileChart(spec, { width: 320, height: 200 });
    expect(layoutCompact.axes.x).toBeUndefined();
  });

  // ---------------------------------------------------------------------------
  // Animation duration: sparkline mode bumps the entrance to 1100ms when on
  // ---------------------------------------------------------------------------

  it('sparkline + animation: true bumps entrance duration to 1100ms', () => {
    const layout = compileChart(
      { ...lineSpec, display: 'sparkline' as const, animation: true },
      { width: 400, height: 80 },
    );
    expect(layout.animation?.enter).toBeDefined();
    expect(layout.animation?.enter?.duration).toBe(1100);
  });

  it('sparkline with animation omitted animates by default at 1100ms', () => {
    const layout = compileChart(
      { ...lineSpec, display: 'sparkline' as const },
      { width: 600, height: 400 },
    );
    expect(layout.animation?.enter?.duration).toBe(1100);
    expect(layout.animation?.update).toBeDefined();
  });

  it('sparkline + animation: false stays off', () => {
    const layout = compileChart(
      { ...lineSpec, display: 'sparkline' as const, animation: false },
      { width: 600, height: 400 },
    );
    expect(layout.animation).toBeUndefined();
  });

  it('sparkline + animation: { enter: { duration: 500 } } respects user duration', () => {
    const layout = compileChart(
      {
        ...lineSpec,
        display: 'sparkline' as const,
        animation: { enter: { duration: 500 } },
      },
      { width: 400, height: 80 },
    );
    expect(layout.animation?.enter?.duration).toBe(500);
  });

  it('full mode + animation: true uses the default enter duration (sparkline bump does not leak)', () => {
    const layout = compileChart({ ...lineSpec, animation: true }, { width: 600, height: 400 });
    expect(layout.animation?.enter?.duration).toBe(800);
  });
});
