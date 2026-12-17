import type { LegendLayout } from '@opendata-ai/openchart-core';
import { resolveTheme } from '@opendata-ai/openchart-core';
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

const rightLegend: LegendLayout = {
  ...emptyLegend,
  position: 'right',
  entries: [{ label: 'US', color: '#1b7fa3', shape: 'line' }],
  bounds: { x: 500, y: 0, width: 100, height: 200 },
};

describe('computeDimensions', () => {
  it('reserves space for right-positioned legend', () => {
    const withoutLegend = computeDimensions(
      baseSpec,
      { width: 600, height: 400 },
      emptyLegend,
      lightTheme,
    );
    const withLegend = computeDimensions(
      baseSpec,
      { width: 600, height: 400 },
      rightLegend,
      lightTheme,
    );

    expect(withLegend.chartArea.width).toBeLessThan(withoutLegend.chartArea.width);
  });

  it('reserves space for top-positioned legend', () => {
    const withoutLegend = computeDimensions(
      baseSpec,
      { width: 600, height: 400 },
      emptyLegend,
      lightTheme,
    );
    const withLegend = computeDimensions(
      baseSpec,
      { width: 600, height: 400 },
      topLegend,
      lightTheme,
    );

    expect(withLegend.chartArea.height).toBeLessThan(withoutLegend.chartArea.height);
  });

  it('tightens legend gap on narrow viewports', () => {
    const wideDims = computeDimensions(
      baseSpec,
      { width: 600, height: 400 },
      topLegend,
      lightTheme,
    );
    const narrowDims = computeDimensions(
      baseSpec,
      { width: 360, height: 400 },
      topLegend,
      lightTheme,
    );

    // Narrow viewport should have more chart height available (smaller legend gap)
    expect(narrowDims.chartArea.height).toBeGreaterThanOrEqual(wideDims.chartArea.height - 10);
  });

  it('reserves extra bottom space for a bottom legend so it sits below the x-axis', () => {
    // Defect-3 regression: bottom-positioned legends used to render in the
    // same band as the x-axis tick row. The reservation now flows through
    // chrome.bottomHeight (via bottomLegendReservation) so chrome stacks
    // below the legend band rather than colliding with it. The base bottom
    // margin already includes xAxisHeight, so the additional reservation
    // collapses to legendHeight + gap.
    const bottomLegend: LegendLayout = {
      ...emptyLegend,
      position: 'bottom',
      entries: [{ label: 'US', color: '#1b7fa3', shape: 'line' }],
      bounds: { x: 0, y: 0, width: 400, height: 28 },
    };

    const dimsNoLegend = computeDimensions(
      baseSpec,
      { width: 600, height: 400 },
      emptyLegend,
      lightTheme,
    );
    const dimsBottom = computeDimensions(
      baseSpec,
      { width: 600, height: 400 },
      bottomLegend,
      lightTheme,
    );

    // Reservation is legendHeight + gap, threaded through chrome.bottomHeight.
    const gap = legendGap(600);
    const expectedExtra = bottomLegend.bounds.height + gap;
    expect(dimsBottom.margins.bottom - dimsNoLegend.margins.bottom).toBeCloseTo(expectedExtra, 5);
    // The reservation lives on chrome.bottomHeight, not as a separate margin
    // delta, so renderers reading chrome.source.y get the legend offset baked
    // in for free.
    expect(dimsBottom.chrome.bottomHeight - dimsNoLegend.chrome.bottomHeight).toBeCloseTo(
      expectedExtra,
      5,
    );
  });
});

describe('bottom legend placement (defect-3 regression)', () => {
  it('places the bottom legend below the x-axis tick row, not over it', () => {
    // Multi-series area with explicit bottom legend should render the legend
    // beneath the x-axis ticks. Asserts:
    //   legend.bounds.y >= chartArea.y + chartArea.height + xAxisHeight + gap
    const spec = {
      mark: 'area' as const,
      data: [
        { year: '2020', value: 10, series: 'A' },
        { year: '2021', value: 20, series: 'A' },
        { year: '2022', value: 15, series: 'A' },
        { year: '2020', value: 8, series: 'B' },
        { year: '2021', value: 18, series: 'B' },
        { year: '2022', value: 12, series: 'B' },
        { year: '2020', value: 5, series: 'C' },
        { year: '2021', value: 12, series: 'C' },
        { year: '2022', value: 9, series: 'C' },
      ],
      encoding: {
        x: { field: 'year', type: 'temporal' as const },
        y: { field: 'value', type: 'quantitative' as const },
        color: { field: 'series', type: 'nominal' as const },
      },
      legend: { position: 'bottom' as const, show: true },
    };

    const layout = compileChart(spec, { width: 800, height: 500 });

    expect(layout.legend.entries.length).toBeGreaterThan(0);
    expect(layout.legend.position).toBe('bottom');

    // Recompute the gap the engine uses internally to make a tight assertion.
    const gap = legendGap(800);

    // Use the same axis-height fallback dimensions.ts uses for an unrotated
    // x-axis without an axis title (26px). Asserting `>=` means the legend
    // top is at or below the bottom of the x-axis tick row.
    const xAxisHeight = 26;
    const chartBottom = layout.area.y + layout.area.height;
    const minLegendY = chartBottom + xAxisHeight + gap;

    expect(layout.legend.bounds.y).toBeGreaterThanOrEqual(minLegendY - 0.5);
  });

  it('positions bottom chrome (source) below the bottom legend band', () => {
    // Follow-up regression: a bottom legend reserved space below the x-axis
    // tick row, but source/byline/footer chrome was still positioned via
    // chartBottom + xAxisExtent + chartToFooter, landing in the same band as
    // the legend swatches. Threading bottomLegendReservation into computeChrome
    // now shifts chrome.source.y so it stacks below the legend.
    const spec = {
      mark: 'area' as const,
      data: [
        { year: '2020', value: 10, series: 'A' },
        { year: '2021', value: 20, series: 'A' },
        { year: '2022', value: 15, series: 'A' },
        { year: '2020', value: 8, series: 'B' },
        { year: '2021', value: 18, series: 'B' },
        { year: '2022', value: 12, series: 'B' },
      ],
      encoding: {
        x: { field: 'year', type: 'temporal' as const },
        y: { field: 'value', type: 'quantitative' as const },
        color: { field: 'series', type: 'nominal' as const },
      },
      legend: { position: 'bottom' as const, show: true },
      chrome: {
        source: 'World Bank, 2024',
        byline: 'OpenChart Newsroom',
      },
    };

    const layout = compileChart(spec, { width: 800, height: 500 });

    // Sanity: legend and chrome both rendered.
    expect(layout.legend.position).toBe('bottom');
    expect(layout.legend.entries.length).toBeGreaterThan(0);
    expect(layout.chrome.source).toBeDefined();
    expect(layout.chrome.byline).toBeDefined();

    // Compute chrome's absolute y the same way the renderer does:
    // bottomOffset = chartBottom + xAxisExtent (= 26 for default unrotated x-axis).
    const xAxisExtent = 26;
    const bottomOffset = layout.area.y + layout.area.height + xAxisExtent;
    const sourceAbsoluteY = bottomOffset + layout.chrome.source!.y;
    const bylineAbsoluteY = bottomOffset + layout.chrome.byline!.y;

    // Legend's bottom edge.
    const legendBottom = layout.legend.bounds.y + layout.legend.bounds.height;

    // Source must land below the legend band, with at least a small gap
    // (chartToFooter ≈ 12px) for breathing room.
    expect(sourceAbsoluteY).toBeGreaterThan(legendBottom);
    expect(bylineAbsoluteY).toBeGreaterThan(sourceAbsoluteY);
  });

  // Guards issue 2 (narrow-width space efficiency). The responsive metrics
  // (scaled container padding, halved horizontal padding, collapsed legend/
  // chrome gaps below the compact breakpoint) already keep the plot area's
  // share of a phone-sized container within a couple of points of desktop.
  // These floors lock that in: if a future change stops scaling padding down
  // on narrow viewports, the plot share drops and the test fails.
  describe('plot-area share stays efficient at narrow widths', () => {
    const titledSpec: NormalizedChartSpec = {
      ...baseSpec,
      markType: 'bar',
      markDef: { type: 'bar' },
      encoding: {
        x: { field: 'date', type: 'nominal' },
        y: { field: 'value', type: 'quantitative' },
      },
      chrome: {
        title: { text: 'A representative chart title' },
        subtitle: { text: 'A subtitle line' },
        source: { text: 'Source: somewhere' },
      },
    };

    it('reserves at least 85% of container width for the plot at 375px', () => {
      const dims = computeDimensions(
        titledSpec,
        { width: 375, height: 500 },
        emptyLegend,
        lightTheme,
      );
      expect(dims.chartArea.width / 375).toBeGreaterThanOrEqual(0.85);
    });

    it('reserves at least 55% of container height for the plot at 375px', () => {
      const dims = computeDimensions(
        titledSpec,
        { width: 375, height: 500 },
        emptyLegend,
        lightTheme,
      );
      expect(dims.chartArea.height / 500).toBeGreaterThanOrEqual(0.55);
    });

    it('narrow plot width share is no worse than desktop', () => {
      // The v9 12px ticks this slack was tuned for. A wider 13px gutter costs
      // the 375px plot proportionally more, which the 85% floor above covers.
      const twelvePx = resolveTheme({ fonts: { sizes: { axisTick: 12 } } });
      const narrow = computeDimensions(
        titledSpec,
        { width: 375, height: 500 },
        emptyLegend,
        twelvePx,
      );
      const desktop = computeDimensions(
        titledSpec,
        { width: 700, height: 500 },
        emptyLegend,
        twelvePx,
      );
      // Narrow viewports must not waste more horizontal space than desktop:
      // the halved horizontal padding keeps the share on par (allow 2pt slack).
      expect(narrow.chartArea.width / 375).toBeGreaterThanOrEqual(
        desktop.chartArea.width / 700 - 0.02 - 1 / 375,
      );
    });
  });

  it('keeps the inline y-axis title inside the container on narrow, large-font charts', () => {
    // Regression (mobile): the inline y-tick fix reserved a narrow left margin,
    // but computeAxes still positioned the rotated y-title with the GUTTER
    // offset (tick-label width + viewport floor). On a phone at deck-scale
    // fonts that pushed the title's rotation center to x ≈ -1, clipping the
    // whole title off the left edge. The title offset now honors the inline
    // flag, so titlePosition.x stays a comfortable distance inside x = 0.
    const spec = {
      mark: { type: 'line' as const, point: true },
      data: [
        { year: '2009-10', pct: 94.2 },
        { year: '2015-16', pct: 93.8 },
        { year: '2020-21', pct: 95.0 },
      ],
      encoding: {
        x: { field: 'year', type: 'ordinal' as const },
        y: {
          field: 'pct',
          type: 'quantitative' as const,
          axis: { title: 'Kindergartners with 2-dose MMR', grid: true, format: '.0f' },
          scale: { domain: [90, 96], nice: false },
        },
      },
      theme: { fonts: { sizes: { body: 21, axisTick: 18 } } },
      chrome: { title: 'T', subtitle: 'S', source: 'Src' },
    };

    for (const width of [320, 360, 390]) {
      const layout = compileChart(spec, { width, height: 600 });
      const yAxis = layout.axes.y;
      expect(yAxis?.tickPosition).toBe('inline');
      const title = yAxis?.titlePosition;
      expect(title).toBeDefined();
      // The title is rotated -90° anchored middle; its glyph box straddles the
      // rotation center by ~half the title font. The left edge must stay on the
      // canvas (x >= 0). Assert the rotation center clears half a glyph.
      const halfGlyph = Math.ceil(layout.theme.fonts.sizes.body / 2);
      expect(title!.x - halfGlyph).toBeGreaterThanOrEqual(0);
    }
  });
});
