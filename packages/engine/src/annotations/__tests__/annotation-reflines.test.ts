/** computeAnnotations: reference line geometry, styles and label anchoring. */
import type { Annotation } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { computeScales } from '../../layout/scales';
import { computeAnnotations } from '../compute';
import { heuristicMeasure as annotationMeasureForTest } from '../geometry';
import { chartArea, fullStrategy, makeSpec } from './annotations.test-support';

describe('computeAnnotations', () => {
  describe('reference line annotations', () => {
    it('resolves horizontal refline at y value', () => {
      const spec = makeSpec([{ type: 'refline', y: 20, label: 'Target' }]);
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
      expect(annotations[0].type).toBe('refline');
      expect(annotations[0].line).toBeDefined();
      // Horizontal line: start.x = chartArea.x, end.x = chartArea.x + chartArea.width
      expect(annotations[0].line!.start.x).toBe(chartArea.x);
      expect(annotations[0].line!.end.x).toBe(chartArea.x + chartArea.width);
      // Both y values should be the same (horizontal line)
      expect(annotations[0].line!.start.y).toBe(annotations[0].line!.end.y);
    });

    it('resolves vertical refline at x value', () => {
      const spec = makeSpec([{ type: 'refline', x: '2020-06-01', label: 'Event' }]);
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
      expect(annotations[0].line).toBeDefined();
      // Vertical line: start.y = chartArea.y, end.y = chartArea.y + chartArea.height
      expect(annotations[0].line!.start.y).toBe(chartArea.y);
      expect(annotations[0].line!.end.y).toBe(chartArea.y + chartArea.height);
    });

    it('quantitative refline has round dots by default', () => {
      const spec = makeSpec([{ type: 'refline', y: 20 }]);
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

      expect(annotations[0]).toMatchObject({
        strokeDasharray: '0.1 3.4',
        strokeWidth: 1.4,
        strokeLinecap: 'round',
      });
    });

    it('refline label defaults to fontSize 12', () => {
      const spec = makeSpec([{ type: 'refline', x: '2020-06-01', label: 'Event' }]);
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
    });

    it('refline label honors fontSize and fontWeight overrides', () => {
      const spec = makeSpec([
        { type: 'refline', x: '2020-06-01', label: 'Event', fontSize: 24, fontWeight: 600 },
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

      expect(annotations[0].label!.style.fontSize).toBe(24);
      expect(annotations[0].label!.style.fontWeight).toBe(600);
    });

    it('solid refline has no dasharray', () => {
      const spec = makeSpec([{ type: 'refline', y: 20, style: 'solid' }]);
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

      expect(annotations[0].strokeDasharray).toBeUndefined();
    });

    it('returns nothing for refline with neither x nor y', () => {
      const spec = makeSpec([{ type: 'refline', label: 'Orphan' } as Annotation]);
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

      expect(annotations).toHaveLength(0);
    });
  });

  describe('refline annotation labelOffset', () => {
    it('applies labelOffset to refline label', () => {
      const spec = makeSpec([
        {
          type: 'refline',
          y: 20,
          label: 'Shifted',
          labelOffset: { dx: 15, dy: -10 },
        },
      ]);
      const specNoOffset = makeSpec([
        {
          type: 'refline',
          y: 20,
          label: 'Not shifted',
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
      expect(dx).toBe(15);
      expect(dy).toBe(-10);
    });
  });

  // -----------------------------------------------------------------
  // Refline labelAnchor positioning
  // -----------------------------------------------------------------

  describe('refline labelAnchor positioning', () => {
    it('horizontal refline: "left" places label at start.x with text-anchor start', () => {
      const spec = makeSpec([{ type: 'refline', y: 20, label: 'Left label', labelAnchor: 'left' }]);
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

      const label = annotations[0].label!;
      // Label x should be near chartArea.x (start of line) + small offset
      expect(label.x).toBeCloseTo(chartArea.x + 4, 0);
      expect(label.style.textAnchor).toBe('start');
    });

    it('horizontal refline: default places label at end.x with text-anchor end', () => {
      const spec = makeSpec([{ type: 'refline', y: 20, label: 'Default label' }]);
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

      const label = annotations[0].label!;
      // Label x should be near chartArea.x + chartArea.width (end of line) - small offset
      expect(label.x).toBeCloseTo(chartArea.x + chartArea.width - 4, 0);
      expect(label.style.textAnchor).toBe('end');
    });

    it('horizontal refline: "bottom" places label below the line', () => {
      const specTop = makeSpec([{ type: 'refline', y: 20, label: 'Top', labelAnchor: 'top' }]);
      const specBottom = makeSpec([
        { type: 'refline', y: 20, label: 'Bottom', labelAnchor: 'bottom' },
      ]);
      const scales = computeScales(specTop, chartArea, specTop.data);

      const top = computeAnnotations(specTop, {
        scales: scales,
        chartArea: chartArea,
        strategy: fullStrategy,
        isDark: false,
        obstacles: [],
        svg: { width: chartArea.x + chartArea.width, height: chartArea.y + chartArea.height },
        measure: annotationMeasureForTest,
      });
      const bottom = computeAnnotations(specBottom, {
        scales: scales,
        chartArea: chartArea,
        strategy: fullStrategy,
        isDark: false,
        obstacles: [],
        svg: { width: chartArea.x + chartArea.width, height: chartArea.y + chartArea.height },
        measure: annotationMeasureForTest,
      });

      // Bottom label should be below top label (larger y value)
      expect(bottom[0].label!.y).toBeGreaterThan(top[0].label!.y);
    });

    it('vertical refline: "right" places label with text-anchor end', () => {
      const spec = makeSpec([
        { type: 'refline', x: '2020-06-01', label: 'Right', labelAnchor: 'right' },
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

      const label = annotations[0].label!;
      expect(label.style.textAnchor).toBe('end');
    });

    it('vertical refline: "bottom" places label near end.y', () => {
      const specTop = makeSpec([
        { type: 'refline', x: '2020-06-01', label: 'Top', labelAnchor: 'top' },
      ]);
      const specBottom = makeSpec([
        { type: 'refline', x: '2020-06-01', label: 'Bottom', labelAnchor: 'bottom' },
      ]);
      const scales = computeScales(specTop, chartArea, specTop.data);

      const top = computeAnnotations(specTop, {
        scales: scales,
        chartArea: chartArea,
        strategy: fullStrategy,
        isDark: false,
        obstacles: [],
        svg: { width: chartArea.x + chartArea.width, height: chartArea.y + chartArea.height },
        measure: annotationMeasureForTest,
      });
      const bottom = computeAnnotations(specBottom, {
        scales: scales,
        chartArea: chartArea,
        strategy: fullStrategy,
        isDark: false,
        obstacles: [],
        svg: { width: chartArea.x + chartArea.width, height: chartArea.y + chartArea.height },
        measure: annotationMeasureForTest,
      });

      // Bottom label should be further down (near end.y which is chartArea.y + chartArea.height)
      expect(bottom[0].label!.y).toBeGreaterThan(top[0].label!.y);
    });

    it('labelOffset still applies on top of anchor positioning', () => {
      const spec = makeSpec([
        {
          type: 'refline',
          y: 20,
          label: 'Offset left',
          labelAnchor: 'left',
          labelOffset: { dx: 10, dy: -5 },
        },
      ]);
      const specNoOffset = makeSpec([
        { type: 'refline', y: 20, label: 'No offset', labelAnchor: 'left' },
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
      expect(dx).toBe(10);
      expect(dy).toBe(-5);
    });
  });

  // -----------------------------------------------------------------
  // Connector origin (ray-box exit with standoff)
  // -----------------------------------------------------------------
});
