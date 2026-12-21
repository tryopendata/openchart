/** computeAnnotations: range annotation rects, labels and band, point and linear scale extents. */
import type { ScaleBand, ScalePoint } from 'd3-scale';
import { describe, expect, it } from 'vitest';
import type { NormalizedChartSpec } from '../../compiler/types';
import { computeScales } from '../../layout/scales';
import { computeAnnotations } from '../compute';
import { heuristicMeasure as annotationMeasureForTest } from '../geometry';
import { resolvePosition } from '../position';
import { chartArea, fullStrategy, makeSpec } from './annotations.test-support';

describe('computeAnnotations', () => {
  describe('range annotations', () => {
    it('resolves x-range annotation to a rect', () => {
      const spec = makeSpec([
        { type: 'range', x1: '2020-01-01', x2: '2021-01-01', label: 'Period' },
      ]);
      const scales = computeScales(spec, chartArea, spec.data);
      const annotations = computeAnnotations(spec, {
        scales: scales,
        chartArea: chartArea,
        strategy: fullStrategy,
        isDark: false,
        obstacles: [],
        svg: { width: chartArea.x + chartArea.width, height: chartArea.y + chartArea.height },
        measure: annotationMeasureForTest,
      });

      expect(annotations).toHaveLength(1);
      expect(annotations[0].type).toBe('range');
      expect(annotations[0].rect).toBeDefined();
      expect(annotations[0].rect!.width).toBeGreaterThan(0);
      // Height should span the full chart area for x-only range
      expect(annotations[0].rect!.height).toBe(chartArea.height);
    });

    it('range annotation has a label', () => {
      const spec = makeSpec([
        { type: 'range', x1: '2020-01-01', x2: '2021-01-01', label: 'Recession' },
      ]);
      const scales = computeScales(spec, chartArea, spec.data);
      const annotations = computeAnnotations(spec, {
        scales: scales,
        chartArea: chartArea,
        strategy: fullStrategy,
        isDark: false,
        obstacles: [],
        svg: { width: chartArea.x + chartArea.width, height: chartArea.y + chartArea.height },
        measure: annotationMeasureForTest,
      });

      expect(annotations[0].label).toBeDefined();
      expect(annotations[0].label!.text).toBe('Recession');
    });

    it('range label defaults to 12px / weight 500', () => {
      const spec = makeSpec([
        { type: 'range', x1: '2020-01-01', x2: '2021-01-01', label: 'Period' },
      ]);
      const scales = computeScales(spec, chartArea, spec.data);
      const annotations = computeAnnotations(spec, {
        scales: scales,
        chartArea: chartArea,
        strategy: fullStrategy,
        isDark: false,
        obstacles: [],
        svg: { width: chartArea.x + chartArea.width, height: chartArea.y + chartArea.height },
        measure: annotationMeasureForTest,
      });

      expect(annotations[0].label!.style.fontSize).toBe(12);
      expect(annotations[0].label!.style.fontWeight).toBe(500);
    });

    it('range label honors fontSize and fontWeight overrides', () => {
      const spec = makeSpec([
        {
          type: 'range',
          x1: '2020-01-01',
          x2: '2021-01-01',
          label: 'Period',
          fontSize: 19,
          fontWeight: 600,
        },
      ]);
      const scales = computeScales(spec, chartArea, spec.data);
      const annotations = computeAnnotations(spec, {
        scales: scales,
        chartArea: chartArea,
        strategy: fullStrategy,
        isDark: false,
        obstacles: [],
        svg: { width: chartArea.x + chartArea.width, height: chartArea.y + chartArea.height },
        measure: annotationMeasureForTest,
      });

      expect(annotations[0].label!.style.fontSize).toBe(19);
      expect(annotations[0].label!.style.fontWeight).toBe(600);
    });

    it('range has fill and opacity', () => {
      const spec = makeSpec([
        {
          type: 'range',
          x1: '2020-01-01',
          x2: '2021-01-01',
          fill: '#ff0000',
          opacity: 0.2,
        },
      ]);
      const scales = computeScales(spec, chartArea, spec.data);
      const annotations = computeAnnotations(spec, {
        scales: scales,
        chartArea: chartArea,
        strategy: fullStrategy,
        isDark: false,
        obstacles: [],
        svg: { width: chartArea.x + chartArea.width, height: chartArea.y + chartArea.height },
        measure: annotationMeasureForTest,
      });

      expect(annotations[0].fill).toBe('#ff0000');
      expect(annotations[0].opacity).toBe(0.2);
    });

    it('uses default fill and opacity when not specified', () => {
      const spec = makeSpec([{ type: 'range', x1: '2020-01-01', x2: '2021-01-01' }]);
      const scales = computeScales(spec, chartArea, spec.data);
      const annotations = computeAnnotations(spec, {
        scales: scales,
        chartArea: chartArea,
        strategy: fullStrategy,
        isDark: false,
        obstacles: [],
        svg: { width: chartArea.x + chartArea.width, height: chartArea.y + chartArea.height },
        measure: annotationMeasureForTest,
      });

      expect(annotations[0].fill).toBeDefined();
      expect(annotations[0].opacity).toBeDefined();
    });

    it('interpolates range position for values between ordinal data points', () => {
      const ordinalSpec: NormalizedChartSpec = {
        markType: 'line',
        markDef: { type: 'line' },
        data: [
          { year: '2005', value: 10 },
          { year: '2007', value: 20 },
          { year: '2009', value: 30 },
          { year: '2012', value: 40 },
        ],
        encoding: {
          x: { field: 'year', type: 'ordinal' },
          y: { field: 'value', type: 'quantitative' },
        },
        chrome: {},
        annotations: [{ type: 'range', x1: '2008', x2: '2010', label: 'Interpolated' }],
        responsive: true,
        theme: {},
        darkMode: 'off',
        labels: { density: 'auto', format: '' },
      };
      const scales = computeScales(ordinalSpec, chartArea, ordinalSpec.data);
      const annotations = computeAnnotations(ordinalSpec, {
        scales: scales,
        chartArea: chartArea,
        strategy: fullStrategy,
        isDark: false,
        obstacles: [],
        svg: { width: chartArea.x + chartArea.width, height: chartArea.y + chartArea.height },
        measure: annotationMeasureForTest,
      });

      expect(annotations).toHaveLength(1);
      expect(annotations[0].rect).toBeDefined();
      expect(annotations[0].rect!.width).toBeGreaterThan(0);

      // Also verify the interpolated range sits between the known data points
      const rangeWithKnownPoints: NormalizedChartSpec = {
        ...ordinalSpec,
        annotations: [{ type: 'range', x1: '2007', x2: '2012', label: 'Known' }],
      };
      const knownAnnotations = computeAnnotations(rangeWithKnownPoints, {
        scales: scales,
        chartArea: chartArea,
        strategy: fullStrategy,
        isDark: false,
        obstacles: [],
        svg: { width: chartArea.x + chartArea.width, height: chartArea.y + chartArea.height },
        measure: annotationMeasureForTest,
      });
      // The interpolated range (2008-2010) should be narrower than and inside (2007-2012)
      expect(annotations[0].rect!.width).toBeLessThan(knownAnnotations[0].rect!.width);
      expect(annotations[0].rect!.x).toBeGreaterThan(knownAnnotations[0].rect!.x);
    });

    it('clamps interpolation for values outside the ordinal domain range', () => {
      const ordinalSpec: NormalizedChartSpec = {
        markType: 'line',
        markDef: { type: 'line' },
        data: [
          { year: '2005', value: 10 },
          { year: '2007', value: 20 },
          { year: '2009', value: 30 },
        ],
        encoding: {
          x: { field: 'year', type: 'ordinal' },
          y: { field: 'value', type: 'quantitative' },
        },
        chrome: {},
        annotations: [{ type: 'range', x1: '2003', x2: '2011', label: 'Outside range' }],
        responsive: true,
        theme: {},
        darkMode: 'off',
        labels: { density: 'auto', format: '' },
      };
      const scales = computeScales(ordinalSpec, chartArea, ordinalSpec.data);
      const annotations = computeAnnotations(ordinalSpec, {
        scales: scales,
        chartArea: chartArea,
        strategy: fullStrategy,
        isDark: false,
        obstacles: [],
        svg: { width: chartArea.x + chartArea.width, height: chartArea.y + chartArea.height },
        measure: annotationMeasureForTest,
      });

      expect(annotations).toHaveLength(1);
      expect(annotations[0].rect).toBeDefined();
      expect(annotations[0].rect!.width).toBeGreaterThan(0);
    });

    it('returns null for non-numeric ordinal domain values', () => {
      const catSpec: NormalizedChartSpec = {
        markType: 'bar',
        markDef: { type: 'bar', orient: 'vertical' },
        data: [
          { category: 'Jan', value: 10 },
          { category: 'Feb', value: 20 },
          { category: 'Mar', value: 30 },
        ],
        encoding: {
          x: { field: 'category', type: 'ordinal' },
          y: { field: 'value', type: 'quantitative' },
        },
        chrome: {},
        annotations: [{ type: 'range', x1: 'Jan-15', x2: 'Feb-15', label: 'Non-numeric' }],
        responsive: true,
        theme: {},
        darkMode: 'off',
        labels: { density: 'auto', format: '' },
      };
      const scales = computeScales(catSpec, chartArea, catSpec.data);
      const annotations = computeAnnotations(catSpec, {
        scales: scales,
        chartArea: chartArea,
        strategy: fullStrategy,
        isDark: false,
        obstacles: [],
        svg: { width: chartArea.x + chartArea.width, height: chartArea.y + chartArea.height },
        measure: annotationMeasureForTest,
      });

      // Non-numeric domain can't interpolate, annotation is dropped
      expect(annotations).toHaveLength(0);
    });

    it('two adjacent point-scale ranges have a non-zero pixel gap between them', () => {
      // Regression: ranges ending/starting at point-scale centers would share the same
      // pixel boundary, visually merging. resolvePositionEdge now extends each range
      // by half a step so adjacent ranges are truly separated.
      const ordinalSpec: NormalizedChartSpec = {
        markType: 'line',
        markDef: { type: 'line' },
        data: [
          { year: '2006', value: 10 },
          { year: '2008', value: 20 },
          { year: '2010', value: 30 },
          { year: '2012', value: 40 },
          { year: '2020', value: 50 },
          { year: '2022', value: 60 },
        ],
        encoding: {
          x: { field: 'year', type: 'ordinal' },
          y: { field: 'value', type: 'quantitative' },
        },
        chrome: {},
        annotations: [
          { type: 'range', x1: '2008', x2: '2010', label: 'First range' },
          { type: 'range', x1: '2020', x2: '2022', label: 'Second range' },
        ],
        responsive: true,
        theme: {},
        darkMode: 'off',
        labels: { density: 'auto', format: '' },
      };
      const scales = computeScales(ordinalSpec, chartArea, ordinalSpec.data);
      const annotations = computeAnnotations(ordinalSpec, {
        scales: scales,
        chartArea: chartArea,
        strategy: fullStrategy,
        isDark: false,
        obstacles: [],
        svg: { width: chartArea.x + chartArea.width, height: chartArea.y + chartArea.height },
        measure: annotationMeasureForTest,
      });

      expect(annotations).toHaveLength(2);
      const rect1 = annotations[0].rect!;
      const rect2 = annotations[1].rect!;

      // First range must end before second range starts (non-zero gap)
      expect(rect1.x + rect1.width).toBeLessThan(rect2.x);
    });

    it('single range on point-scale ordinal x covers at least a full step', () => {
      // A range spanning a single domain value should be at least step-wide,
      // since resolvePositionEdge extends by half a step on each side.
      const domainValues = ['2006', '2008', '2010', '2012'];
      const ordinalSpec: NormalizedChartSpec = {
        markType: 'line',
        markDef: { type: 'line' },
        data: domainValues.map((year, i) => ({ year, value: i * 10 })),
        encoding: {
          x: { field: 'year', type: 'ordinal' },
          y: { field: 'value', type: 'quantitative' },
        },
        chrome: {},
        annotations: [{ type: 'range', x1: '2008', x2: '2010', label: 'Single step' }],
        responsive: true,
        theme: {},
        darkMode: 'off',
        labels: { density: 'auto', format: '' },
      };
      const scales = computeScales(ordinalSpec, chartArea, ordinalSpec.data);
      const annotations = computeAnnotations(ordinalSpec, {
        scales: scales,
        chartArea: chartArea,
        strategy: fullStrategy,
        isDark: false,
        obstacles: [],
        svg: { width: chartArea.x + chartArea.width, height: chartArea.y + chartArea.height },
        measure: annotationMeasureForTest,
      });

      expect(annotations).toHaveLength(1);
      const rect = annotations[0].rect!;

      // step = chartArea.width / (numPoints - 1) roughly. With 4 points and default 0.5 padding,
      // the step on a point scale = width / (n - 1 + 2*padding) -- but the key property is that
      // the range width should be at least as wide as the distance between two domain centers.
      const xScale = scales.x!.scale as ScalePoint<string>;
      const step = xScale.step();
      expect(rect.width).toBeGreaterThanOrEqual(step);
    });

    it('band-scale (bar chart) range covers full bands, not band centers', () => {
      // On a bar chart the x scale is a band scale. resolvePositionEdge extends from the
      // center (what resolvePosition returns) to the band edge.
      const barSpec: NormalizedChartSpec = {
        markType: 'bar',
        markDef: { type: 'bar', orient: 'vertical' },
        data: [
          { year: '2008', value: 10 },
          { year: '2010', value: 20 },
          { year: '2012', value: 30 },
          { year: '2014', value: 40 },
        ],
        encoding: {
          x: { field: 'year', type: 'ordinal' },
          y: { field: 'value', type: 'quantitative' },
        },
        chrome: {},
        annotations: [{ type: 'range', x1: '2010', x2: '2012', label: 'Band range' }],
        responsive: true,
        theme: {},
        darkMode: 'off',
        labels: { density: 'auto', format: '' },
      };
      const scales = computeScales(barSpec, chartArea, barSpec.data);
      const annotations = computeAnnotations(barSpec, {
        scales: scales,
        chartArea: chartArea,
        strategy: fullStrategy,
        isDark: false,
        obstacles: [],
        svg: { width: chartArea.x + chartArea.width, height: chartArea.y + chartArea.height },
        measure: annotationMeasureForTest,
      });

      expect(annotations).toHaveLength(1);
      const rect = annotations[0].rect!;

      const bandScale = scales.x!.scale as ScaleBand<string>;
      const bandwidth = bandScale.bandwidth();
      const x1BandStart = bandScale('2010')!;
      const x2BandStart = bandScale('2012')!;

      // Left edge should be at the start of the 2010 band (not the center)
      expect(rect.x).toBeCloseTo(x1BandStart, 1);
      // Right edge should be at the end of the 2012 band
      expect(rect.x + rect.width).toBeCloseTo(x2BandStart + bandwidth, 1);
    });

    it('extendToEdges:false anchors a point-scale range at data point centers', () => {
      // With extendToEdges:false the band starts/ends exactly at the first/last
      // data point centers instead of extending half a step to the plot edge.
      // A line/area mark's point scale has no outer padding by default (the
      // trend should run flush to the axis, not float with scatter-style
      // margin), so here the first/last centers land exactly on the plot edges
      // rather than inset from them.
      const domainValues = ['2006', '2008', '2010', '2012'];
      const ordinalSpec: NormalizedChartSpec = {
        markType: 'line',
        markDef: { type: 'line' },
        data: domainValues.map((year, i) => ({ year, value: i * 10 })),
        encoding: {
          x: { field: 'year', type: 'ordinal' },
          y: { field: 'value', type: 'quantitative' },
        },
        chrome: {},
        annotations: [{ type: 'range', x1: '2006', x2: '2012', extendToEdges: false }],
        responsive: true,
        theme: {},
        darkMode: 'off',
        labels: { density: 'auto', format: '' },
      };
      const scales = computeScales(ordinalSpec, chartArea, ordinalSpec.data);
      const annotations = computeAnnotations(ordinalSpec, {
        scales: scales,
        chartArea: chartArea,
        strategy: fullStrategy,
        isDark: false,
        obstacles: [],
        svg: { width: chartArea.x + chartArea.width, height: chartArea.y + chartArea.height },
        measure: annotationMeasureForTest,
      });

      expect(annotations).toHaveLength(1);
      const rect = annotations[0].rect!;

      const xScale = scales.x!.scale as ScalePoint<string>;
      // Left/right edges land at the point centers, not extended past them.
      expect(rect.x).toBeCloseTo(xScale('2006')!, 1);
      expect(rect.x + rect.width).toBeCloseTo(xScale('2012')!, 1);
      // And those centers are themselves flush with the plot edges (zero outer
      // padding on a line-mark point scale), not inset from them.
      expect(rect.x).toBeCloseTo(chartArea.x, 1);
      expect(rect.x + rect.width).toBeCloseTo(chartArea.x + chartArea.width, 1);
    });

    it('linear-scale range is unaffected by edge extension', () => {
      // For linear scales, resolvePositionEdge is identical to resolvePosition.
      // This ensures the fix doesn't introduce any drift on continuous axes.
      const linearSpec = makeSpec([{ type: 'range', x1: '2020-01-01', x2: '2021-01-01' }]);
      const scales = computeScales(linearSpec, chartArea, linearSpec.data);
      const annotations = computeAnnotations(linearSpec, {
        scales: scales,
        chartArea: chartArea,
        strategy: fullStrategy,
        isDark: false,
        obstacles: [],
        svg: { width: chartArea.x + chartArea.width, height: chartArea.y + chartArea.height },
        measure: annotationMeasureForTest,
      });

      expect(annotations).toHaveLength(1);
      const rect = annotations[0].rect!;

      // The x positions should exactly match what resolvePosition would return
      const x1Expected = resolvePosition('2020-01-01', scales.x)!;
      const x2Expected = resolvePosition('2021-01-01', scales.x)!;

      expect(rect.x).toBeCloseTo(Math.min(x1Expected, x2Expected), 1);
      expect(rect.x + rect.width).toBeCloseTo(Math.max(x1Expected, x2Expected), 1);
    });

    it('y1/y2 range on ordinal point-scale y-axis has a non-zero pixel gap between two annotations', () => {
      // Horizontal band: y-axis is ordinal (point scale), x-axis is quantitative.
      // Two y-range annotations with a gap should produce two distinct rects.
      const ordinalYSpec: NormalizedChartSpec = {
        markType: 'line',
        markDef: { type: 'line' },
        data: [
          { year: '2006', value: 10 },
          { year: '2008', value: 20 },
          { year: '2010', value: 30 },
          { year: '2015', value: 40 },
          { year: '2020', value: 50 },
          { year: '2022', value: 60 },
        ],
        encoding: {
          x: { field: 'value', type: 'quantitative' },
          y: { field: 'year', type: 'ordinal' },
        },
        chrome: {},
        annotations: [
          { type: 'range', y1: '2006', y2: '2008' },
          { type: 'range', y1: '2020', y2: '2022' },
        ],
        responsive: true,
        theme: {},
        darkMode: 'off',
        labels: { density: 'auto', format: '' },
      };
      const scales = computeScales(ordinalYSpec, chartArea, ordinalYSpec.data);
      const annotations = computeAnnotations(ordinalYSpec, {
        scales: scales,
        chartArea: chartArea,
        strategy: fullStrategy,
        isDark: false,
        obstacles: [],
        svg: { width: chartArea.x + chartArea.width, height: chartArea.y + chartArea.height },
        measure: annotationMeasureForTest,
      });

      expect(annotations).toHaveLength(2);
      const rects = annotations.map((a) => a.rect!);

      // In SVG, y increases downward. Sort by y so rect[0] is the top one.
      rects.sort((a, b) => a.y - b.y);

      // There must be a non-zero pixel gap between the bottom of rect[0] and top of rect[1]
      const bottomOfFirst = rects[0].y + rects[0].height;
      expect(bottomOfFirst).toBeLessThan(rects[1].y);
    });
  });

  describe('range annotation labelOffset', () => {
    it('applies labelOffset to range annotation label', () => {
      const spec = makeSpec([
        {
          type: 'range',
          x1: '2020-01-01',
          x2: '2021-01-01',
          label: 'Shifted',
          labelOffset: { dx: 20, dy: 10 },
        },
      ]);
      const specNoOffset = makeSpec([
        {
          type: 'range',
          x1: '2020-01-01',
          x2: '2021-01-01',
          label: 'Not shifted',
          labelAnchor: 'top',
        },
      ]);
      const scales = computeScales(spec, chartArea, spec.data);

      const withOffset = computeAnnotations(spec, {
        scales: scales,
        chartArea: chartArea,
        strategy: fullStrategy,
        isDark: false,
        obstacles: [],
        svg: { width: chartArea.x + chartArea.width, height: chartArea.y + chartArea.height },
        measure: annotationMeasureForTest,
      });
      const withoutOffset = computeAnnotations(specNoOffset, {
        scales: scales,
        chartArea: chartArea,
        strategy: fullStrategy,
        isDark: false,
        obstacles: [],
        svg: { width: chartArea.x + chartArea.width, height: chartArea.y + chartArea.height },
        measure: annotationMeasureForTest,
      });

      const dx = withOffset[0].label!.x - withoutOffset[0].label!.x;
      const dy = withOffset[0].label!.y - withoutOffset[0].label!.y;
      expect(dx).toBeCloseTo(20);
      expect(dy).toBeCloseTo(10);
    });
  });
});
