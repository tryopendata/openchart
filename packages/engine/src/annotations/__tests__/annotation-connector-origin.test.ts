import { describe, expect, it } from 'vitest';
import { computeScales } from '../../layout/scales';
import { computeAnnotations } from '../compute';
import { heuristicMeasure as annotationMeasureForTest } from '../geometry';
import { chartArea, fullStrategy, makeSpec } from './annotations.test-support';

describe('computeAnnotations', () => {
  describe('connector origin auto-selection', () => {
    // The origin is now a ray-box intersection plus a CONNECTOR_STANDOFF gap,
    // so it sits just OUTSIDE the edge it exits from rather than on it.
    const STANDOFF = 6;
    const INFLATE = 2;

    it('connector exits above the label when the data point is above it', () => {
      const spec = makeSpec([
        {
          type: 'text',
          x: '2020-01-01',
          y: 20,
          text: 'Below point',
          anchor: 'bottom',
          offset: { dx: 0, dy: 150 },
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

      const ann = annotations[0];
      const connector = ann.label!.connector!;
      const bounds = ann.bounds!;

      expect(connector.exit).toBe('vertical');
      // Origin sits above the (inflated) top edge by the standoff gap.
      expect(connector.from.y).toBeCloseTo(bounds.y - INFLATE - STANDOFF, 0);
    });

    it('connector exits below the label when the data point is below it', () => {
      const spec = makeSpec([
        {
          type: 'text',
          x: '2020-01-01',
          y: 20,
          text: 'Above point',
          anchor: 'top',
          offset: { dx: 0, dy: -80 },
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

      const ann = annotations[0];
      const connector = ann.label!.connector!;
      const bounds = ann.bounds!;

      expect(connector.exit).toBe('vertical');
      expect(connector.from.y).toBeCloseTo(bounds.y + bounds.height + INFLATE + STANDOFF, 0);
    });

    it('connector exits left of the label when the data point is left of it', () => {
      const spec = makeSpec([
        {
          type: 'text',
          x: '2020-01-01',
          y: 20,
          text: 'Right of point',
          anchor: 'right',
          offset: { dx: 120, dy: 0 },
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

      const ann = annotations[0];
      const connector = ann.label!.connector!;
      const bounds = ann.bounds!;

      expect(connector.exit).toBe('horizontal');
      // Origin sits left of the (inflated) left edge by the standoff gap. Asserting
      // only `< bounds.x` would pass for an origin anywhere off to the left, which
      // is what a broken ray-box intersection produces.
      expect(connector.from.x).toBeCloseTo(bounds.x - INFLATE - STANDOFF, 1);
    });

    it('connector exits right of the label when the data point is right of it', () => {
      const spec = makeSpec([
        {
          type: 'text',
          x: '2021-01-01',
          y: 20,
          text: 'Left of point',
          anchor: 'left',
          offset: { dx: -120, dy: 0 },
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

      const ann = annotations[0];
      const connector = ann.label!.connector!;
      const bounds = ann.bounds!;

      expect(connector.exit).toBe('horizontal');
      // Mirror of the left-exit case: one standoff gap past the inflated right edge.
      expect(connector.from.x).toBeCloseTo(bounds.x + bounds.width + INFLATE + STANDOFF, 1);
    });

    it('the connector origin always sits outside the annotation block', () => {
      const spec = makeSpec([
        {
          type: 'text',
          x: '2020-01-01',
          y: 20,
          text: 'First line\nSecond line',
          anchor: 'bottom',
          offset: { dx: 0, dy: 80 },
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

      const ann = annotations[0];
      const { from } = ann.label!.connector!;
      const b = ann.bounds!;
      const inside =
        from.x >= b.x && from.x <= b.x + b.width && from.y >= b.y && from.y <= b.y + b.height;
      expect(inside).toBe(false);
    });

    it('connector origin flips sides when the label moves to the other side', () => {
      const specRight = makeSpec([
        {
          type: 'text',
          x: '2020-01-01',
          y: 20,
          text: 'Test label',
          anchor: 'right',
          offset: { dx: 120, dy: 0 },
        },
      ]);
      const specLeft = makeSpec([
        {
          type: 'text',
          x: '2020-01-01',
          y: 20,
          text: 'Test label',
          anchor: 'left',
          offset: { dx: -120, dy: 0 },
        },
      ]);
      const scalesRight = computeScales(specRight, chartArea, specRight.data);
      const scalesLeft = computeScales(specLeft, chartArea, specLeft.data);

      const annRight = computeAnnotations(specRight, {
        scales: scalesRight,
        chartArea: chartArea,
        strategy: fullStrategy,
        isDark: false,
        obstacles: [],
        svg: { width: chartArea.x + chartArea.width, height: chartArea.y + chartArea.height },
        measure: annotationMeasureForTest,
      })[0];
      const annLeft = computeAnnotations(specLeft, {
        scales: scalesLeft,
        chartArea: chartArea,
        strategy: fullStrategy,
        isDark: false,
        obstacles: [],
        svg: { width: chartArea.x + chartArea.width, height: chartArea.y + chartArea.height },
        measure: annotationMeasureForTest,
      })[0];

      // Label right of the point: exit off the left edge.
      expect(annRight.label!.connector!.from.x).toBeLessThan(annRight.bounds!.x);
      // Label left of the point: exit off the right edge.
      expect(annLeft.label!.connector!.from.x).toBeGreaterThan(
        annLeft.bounds!.x + annLeft.bounds!.width,
      );
    });

    it('connectorOffset is still applied on top of the auto-selected origin', () => {
      const specWithOffset = makeSpec([
        {
          type: 'text',
          x: '2020-01-01',
          y: 20,
          text: 'Offset test',
          anchor: 'bottom',
          offset: { dx: 0, dy: 80 },
          connectorOffset: { from: { dx: 10, dy: 5 } },
        },
      ]);
      const specNoOffset = makeSpec([
        {
          type: 'text',
          x: '2020-01-01',
          y: 20,
          text: 'Offset test',
          anchor: 'bottom',
          offset: { dx: 0, dy: 80 },
        },
      ]);
      const scales = computeScales(specWithOffset, chartArea, specWithOffset.data);

      const withOffset = computeAnnotations(specWithOffset, {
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

      const fromWith = withOffset[0].label!.connector!.from;
      const fromWithout = withoutOffset[0].label!.connector!.from;

      expect(fromWith.x - fromWithout.x).toBeCloseTo(10, 0);
      expect(fromWith.y - fromWithout.y).toBeCloseTo(5, 0);
    });

    // Curve connectors used to hardcode a right-edge exit regardless of where the
    // target was; they now use the same ray-box exit as straight connectors.
    it('curve connector exits toward the data point, not always from the right edge', () => {
      const spec = makeSpec([
        {
          type: 'text',
          x: '2020-01-01',
          y: 20,
          text: 'Curve test',
          anchor: 'bottom',
          offset: { dx: 0, dy: 80 },
          connector: 'curve',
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

      const ann = annotations[0];
      const connector = ann.label!.connector!;
      const bounds = ann.bounds!;

      // Data point is straight above the label, so the curve leaves the top.
      expect(connector.exit).toBe('vertical');
      expect(connector.from.y).toBeLessThan(bounds.y);
    });
  });

  // -----------------------------------------------------------------
  // Annotation-to-annotation collision resolution
  // -----------------------------------------------------------------
});
