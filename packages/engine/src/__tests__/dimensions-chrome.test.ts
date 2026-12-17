import { INLINE_Y_TICK_OFFSET } from '@opendata-ai/openchart-core/internal';
import { describe, expect, it } from 'vitest';
import { compileChart } from '../compile';
import type { NormalizedChartSpec } from '../compiler/types';
import { legendGap } from '../legend/wrap';
import {
  baseSpec,
  computeDimensions,
  emptyLegend,
  lightTheme,
  topLegend,
} from './dimensions.test-support';

describe('computeDimensions', () => {
  describe('metrics bar', () => {
    const fourMetrics = [
      { label: 'CLOSE', value: '$186.10', delta: '+1.4%', deltaTone: 'up' as const },
      { label: 'ALL-TIME HIGH', value: '$202.00' },
      { label: '3-YR RETURN', value: '+1228%', secondary: '10.3x' },
      { label: 'AVG MONTHLY', value: '$104.95' },
    ];

    it('reserves space and emits cells when metrics fit', () => {
      const spec: NormalizedChartSpec = { ...baseSpec, metrics: fourMetrics };
      const dims = computeDimensions(spec, { width: 800, height: 500 }, emptyLegend, lightTheme);

      expect(dims.metrics).toBeDefined();
      expect(dims.metrics?.cells).toHaveLength(4);
      // First cell sits at the container left padding (aligned with title /
      // eyebrow), not indented to the chart area's left gutter.
      expect(dims.metrics?.cells[0].x).toBeLessThanOrEqual(dims.chartArea.x);
      expect(dims.metrics?.cells[0].x).toBeGreaterThan(0);
      // Cells span the metrics area evenly
      const totalSpan =
        (dims.metrics?.cells[3].x ?? 0) +
        (dims.metrics?.cells[3].cellWidth ?? 0) -
        (dims.metrics?.cells[0].x ?? 0);
      const cellWidth = totalSpan / 4;
      expect(dims.metrics?.cells[1].x).toBeCloseTo((dims.metrics?.cells[0].x ?? 0) + cellWidth, 1);
    });

    it('shrinks chart-area top to accommodate metric bar', () => {
      const noMetrics = computeDimensions(
        baseSpec,
        { width: 800, height: 500 },
        emptyLegend,
        lightTheme,
      );
      const withMetrics = computeDimensions(
        { ...baseSpec, metrics: fourMetrics },
        { width: 800, height: 500 },
        emptyLegend,
        lightTheme,
      );

      expect(withMetrics.chartArea.height).toBeLessThan(noMetrics.chartArea.height);
      expect(withMetrics.margins.top).toBeGreaterThan(noMetrics.margins.top);
    });

    it('strips metric bar on narrow widths', () => {
      const spec: NormalizedChartSpec = { ...baseSpec, metrics: fourMetrics };
      const dims = computeDimensions(spec, { width: 400, height: 400 }, emptyLegend, lightTheme);
      expect(dims.metrics).toBeUndefined();

      // Top margin should match the no-metrics case (no leftover reservation).
      // Compared with a tolerance: the two paths reach the same number through
      // different float arithmetic, so they can differ in the last ULP.
      const noMetrics = computeDimensions(
        baseSpec,
        { width: 400, height: 400 },
        emptyLegend,
        lightTheme,
      );
      expect(dims.margins.top).toBeCloseTo(noMetrics.margins.top, 6);
    });

    it('strips metric bar when value text would overflow', () => {
      const oversizeMetrics = [
        { label: 'A', value: 'this is an extraordinarily long monetary value that cannot fit' },
        { label: 'B', value: 'another impossibly long string to force overflow detection' },
        { label: 'C', value: 'still more text that pushes well past the cell width' },
        { label: 'D', value: 'and one more lengthy figure for good measure here too' },
      ];
      const spec: NormalizedChartSpec = { ...baseSpec, metrics: oversizeMetrics };
      const dims = computeDimensions(spec, { width: 600, height: 400 }, emptyLegend, lightTheme);
      expect(dims.metrics).toBeUndefined();
    });

    it('returns undefined when metrics array is empty', () => {
      const spec: NormalizedChartSpec = { ...baseSpec, metrics: [] };
      const dims = computeDimensions(spec, { width: 800, height: 500 }, emptyLegend, lightTheme);
      expect(dims.metrics).toBeUndefined();
    });
  });

  it('avoids doubling axisMargin and legendGap when top legend is present', () => {
    const dimsWithTopLegend = computeDimensions(
      baseSpec,
      { width: 600, height: 400 },
      topLegend,
      lightTheme,
    );
    const dimsNoLegend = computeDimensions(
      baseSpec,
      { width: 600, height: 400 },
      emptyLegend,
      lightTheme,
    );

    // Without a top legend, the full topAxisGap (axisMargin + inlineTickOverhang)
    // separates chrome from chart area. With a top legend, legendGap already
    // provides separation, so only inlineTickOverhang is added (not the full
    // topAxisGap). This means the chart area gains back ~axisMargin (6px)
    // that would otherwise be redundant spacing.
    //
    // The top margin with legend includes: gapAbove(6) + legendHeight(28)
    // + legendGap(8) + inlineTickOverhang(17) instead of the no-legend
    // topAxisGap(23). Net: margin delta = 6 + 28 + 8 + 17 - 23 = 36px.
    // If axisMargin were doubling up: 6 + 28 + 8 + 23 - 23 = 42px.
    const topMarginDelta = dimsWithTopLegend.margins.top - dimsNoLegend.margins.top;
    expect(topMarginDelta).toBeLessThan(topLegend.bounds.height + legendGap(600) + 1);
    // With a legend present, the chart area should still be shorter
    expect(dimsWithTopLegend.chartArea.height).toBeLessThan(dimsNoLegend.chartArea.height);
  });

  it('returns effectiveAxisGap on the primary return path', () => {
    const overhang = lightTheme.fonts.sizes.axisTick + INLINE_Y_TICK_OFFSET;

    // With a top legend only the inline-tick overhang separates legend and
    // chart area (placeLegend consumes this to lift the legend above it).
    const withTopLegend = computeDimensions(
      baseSpec,
      { width: 600, height: 400 },
      topLegend,
      lightTheme,
    );
    expect(withTopLegend.effectiveAxisGap).toBe(overhang);

    // Without a top legend the full topAxisGap applies.
    const noLegend = computeDimensions(
      baseSpec,
      { width: 600, height: 400 },
      emptyLegend,
      lightTheme,
    );
    expect(noLegend.effectiveAxisGap).toBe(lightTheme.spacing.axisMargin + overhang);
  });

  it('returns effectiveAxisGap on the chrome-strip guardrail path', () => {
    // A cramped height forces the guardrail early-return with stripped chrome.
    const talkativeSpec: NormalizedChartSpec = {
      ...baseSpec,
      chrome: {
        title: { text: 'A chart title that occupies chrome space' },
        subtitle: { text: 'A subtitle that gets stripped in compact chrome' },
        source: { text: 'Source: somewhere' },
      },
    };
    const dims = computeDimensions(
      talkativeSpec,
      { width: 600, height: 120 },
      topLegend,
      lightTheme,
    );
    // Prove the guardrail fired: compact chrome drops the subtitle.
    expect(dims.chrome.subtitle).toBeUndefined();
    expect(dims.effectiveAxisGap).toBe(lightTheme.fonts.sizes.axisTick + INLINE_Y_TICK_OFFSET);
  });

  // A chrome block that eats too much of a fixed-height plot budget trips the
  // guardrail even when the chart area still clears the min-dimension floor.
  // 300x360 is tall enough that a no-chrome layout would leave ~274x238 of
  // plot (well above the 60x40 min), so the width/height triggers don't fire.
  // The long title/subtitle push pre-strip chrome past 40% of the 360 budget,
  // which is what actually flips full -> compact here.
  const plotEatingChrome = {
    title: {
      text: 'A fairly long chart title that wraps across several lines in a narrow container to consume vertical chrome space',
    },
    subtitle: {
      text: 'A supporting subtitle line that also wraps and adds even more chrome height in a narrow layout',
    },
  };

  it('trips the guardrail when chrome exceeds the plot-share cap (subtract mode)', () => {
    const spec: NormalizedChartSpec = { ...baseSpec, chrome: plotEatingChrome };
    const dims = computeDimensions(spec, { width: 300, height: 360 }, emptyLegend, lightTheme);

    // Chrome ate too much of the fixed-height budget: compact chrome drops the
    // subtitle and the strip flag is set for the tick-regeneration gate.
    expect(dims.chrome.subtitle).toBeUndefined();
    expect(dims.chromeStripped).toBe(true);
  });

  it('trips the guardrail at a normal height class, not just short containers', () => {
    // 380px height is a `normal` height class (> 350), so the responsive
    // strategy leaves chromeMode `full` on its own. The subtitle drop here comes
    // from the plot-share guardrail (chrome > 40% of the budget), proving the new
    // trigger is not merely piggybacking on the short-height compact path.
    const spec: NormalizedChartSpec = { ...baseSpec, chrome: plotEatingChrome };
    const dims = computeDimensions(spec, { width: 300, height: 380 }, emptyLegend, lightTheme);

    expect(dims.chromeStripped).toBe(true);
    expect(dims.chrome.subtitle).toBeUndefined();
  });

  it('leaves normal chrome intact in subtract mode (guardrail does not over-fire)', () => {
    // A short, single-line title well under 40% of the budget must NOT trip the
    // guardrail: the default path stays byte-identical for the common case.
    const spec: NormalizedChartSpec = {
      ...baseSpec,
      chrome: { title: { text: 'Short title' } },
    };
    const dims = computeDimensions(spec, { width: 600, height: 400 }, emptyLegend, lightTheme);

    expect(dims.chromeStripped).toBeFalsy();
    expect(dims.chrome.title?.text).toBe('Short title');
  });

  it('does not trip the plot-share guardrail in grow mode', () => {
    // Same spec, but grow mode gives the plot its full height budget, so the
    // plot-share check is gated off and chrome is preserved intact.
    const spec: NormalizedChartSpec = {
      ...baseSpec,
      chrome: plotEatingChrome,
      chromeLayout: 'grow',
    };
    const dims = computeDimensions(spec, { width: 300, height: 360 }, emptyLegend, lightTheme);

    expect(dims.chrome.subtitle?.text).toBe(plotEatingChrome.subtitle.text);
    expect(dims.chromeStripped).toBeFalsy();
  });

  it('grows the output SVG height in grow mode through the full compileChart pipeline', () => {
    // End-to-end guard: computeDimensions unit tests inject chromeLayout onto a
    // NormalizedChartSpec, which the real normalize step does not produce. This
    // test drives the actual pipeline (normalize -> layout -> output) so a
    // dropped chromeLayout field or an ungrown output dimension is caught.
    const spec = {
      mark: 'bar' as const,
      data: [
        { r: 'A', p: 16 },
        { r: 'B', p: 41 },
        { r: 'C', p: 73 },
        { r: 'D', p: 84 },
        { r: 'F', p: 90 },
      ],
      encoding: {
        x: { field: 'r', type: 'nominal' as const },
        y: { field: 'p', type: 'quantitative' as const },
      },
      chrome: {
        title:
          'A long headline that wraps to several lines on a narrow phone viewport and would otherwise compress the plot',
        subtitle: 'A supporting subtitle line that also wraps in the narrow layout here',
      },
    };
    const opts = { width: 340, height: 500 };

    const subtract = compileChart(spec, opts);
    const growSpec = compileChart({ ...spec, chromeLayout: 'grow' as const }, opts);
    const growOption = compileChart(spec, { ...opts, chromeLayout: 'grow' as const });

    // Default and explicit subtract leave the SVG at the requested height.
    expect(subtract.dimensions.height).toBe(500);
    // Spec-level grow grows the SVG past the budget by the chrome height.
    expect(growSpec.dimensions.height).toBeGreaterThan(subtract.dimensions.height);
    // Option-level grow reaches the same height (both surfaces work).
    expect(growOption.dimensions.height).toBe(growSpec.dimensions.height);
  });

  it('regenerates y-ticks against the post-strip plot when the guardrail fires (compileChart)', () => {
    // A long title exceeds 40% of the 400px budget in a narrow container, so
    // the guardrail strips chrome and the plot grows. The plan pinned y-ticks
    // against the pre-strip (shorter) plot; dims.chromeStripped tells compile
    // to drop them so computeAxes regenerates against the final chartArea.
    const spec = {
      mark: 'line' as const,
      data: [
        { date: '2020-01-01', value: 10 },
        { date: '2020-06-01', value: 55 },
        { date: '2021-01-01', value: 40 },
        { date: '2021-06-01', value: 90 },
        { date: '2022-01-01', value: 25 },
      ],
      encoding: {
        x: { field: 'date', type: 'temporal' as const },
        y: { field: 'value', type: 'quantitative' as const },
      },
      chrome: {
        title:
          'A very long chart title that will wrap across several lines in a narrow container and eat well over forty percent of the plot budget forcing the guardrail',
        subtitle:
          'A supporting subtitle that also occupies chrome vertical space in the narrow layout',
      },
    };
    const layout = compileChart(spec, { width: 320, height: 400 });

    // Guardrail fired: compact chrome dropped the subtitle.
    expect(layout.chrome.subtitle).toBeUndefined();
    // Y-ticks were regenerated for the final (taller) plot rather than frozen
    // at a degenerate min/max pair. A ~100px plot warrants several gridlines.
    expect(layout.axes.y?.ticks.length).toBeGreaterThanOrEqual(3);
    expect(layout.axes.y?.gridlines.length).toBeGreaterThanOrEqual(3);
  });

  it('carries maxLines to the compiled title and bounds reserved chrome height (compileChart)', () => {
    // Integration guard: chrome.title.style.maxLines must survive normalize ->
    // layout and land on the resolved element the renderer reads, and the
    // reserved chrome height must reflect the cap (fewer reserved lines -> a
    // taller plot than the same title uncapped).
    const longTitle =
      'A very long headline that would wrap to many lines on a narrow phone viewport indeed for sure now here we go';
    const opts = { width: 320, height: 500 };
    const capped = compileChart(
      {
        mark: 'bar' as const,
        data: [
          { r: 'A', p: 16 },
          { r: 'B', p: 41 },
          { r: 'C', p: 73 },
        ],
        encoding: {
          x: { field: 'r', type: 'nominal' as const },
          y: { field: 'p', type: 'quantitative' as const },
        },
        chrome: { title: { text: longTitle, style: { maxLines: 2 } } },
      },
      opts,
    );
    const uncapped = compileChart(
      {
        mark: 'bar' as const,
        data: [
          { r: 'A', p: 16 },
          { r: 'B', p: 41 },
          { r: 'C', p: 73 },
        ],
        encoding: {
          x: { field: 'r', type: 'nominal' as const },
          y: { field: 'p', type: 'quantitative' as const },
        },
        chrome: { title: { text: longTitle } },
      },
      opts,
    );

    // The cap reaches the resolved element the renderer truncates against.
    expect(capped.chrome.title?.maxLines).toBe(2);
    // Bounding the title to 2 lines reserves less top space, so the plot is
    // taller than the same title left to wrap freely.
    expect(capped.area.height).toBeGreaterThan(uncapped.area.height);
  });
});

describe('computeDimensions chromeLayout: grow', () => {
  const chromeSpec: NormalizedChartSpec = {
    ...baseSpec,
    chrome: {
      title: { text: 'Test Chart' },
      subtitle: { text: 'A subtitle that adds chrome height' },
    },
  };
  const size = { width: 600, height: 400 } as const;

  it('grows the plot area and SVG by the chrome height vs subtract', () => {
    const subtractDims = computeDimensions(
      { ...chromeSpec, chromeLayout: 'subtract' },
      size,
      emptyLegend,
      lightTheme,
    );
    const growDims = computeDimensions(
      { ...chromeSpec, chromeLayout: 'grow' },
      size,
      emptyLegend,
      lightTheme,
    );

    const chromeHeight = subtractDims.chrome.topHeight + subtractDims.chrome.bottomHeight;
    expect(chromeHeight).toBeGreaterThan(0);

    // Plot grows by the chrome height (never asserts chartArea === height).
    expect(growDims.chartArea.height).toBeGreaterThan(subtractDims.chartArea.height);
    expect(growDims.chartArea.height).toBeCloseTo(subtractDims.chartArea.height + chromeHeight, 0);

    // The final SVG total grows by the chrome height; subtract stays at height.
    expect(subtractDims.total.height).toBe(size.height);
    expect(growDims.total.height).toBeCloseTo(size.height + chromeHeight, 0);
  });

  it('defaults to subtract when chromeLayout is omitted', () => {
    const defaultDims = computeDimensions(chromeSpec, size, emptyLegend, lightTheme);
    const subtractDims = computeDimensions(
      { ...chromeSpec, chromeLayout: 'subtract' },
      size,
      emptyLegend,
      lightTheme,
    );

    expect(defaultDims.chartArea.height).toBe(subtractDims.chartArea.height);
    expect(defaultDims.total.height).toBe(subtractDims.total.height);
    expect(defaultDims.total.height).toBe(size.height);
  });
});
