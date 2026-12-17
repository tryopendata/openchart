import type { LayoutStrategy } from '@opendata-ai/openchart-core';
import { adaptTheme } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { compileChart } from '../compile';
import type { NormalizedChartSpec } from '../compiler/types';
import { baseSpec, computeDimensions, emptyLegend, lightTheme } from './dimensions.test-support';

const darkTheme = adaptTheme(lightTheme);

describe('computeDimensions', () => {
  it('computes chart area within total dimensions', () => {
    const dims = computeDimensions(baseSpec, { width: 600, height: 400 }, emptyLegend, lightTheme);

    expect(dims.total).toEqual({ x: 0, y: 0, width: 600, height: 400 });
    expect(dims.chartArea.width).toBeLessThan(600);
    expect(dims.chartArea.height).toBeLessThan(400);
    expect(dims.chartArea.width).toBeGreaterThan(0);
    expect(dims.chartArea.height).toBeGreaterThan(0);
  });

  it('accounts for chrome height in chart area', () => {
    const noChrome: NormalizedChartSpec = { ...baseSpec, chrome: {} };
    const withChrome = baseSpec;

    const dimsNoChrome = computeDimensions(
      noChrome,
      { width: 600, height: 400 },
      emptyLegend,
      lightTheme,
    );
    const dimsWithChrome = computeDimensions(
      withChrome,
      { width: 600, height: 400 },
      emptyLegend,
      lightTheme,
    );

    // With chrome, the chart area should be shorter (less height available)
    expect(dimsWithChrome.chartArea.height).toBeLessThan(dimsNoChrome.chartArea.height);
    // Chrome should have nonzero top height
    expect(dimsWithChrome.chrome.topHeight).toBeGreaterThan(0);
  });

  it('reserves enough left margin for y-axis title to clear tick labels', () => {
    const specWithYTitle: NormalizedChartSpec = {
      ...baseSpec,
      encoding: {
        x: { field: 'date', type: 'temporal' },
        y: { field: 'value', type: 'quantitative', axis: { title: 'Share of districts' } },
      },
    };
    const specWithoutYTitle: NormalizedChartSpec = {
      ...baseSpec,
      encoding: {
        x: { field: 'date', type: 'temporal' },
        y: { field: 'value', type: 'quantitative' },
      },
    };

    const dimsWithTitle = computeDimensions(
      specWithYTitle,
      { width: 600, height: 400 },
      emptyLegend,
      lightTheme,
    );
    const dimsWithoutTitle = computeDimensions(
      specWithoutYTitle,
      { width: 600, height: 400 },
      emptyLegend,
      lightTheme,
    );

    // A chart with a y-axis title needs more left margin than one without
    expect(dimsWithTitle.margins.left).toBeGreaterThan(dimsWithoutTitle.margins.left);
    // The difference should be at least enough for the rotated title glyph
    // plus breathing room (halfGlyph ~7 + trailing pad 4 = 11px minimum)
    expect(dimsWithTitle.margins.left - dimsWithoutTitle.margins.left).toBeGreaterThanOrEqual(11);
  });

  it('y-axis title margin scales with tick label width (gutter ticks)', () => {
    // Bar chart: y-tick labels sit in a left gutter, so the title must clear
    // them. Wider tick labels ("2,000,000" vs "9") push the title further out.
    const barBase: NormalizedChartSpec = {
      ...baseSpec,
      markType: 'bar',
      markDef: { type: 'bar' },
    };
    const smallValues: NormalizedChartSpec = {
      ...barBase,
      data: [
        { cat: 'a', value: 5 },
        { cat: 'b', value: 9 },
      ],
      encoding: {
        x: { field: 'cat', type: 'nominal' },
        y: { field: 'value', type: 'quantitative', axis: { title: 'Count' } },
      },
    };
    const largeValues: NormalizedChartSpec = {
      ...barBase,
      data: [
        { cat: 'a', value: 1_500_000 },
        { cat: 'b', value: 2_000_000 },
      ],
      encoding: {
        x: { field: 'cat', type: 'nominal' },
        y: {
          field: 'value',
          type: 'quantitative',
          axis: { title: 'Revenue ($)', format: ',.0f' },
        },
      },
    };

    const dimsSmall = computeDimensions(
      smallValues,
      { width: 600, height: 400 },
      emptyLegend,
      lightTheme,
    );
    const dimsLarge = computeDimensions(
      largeValues,
      { width: 600, height: 400 },
      emptyLegend,
      lightTheme,
    );

    // Explicit format ",.0f" on large values produces "2,000,000" tick labels
    // that are much wider than the abbreviated "0.0" from small values,
    // so the y-axis title margin should grow to keep clearance
    expect(dimsLarge.margins.left).toBeGreaterThan(dimsSmall.margins.left);
  });

  it('y-axis title margin ignores tick label width for inline ticks (line)', () => {
    // Line chart with continuous y: tick labels render inline (above their
    // gridline inside the plot), not in a left gutter. The title only needs to
    // clear the chart edge, so wide tick values must NOT inflate the margin —
    // that dead padding is the exact bug this guards against.
    const smallValues: NormalizedChartSpec = {
      ...baseSpec,
      data: [
        { date: '2020-01-01', value: 5 },
        { date: '2021-01-01', value: 9 },
      ],
      encoding: {
        x: { field: 'date', type: 'temporal' },
        y: { field: 'value', type: 'quantitative', axis: { title: 'Count' } },
      },
    };
    const largeValues: NormalizedChartSpec = {
      ...baseSpec,
      data: [
        { date: '2020-01-01', value: 1_500_000 },
        { date: '2021-01-01', value: 2_000_000 },
      ],
      encoding: {
        x: { field: 'date', type: 'temporal' },
        y: {
          field: 'value',
          type: 'quantitative',
          axis: { title: 'Revenue ($)', format: ',.0f' },
        },
      },
    };

    const dimsSmall = computeDimensions(
      smallValues,
      { width: 600, height: 400 },
      emptyLegend,
      lightTheme,
    );
    const dimsLarge = computeDimensions(
      largeValues,
      { width: 600, height: 400 },
      emptyLegend,
      lightTheme,
    );

    expect(dimsLarge.margins.left).toBe(dimsSmall.margins.left);
  });

  it('reserves gutter margin when an explicit band scale forces gutter ticks (line)', () => {
    // A line chart's y-tick position is decided by the RESOLVED scale type, not
    // the field type. An explicit `scale.type: 'band'` on a quantitative field
    // resolves to a categorical (gutter) axis, so computeAxes draws a gutter
    // title. The margin reservation must agree — reserving the inline (narrow)
    // margin here would let the title collide with the gutter tick labels.
    const bandScaleLine: NormalizedChartSpec = {
      ...baseSpec,
      data: [
        { date: '2020-01-01', value: 1_500_000 },
        { date: '2021-01-01', value: 2_000_000 },
      ],
      encoding: {
        x: { field: 'date', type: 'temporal' },
        y: {
          field: 'value',
          type: 'quantitative',
          scale: { type: 'band' },
          axis: { title: 'Revenue ($)', format: ',.0f' },
        },
      },
    };
    const inlineLine: NormalizedChartSpec = {
      ...baseSpec,
      data: [
        { date: '2020-01-01', value: 1_500_000 },
        { date: '2021-01-01', value: 2_000_000 },
      ],
      encoding: {
        x: { field: 'date', type: 'temporal' },
        y: {
          field: 'value',
          type: 'quantitative',
          axis: { title: 'Revenue ($)', format: ',.0f' },
        },
      },
    };

    const bandDims = computeDimensions(
      bandScaleLine,
      { width: 600, height: 400 },
      emptyLegend,
      lightTheme,
    );
    const inlineDims = computeDimensions(
      inlineLine,
      { width: 600, height: 400 },
      emptyLegend,
      lightTheme,
    );

    // The gutter (band-scale) reservation includes the wide tick-label width, so
    // it must exceed the inline reservation that omits it.
    expect(bandDims.margins.left).toBeGreaterThan(inlineDims.margins.left);
  });

  it('applies dark mode theme adaptation', () => {
    const lightDims = computeDimensions(
      baseSpec,
      { width: 600, height: 400 },
      emptyLegend,
      lightTheme,
    );
    const darkDims = computeDimensions(
      baseSpec,
      { width: 600, height: 400, darkMode: true },
      emptyLegend,
      darkTheme,
    );

    expect(lightDims.theme.isDark).toBe(false);
    expect(darkDims.theme.isDark).toBe(true);
    // Both modes use transparent background — the dark adaptation changes text/axis
    // colors while keeping transparency so the host surface shows through.
    expect(darkDims.theme.colors.background).toBe('transparent');
    expect(lightDims.theme.colors.background).toBe('transparent');
    // Dark mode uses a different text color
    expect(darkDims.theme.colors.text).not.toBe(lightDims.theme.colors.text);
  });

  it('prevents negative chart area dimensions', () => {
    // Tiny container
    const dims = computeDimensions(baseSpec, { width: 50, height: 30 }, emptyLegend, lightTheme);
    expect(dims.chartArea.width).toBeGreaterThanOrEqual(0);
    expect(dims.chartArea.height).toBeGreaterThanOrEqual(0);
  });

  it('reserves extra bottom space for rotated x-axis labels', () => {
    const rotatedSpec: NormalizedChartSpec = {
      ...baseSpec,
      markType: 'bar',
      markDef: { type: 'bar', orient: 'vertical' },
      data: [
        { category: 'California', value: 10 },
        { category: 'New York', value: 20 },
        { category: 'Massachusetts', value: 15 },
      ],
      encoding: {
        x: { field: 'category', type: 'nominal', axis: { labelAngle: -90 } },
        y: { field: 'value', type: 'quantitative' },
      },
    };
    const normalSpec: NormalizedChartSpec = {
      ...baseSpec,
      markType: 'bar',
      markDef: { type: 'bar', orient: 'vertical' },
      data: rotatedSpec.data,
      encoding: {
        x: { field: 'category', type: 'nominal' },
        y: { field: 'value', type: 'quantitative' },
      },
    };

    const dimsRotated = computeDimensions(
      rotatedSpec,
      { width: 600, height: 400 },
      emptyLegend,
      lightTheme,
    );
    const dimsNormal = computeDimensions(
      normalSpec,
      { width: 600, height: 400 },
      emptyLegend,
      lightTheme,
    );

    // Rotated labels should reserve more bottom space, shrinking the chart area
    expect(dimsRotated.chartArea.height).toBeLessThan(dimsNormal.chartArea.height);
    expect(dimsRotated.margins.bottom).toBeGreaterThan(dimsNormal.margins.bottom);
  });

  it('does not change bottom space for small tick angles', () => {
    const smallAngleSpec: NormalizedChartSpec = {
      ...baseSpec,
      encoding: {
        x: { field: 'date', type: 'temporal', axis: { labelAngle: 5 } },
        y: { field: 'value', type: 'quantitative' },
      },
    };

    const dimsSmall = computeDimensions(
      smallAngleSpec,
      { width: 600, height: 400 },
      emptyLegend,
      lightTheme,
    );
    const dimsNone = computeDimensions(
      baseSpec,
      { width: 600, height: 400 },
      emptyLegend,
      lightTheme,
    );

    // Small angles (< 10 degrees) should not trigger rotated label logic
    expect(dimsSmall.margins.bottom).toBe(dimsNone.margins.bottom);
  });

  it('keeps plot margins independent of annotation placement and visibility', () => {
    const specWithAnnotations: NormalizedChartSpec = {
      ...baseSpec,
      annotations: [{ type: 'text', x: '2021-01-01', y: 20, text: 'Right-edge annotation' }],
    };

    const inlineStrategy: LayoutStrategy = {
      labelMode: 'all',
      legendPosition: 'right',
      annotationPosition: 'inline',
      axisLabelDensity: 'full',
    };
    const tooltipOnlyStrategy: LayoutStrategy = {
      labelMode: 'none',
      legendPosition: 'top',
      annotationPosition: 'tooltip-only',
      axisLabelDensity: 'minimal',
    };

    const dimsInline = computeDimensions(
      specWithAnnotations,
      { width: 600, height: 400 },
      emptyLegend,
      lightTheme,
      inlineStrategy,
    );
    const dimsTooltipOnly = computeDimensions(
      specWithAnnotations,
      { width: 600, height: 400 },
      emptyLegend,
      lightTheme,
      tooltipOnlyStrategy,
    );
    const dimsNoAnnotations = computeDimensions(
      baseSpec,
      { width: 600, height: 400 },
      emptyLegend,
      lightTheme,
    );

    // Inline callouts no longer change the data coordinate space
    expect(dimsInline.margins.right).toBe(dimsNoAnnotations.margins.right);
    // Tooltip-only should NOT reserve extra margin (annotations are hidden)
    expect(dimsTooltipOnly.margins.right).toBe(dimsNoAnnotations.margins.right);
  });

  it('clamps y-axis label margin on narrow containers to preserve chart area', () => {
    const longLabelSpec: NormalizedChartSpec = {
      ...baseSpec,
      markType: 'bar',
      markDef: { type: 'bar' },
      data: [
        {
          category: 'This is a very long category label that would consume lots of space',
          value: 10,
        },
        { category: 'Another extremely verbose category name', value: 20 },
      ],
      encoding: {
        x: { field: 'value', type: 'quantitative' },
        y: { field: 'category', type: 'nominal' },
      },
    };

    const narrowDims = computeDimensions(
      longLabelSpec,
      { width: 350, height: 300 },
      emptyLegend,
      lightTheme,
    );

    // On narrow viewports, left margin should be clamped so the chart area
    // retains at least ~45% of the container width
    expect(narrowDims.chartArea.width).toBeGreaterThanOrEqual(350 * 0.4);
  });

  it('exposes xAxisHeight on the layout dimensions', () => {
    const dims = computeDimensions(baseSpec, { width: 600, height: 400 }, emptyLegend, lightTheme);
    // Default x-axis (no rotation, no title): 26px reservation.
    expect(dims.xAxisHeight).toBeGreaterThan(0);
  });
});

describe('radial chart horizontal centering', () => {
  const arcSpec = {
    mark: 'arc' as const,
    data: [
      { category: 'A', value: 23 },
      { category: 'B', value: 30 },
      { category: 'C', value: 16 },
    ],
    encoding: {
      color: { field: 'category', type: 'nominal' as const },
      theta: { field: 'value', type: 'quantitative' as const },
    },
  };

  it('centers the plot box in the figure', () => {
    // Regression guard for the arc off-centering that the right-legend default
    // caused: the gutter reserved for a right-hand legend skewed the plot box
    // left, and the arc then centered correctly inside a box that was itself
    // off-center (475 of a 1000px figure). Any future change that reserves
    // asymmetric horizontal margins for a radial chart trips this.
    const width = 1000;
    const layout = compileChart(arcSpec, { width, height: 500 });
    const { x, width: areaWidth } = layout.area;
    const leftGap = x;
    const rightGap = width - x - areaWidth;
    expect(rightGap).toBeCloseTo(leftGap, 0);
    expect(x + areaWidth / 2).toBeCloseTo(width / 2, 0);
  });

  it('centers the arc mark on the figure midline', () => {
    const width = 1000;
    const layout = compileChart(arcSpec, { width, height: 500 });
    const arc = layout.marks.find((m) => m.type === 'arc');
    expect(arc).toBeDefined();
    expect((arc as { center: { x: number } }).center.x).toBeCloseTo(width / 2, 0);
  });
});
