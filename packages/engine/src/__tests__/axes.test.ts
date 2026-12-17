import type { AxisTick, Encoding } from '@opendata-ai/openchart-core';
import { estimateTextWidth } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import type { NormalizedChartSpec } from '../compiler/types';
import { computeAxes } from '../layout/axes';
import { computeScales } from '../layout/scales';
import { chartArea, fullStrategy, lineSpec, minimalStrategy, theme } from './axes.test-support';

describe('computeAxes', () => {
  it('produces x and y axes for a line chart', () => {
    const scales = computeScales(lineSpec, chartArea, lineSpec.data);
    const axes = computeAxes(scales, chartArea, fullStrategy, theme);

    // x runs along the bottom edge of the plot, y up the left edge.
    expect(axes.x!.start.y).toBe(chartArea.y + chartArea.height);
    expect(axes.x!.ticks.length).toBeGreaterThan(1);
    expect(axes.y!.start.x).toBe(chartArea.x);
    expect(axes.y!.ticks.length).toBeGreaterThan(1);
  });

  it('generates ticks for both axes', () => {
    const scales = computeScales(lineSpec, chartArea, lineSpec.data);
    const axes = computeAxes(scales, chartArea, fullStrategy, theme);

    expect(axes.x!.ticks.length).toBeGreaterThan(0);
    expect(axes.y!.ticks.length).toBeGreaterThan(0);
  });

  it('tick positions are within chart area', () => {
    const scales = computeScales(lineSpec, chartArea, lineSpec.data);
    const axes = computeAxes(scales, chartArea, fullStrategy, theme);

    for (const tick of axes.x!.ticks) {
      expect(tick.position).toBeGreaterThanOrEqual(chartArea.x - 1);
      expect(tick.position).toBeLessThanOrEqual(chartArea.x + chartArea.width + 1);
    }

    for (const tick of axes.y!.ticks) {
      expect(tick.position).toBeGreaterThanOrEqual(chartArea.y - 1);
      expect(tick.position).toBeLessThanOrEqual(chartArea.y + chartArea.height + 1);
    }
  });

  it('tick labels are formatted strings', () => {
    const scales = computeScales(lineSpec, chartArea, lineSpec.data);
    const axes = computeAxes(scales, chartArea, fullStrategy, theme);

    for (const tick of axes.y!.ticks) {
      expect(typeof tick.label).toBe('string');
      expect(tick.label.length).toBeGreaterThan(0);
    }
  });

  it('produces fewer ticks with minimal density', () => {
    const scales = computeScales(lineSpec, chartArea, lineSpec.data);
    const axesFull = computeAxes(scales, chartArea, fullStrategy, theme);
    const axesMinimal = computeAxes(scales, chartArea, minimalStrategy, theme);

    // Minimal should have fewer or equal ticks
    expect(axesMinimal.y!.ticks.length).toBeLessThanOrEqual(axesFull.y!.ticks.length);
  });

  it('y-axis has gridlines by default', () => {
    const scales = computeScales(lineSpec, chartArea, lineSpec.data);
    const axes = computeAxes(scales, chartArea, fullStrategy, theme);

    expect(axes.y!.gridlines.length).toBeGreaterThan(0);
  });

  it('axes have correct start/end positions', () => {
    const scales = computeScales(lineSpec, chartArea, lineSpec.data);
    const axes = computeAxes(scales, chartArea, fullStrategy, theme);

    // X axis sits at the bottom of the chart area
    expect(axes.x!.start.y).toBe(chartArea.y + chartArea.height);
    expect(axes.x!.end.y).toBe(chartArea.y + chartArea.height);

    // Y axis sits at the left of the chart area
    expect(axes.y!.start.x).toBe(chartArea.x);
    expect(axes.y!.end.x).toBe(chartArea.x);
  });

  // -------------------------------------------------------------------------
  // Height-aware y-axis tick reduction
  // -------------------------------------------------------------------------

  it('reduces y-axis ticks for very short chart areas (< 80px)', () => {
    const shortArea = { x: 50, y: 50, width: 500, height: 80 };
    const scales = computeScales(lineSpec, shortArea, lineSpec.data);
    const axesShort = computeAxes(scales, shortArea, fullStrategy, theme);

    // Very short chart area -- tick count clamped to at most 4
    expect(axesShort.y!.ticks.length).toBeLessThanOrEqual(4);
  });

  it('reduces y-axis ticks for medium-short chart areas (80-100px)', () => {
    const mediumArea = { x: 50, y: 50, width: 500, height: 160 };
    const tallArea = { x: 50, y: 50, width: 500, height: 400 };

    const scalesMedium = computeScales(lineSpec, mediumArea, lineSpec.data);
    const scalesTall = computeScales(lineSpec, tallArea, lineSpec.data);

    const axesMedium = computeAxes(scalesMedium, mediumArea, fullStrategy, theme);
    const axesTall = computeAxes(scalesTall, tallArea, fullStrategy, theme);

    // Medium height should have fewer ticks than a tall chart with same 'full' density
    expect(axesMedium.y!.ticks.length).toBeLessThanOrEqual(axesTall.y!.ticks.length);
  });

  it('does not increase y-axis ticks beyond base density for short charts', () => {
    const shortArea = { x: 50, y: 50, width: 500, height: 80 };
    const scales = computeScales(lineSpec, shortArea, lineSpec.data);

    // Strategy already says minimal - short height shouldn't change anything
    const axes = computeAxes(scales, shortArea, minimalStrategy, theme);
    expect(axes.y!.ticks.length).toBeLessThanOrEqual(4);
  });

  // -------------------------------------------------------------------------
  // Width-aware x-axis tick reduction
  // -------------------------------------------------------------------------

  it('reduces x-axis ticks for very narrow chart areas (< 150px)', () => {
    const narrowArea = { x: 50, y: 50, width: 100, height: 300 };
    const scales = computeScales(lineSpec, narrowArea, lineSpec.data);
    const axes = computeAxes(scales, narrowArea, fullStrategy, theme);

    // Width < 150 forces minimal density for x-axis
    expect(axes.x!.ticks.length).toBeLessThanOrEqual(4);
  });

  it('reduces x-axis ticks for medium-narrow chart areas (150-300px)', () => {
    const mediumArea = { x: 50, y: 50, width: 250, height: 300 };
    const wideArea = { x: 50, y: 50, width: 600, height: 300 };

    const scalesMedium = computeScales(lineSpec, mediumArea, lineSpec.data);
    const scalesWide = computeScales(lineSpec, wideArea, lineSpec.data);

    const axesMedium = computeAxes(scalesMedium, mediumArea, fullStrategy, theme);
    const axesWide = computeAxes(scalesWide, wideArea, fullStrategy, theme);

    expect(axesMedium.x!.ticks.length).toBeLessThanOrEqual(axesWide.x!.ticks.length);
  });

  // -------------------------------------------------------------------------
  // Both axes constrained simultaneously (thumbnail scenario)
  // -------------------------------------------------------------------------

  it('reduces ticks on both axes for thumbnail-sized charts', () => {
    const thumbnailArea = { x: 10, y: 10, width: 120, height: 80 };
    const fullArea = { x: 50, y: 50, width: 600, height: 400 };

    const scalesThumb = computeScales(lineSpec, thumbnailArea, lineSpec.data);
    const scalesFull = computeScales(lineSpec, fullArea, lineSpec.data);

    const axesThumb = computeAxes(scalesThumb, thumbnailArea, fullStrategy, theme);
    const axesFull = computeAxes(scalesFull, fullArea, fullStrategy, theme);

    // Both axes should have minimal ticks in a thumbnail
    expect(axesThumb.x!.ticks.length).toBeLessThanOrEqual(4);
    expect(axesThumb.y!.ticks.length).toBeLessThanOrEqual(4);

    // And fewer than full-size
    expect(axesThumb.x!.ticks.length).toBeLessThanOrEqual(axesFull.x!.ticks.length);
    expect(axesThumb.y!.ticks.length).toBeLessThanOrEqual(axesFull.y!.ticks.length);
  });

  // -------------------------------------------------------------------------
  // labelAngle propagation
  // -------------------------------------------------------------------------

  it('propagates labelAngle from encoding to x-axis layout', () => {
    const specWithAngle: NormalizedChartSpec = {
      ...lineSpec,
      markType: 'bar',
      markDef: { type: 'bar', orient: 'vertical' },
      data: [
        { cat: 'California', val: 10 },
        { cat: 'New York', val: 20 },
      ],
      encoding: {
        x: { field: 'cat', type: 'nominal', axis: { labelAngle: -90 } },
        y: { field: 'val', type: 'quantitative' },
      },
    };
    const scales = computeScales(specWithAngle, chartArea, specWithAngle.data);
    const axes = computeAxes(scales, chartArea, fullStrategy, theme);

    expect(axes.x!.tickAngle).toBe(-90);
  });

  it('leaves tickAngle undefined when not specified', () => {
    const scales = computeScales(lineSpec, chartArea, lineSpec.data);
    const axes = computeAxes(scales, chartArea, fullStrategy, theme);

    expect(axes.x!.tickAngle).toBeUndefined();
    expect(axes.y!.tickAngle).toBeUndefined();
  });

  it('propagates labelAngle to y-axis layout', () => {
    const specWithAngle: NormalizedChartSpec = {
      ...lineSpec,
      encoding: {
        x: { field: 'date', type: 'temporal' },
        y: { field: 'value', type: 'quantitative', axis: { labelAngle: -45 } },
      },
    };
    const scales = computeScales(specWithAngle, chartArea, specWithAngle.data);
    const axes = computeAxes(scales, chartArea, fullStrategy, theme);

    expect(axes.y!.tickAngle).toBe(-45);
  });
});

// ---------------------------------------------------------------------------
// Axis config expansion tests
// ---------------------------------------------------------------------------

describe('axis config properties', () => {
  it('uses title instead of deprecated label', () => {
    const spec: NormalizedChartSpec = {
      ...lineSpec,
      encoding: {
        x: { field: 'date', type: 'temporal', axis: { title: 'Year' } },
        y: { field: 'value', type: 'quantitative', axis: { title: 'Amount ($)' } },
      },
    };
    const scales = computeScales(spec, chartArea, spec.data);
    const axes = computeAxes(scales, chartArea, fullStrategy, theme);

    expect(axes.x!.label).toBe('Year');
    expect(axes.y!.label).toBe('Amount ($)');
  });

  it('propagates labelAngle to layout tickAngle', () => {
    const spec: NormalizedChartSpec = {
      ...lineSpec,
      encoding: {
        x: {
          field: 'date',
          type: 'temporal',
          axis: { labelAngle: -30 },
        },
        y: { field: 'value', type: 'quantitative' },
      },
    };
    const scales = computeScales(spec, chartArea, spec.data);
    const axes = computeAxes(scales, chartArea, fullStrategy, theme);

    expect(axes.x!.tickAngle).toBe(-30);
  });

  it('passes orient config to axis layout', () => {
    const spec: NormalizedChartSpec = {
      ...lineSpec,
      encoding: {
        x: { field: 'date', type: 'temporal', axis: { orient: 'top' } },
        y: { field: 'value', type: 'quantitative', axis: { orient: 'right' } },
      },
    };
    const scales = computeScales(spec, chartArea, spec.data);
    const axes = computeAxes(scales, chartArea, fullStrategy, theme);

    expect(axes.x!.orient).toBe('top');
    expect(axes.y!.orient).toBe('right');
  });

  it('passes domain and ticks visibility to axis layout', () => {
    const spec: NormalizedChartSpec = {
      ...lineSpec,
      encoding: {
        x: { field: 'date', type: 'temporal', axis: { domain: false, ticks: false } },
        y: { field: 'value', type: 'quantitative' },
      },
    };
    const scales = computeScales(spec, chartArea, spec.data);
    const axes = computeAxes(scales, chartArea, fullStrategy, theme);

    expect(axes.x!.domainLine).toBe(false);
    expect(axes.x!.tickMarks).toBe(false);
  });

  it('passes offset and padding configs to axis layout', () => {
    const spec: NormalizedChartSpec = {
      ...lineSpec,
      encoding: {
        x: {
          field: 'date',
          type: 'temporal',
          axis: { offset: 10, titlePadding: 8, labelPadding: 4 },
        },
        y: { field: 'value', type: 'quantitative' },
      },
    };
    const scales = computeScales(spec, chartArea, spec.data);
    const axes = computeAxes(scales, chartArea, fullStrategy, theme);

    expect(axes.x!.offset).toBe(10);
    expect(axes.x!.titlePadding).toBe(8);
    expect(axes.x!.labelPadding).toBe(4);
  });

  it('passes labelOverlap and labelFlush to axis layout', () => {
    const spec: NormalizedChartSpec = {
      ...lineSpec,
      encoding: {
        x: {
          field: 'date',
          type: 'temporal',
          axis: { labelOverlap: 'parity', labelFlush: true },
        },
        y: { field: 'value', type: 'quantitative' },
      },
    };
    const scales = computeScales(spec, chartArea, spec.data);
    const axes = computeAxes(scales, chartArea, fullStrategy, theme);

    expect(axes.x!.labelOverlap).toBe('parity');
    expect(axes.x!.labelFlush).toBe(true);
  });

  it('uses explicit tick values when provided', () => {
    const spec: NormalizedChartSpec = {
      ...lineSpec,
      encoding: {
        x: { field: 'date', type: 'temporal' },
        y: {
          field: 'value',
          type: 'quantitative',
          axis: { values: [0, 250, 500] },
        },
      },
    };
    const scales = computeScales(spec, chartArea, spec.data);
    const axes = computeAxes(scales, chartArea, fullStrategy, theme);

    // Should produce exactly 3 ticks matching our explicit values
    expect(axes.y!.ticks.length).toBe(3);
    expect(axes.y!.ticks[0].value).toBe(0);
    expect(axes.y!.ticks[1].value).toBe(250);
    expect(axes.y!.ticks[2].value).toBe(500);
  });

  it('defaults are undefined when axis config properties are not set', () => {
    const scales = computeScales(lineSpec, chartArea, lineSpec.data);
    const axes = computeAxes(scales, chartArea, fullStrategy, theme);

    // All new properties should be undefined when not set (except domainLine,
    // which defaults to false for non-grounded marks like line)
    expect(axes.x!.orient).toBeUndefined();
    expect(axes.x!.domainLine).toBe(false);
    expect(axes.x!.tickMarks).toBeUndefined();
    expect(axes.x!.offset).toBeUndefined();
    expect(axes.x!.titlePadding).toBeUndefined();
    expect(axes.x!.labelPadding).toBeUndefined();
    expect(axes.x!.labelOverlap).toBeUndefined();
    expect(axes.x!.labelFlush).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// Outer x tick labels stay inside the container
// ---------------------------------------------------------------------------

describe('x tick label edge clamping', () => {
  // Point scales run flush to the plot edges, so the last tick sits ON the
  // chart-area boundary; a centered label would spill past the SVG.
  const flushSpec: NormalizedChartSpec = {
    ...lineSpec,
    data: [
      { season: '2020-21', value: 100 },
      { season: '2021-22', value: 140 },
      { season: '2022-23', value: 120 },
      { season: '2023-24', value: 160 },
    ],
    encoding: {
      x: { field: 'season', type: 'ordinal' },
      y: { field: 'value', type: 'quantitative' },
    },
  };
  const totalWidth = 320;
  // Right margin of 4px: far narrower than half a "2023-24" label.
  const narrowArea = { x: 30, y: 10, width: totalWidth - 34, height: 200 };
  const dataContext = {
    data: flushSpec.data,
    encoding: flushSpec.encoding as Encoding,
    markType: 'line' as const,
    totalWidth,
  };

  const halfLabelWidth = (tick: AxisTick) =>
    estimateTextWidth(tick.label, theme.fonts.sizes.axisTick, theme.fonts.weights.normal) / 2;

  it('nudges the last label inward so it stays inside the container', () => {
    const scales = computeScales(flushSpec, narrowArea, flushSpec.data);
    const axes = computeAxes(scales, narrowArea, fullStrategy, theme, undefined, dataContext);

    const last = axes.x!.ticks[axes.x!.ticks.length - 1];
    // Flush: the tick itself still sits on the plot edge.
    expect(last.position).toBeCloseTo(narrowArea.x + narrowArea.width, 5);
    expect(last.labelPosition).toBeDefined();
    expect(last.labelPosition!).toBeLessThan(last.position);
    expect(last.labelPosition! + halfLabelWidth(last)).toBeLessThanOrEqual(totalWidth);
  });

  it('leaves labels that already fit alone', () => {
    const scales = computeScales(flushSpec, narrowArea, flushSpec.data);
    const axes = computeAxes(scales, narrowArea, fullStrategy, theme, undefined, dataContext);

    const interior = axes.x!.ticks.slice(1, -1);
    expect(interior.length).toBeGreaterThan(0);
    for (const tick of interior) {
      expect(tick.labelPosition).toBeUndefined();
    }
  });
});

describe('axis tickPosition', () => {
  it('defaults y-axis to inline for line charts', () => {
    const scales = computeScales(lineSpec, chartArea, lineSpec.data);
    const axes = computeAxes(scales, chartArea, fullStrategy, theme, undefined, {
      data: lineSpec.data,
      encoding: lineSpec.encoding,
      markType: 'line',
    });

    expect(axes.y!.tickPosition).toBe('inline');
    expect(axes.y!.domainLine).toBe(false);
    expect(axes.y!.tickMarks).toBe(false);
    expect(axes.x!.tickPosition).toBe('gutter');
  });

  it('defaults y-axis to inline for area charts', () => {
    const areaSpec: NormalizedChartSpec = {
      ...lineSpec,
      markType: 'area',
      markDef: { type: 'area' },
    };
    const scales = computeScales(areaSpec, chartArea, areaSpec.data);
    const axes = computeAxes(scales, chartArea, fullStrategy, theme, undefined, {
      data: areaSpec.data,
      encoding: areaSpec.encoding,
      markType: 'area',
    });

    expect(axes.y!.tickPosition).toBe('inline');
  });

  it('defaults y-axis to gutter when markType is unknown', () => {
    const scales = computeScales(lineSpec, chartArea, lineSpec.data);
    const axes = computeAxes(scales, chartArea, fullStrategy, theme);

    expect(axes.y!.tickPosition).toBe('gutter');
  });

  it('respects explicit user override on y-axis', () => {
    const overrideSpec: NormalizedChartSpec = {
      ...lineSpec,
      encoding: {
        ...lineSpec.encoding,
        y: { ...lineSpec.encoding.y!, axis: { tickPosition: 'gutter' } },
      },
    };
    const scales = computeScales(overrideSpec, chartArea, overrideSpec.data);
    const axes = computeAxes(scales, chartArea, fullStrategy, theme, undefined, {
      data: overrideSpec.data,
      encoding: overrideSpec.encoding,
      markType: 'line',
    });

    expect(axes.y!.tickPosition).toBe('gutter');
  });

  it('right-side y-axis stays gutter even on line charts', () => {
    const dualSpec: NormalizedChartSpec = {
      ...lineSpec,
      encoding: {
        ...lineSpec.encoding,
        y: { ...lineSpec.encoding.y!, axis: { orient: 'right' } },
      },
    };
    const scales = computeScales(dualSpec, chartArea, dualSpec.data);
    const axes = computeAxes(scales, chartArea, fullStrategy, theme, undefined, {
      data: dualSpec.data,
      encoding: dualSpec.encoding,
      markType: 'line',
    });

    expect(axes.y!.tickPosition).toBe('gutter');
  });
});

describe('axis extent and titlePosition', () => {
  it('emits x-axis extent for a basic line chart', () => {
    const scales = computeScales(lineSpec, chartArea, lineSpec.data);
    const axes = computeAxes(scales, chartArea, fullStrategy, theme);

    expect(axes.x!.extent).toBeGreaterThan(0);
    expect(axes.x!.extent).toBeLessThan(200);
  });

  it('extent is larger when axis has a title', () => {
    const specWithTitle: NormalizedChartSpec = {
      ...lineSpec,
      encoding: {
        ...lineSpec.encoding,
        x: { ...lineSpec.encoding.x, axis: { title: 'Year' } },
      },
    };
    const scales = computeScales(specWithTitle, chartArea, specWithTitle.data);
    const axesWithTitle = computeAxes(scales, chartArea, fullStrategy, theme);

    const scalesNoTitle = computeScales(lineSpec, chartArea, lineSpec.data);
    const axesNoTitle = computeAxes(scalesNoTitle, chartArea, fullStrategy, theme);

    expect(axesWithTitle.x!.extent).toBeGreaterThan(axesNoTitle.x!.extent!);
  });

  it('emits titlePosition for x-axis with title', () => {
    const specWithTitle: NormalizedChartSpec = {
      ...lineSpec,
      encoding: {
        ...lineSpec.encoding,
        x: { ...lineSpec.encoding.x, axis: { title: 'Year' } },
      },
    };
    const scales = computeScales(specWithTitle, chartArea, specWithTitle.data);
    const axes = computeAxes(scales, chartArea, fullStrategy, theme);

    expect(axes.x!.titlePosition).toBeDefined();
    expect(axes.x!.titlePosition!.x).toBeCloseTo(chartArea.x + chartArea.width / 2, 0);
    expect(axes.x!.titlePosition!.y).toBeGreaterThan(chartArea.y + chartArea.height);
  });

  it('emits titlePosition for y-axis with title', () => {
    const specWithYTitle: NormalizedChartSpec = {
      ...lineSpec,
      encoding: {
        ...lineSpec.encoding,
        y: { ...lineSpec.encoding.y, axis: { title: 'Value' } },
      },
    };
    const scales = computeScales(specWithYTitle, chartArea, specWithYTitle.data);
    const axes = computeAxes(scales, chartArea, fullStrategy, theme, undefined, {
      data: specWithYTitle.data,
      encoding: specWithYTitle.encoding as Encoding,
      skipX: false,
      skipY: false,
      markType: 'line',
      totalWidth: 600,
    });

    expect(axes.y!.titlePosition).toBeDefined();
    expect(axes.y!.titlePosition!.x).toBeLessThan(chartArea.x);
    expect(axes.y!.titlePosition!.angle).toBe(-90);
  });
});

it('separates two categorical endpoint labels in a compressed plot without moving ticks', () => {
  const spec: NormalizedChartSpec = {
    ...lineSpec,
    data: [
      { year: '2019', value: 1 },
      { year: '2024', value: 2 },
    ],
    encoding: {
      x: { field: 'year', type: 'ordinal' },
      y: { field: 'value', type: 'quantitative' },
    },
  };
  const area = { x: 150, y: 20, width: 18, height: 180 };
  const scales = computeScales(spec, area, spec.data);
  const axes = computeAxes(scales, area, fullStrategy, theme, undefined, {
    data: spec.data,
    encoding: spec.encoding as Encoding,
    markType: 'line',
    totalWidth: 320,
  });
  const [a, b] = axes.x!.ticks;
  expect(a.position).toBe(150);
  expect(b.position).toBe(168);
  const half = (tick: AxisTick) =>
    estimateTextWidth(
      tick.label,
      axes.x!.tickLabelStyle.fontSize,
      axes.x!.tickLabelStyle.fontWeight,
    ) / 2;
  expect((a.labelPosition ?? a.position) + half(a) + 5).toBeLessThanOrEqual(
    (b.labelPosition ?? b.position) - half(b),
  );
});
