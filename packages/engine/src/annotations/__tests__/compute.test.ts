/** computeAnnotations: text annotation anchors, offsets, connectors, ordering and breakpoints. */
import { describe, expect, it } from 'vitest';
import { computeScales } from '../../layout/scales';
import { computeAnnotations } from '../compute';
import { heuristicMeasure as annotationMeasureForTest } from '../geometry';
import { resolvePosition } from '../position';
import { chartArea, compactStrategy, fullStrategy, makeSpec } from './annotations.test-support';

describe('computeAnnotations', () => {
  it('reports invalid anchors by source index, while compact skips stay silent', () => {
    const spec = makeSpec([
      { type: 'text', x: '2020-01-01', y: 20, text: 'Drawn' },
      { type: 'text', x: 'invalid-date', y: 20, text: 'Invalid' },
    ]);
    const unplaced: number[] = [];
    const ctx = {
      scales: computeScales(spec, chartArea, spec.data),
      chartArea,
      strategy: fullStrategy,
      isDark: false,
      obstacles: [],
      svg: { width: 600, height: 400 },
      measure: annotationMeasureForTest,
      onUnplaced: (index: number) => unplaced.push(index),
    };
    expect(computeAnnotations(spec, ctx).map((a) => a.specIndex)).toEqual([0]);
    expect(unplaced).toEqual([1]);
    unplaced.length = 0;
    expect(
      computeAnnotations(spec, { ...ctx, strategy: compactStrategy, autoThin: false }),
    ).toEqual([]);
    expect(unplaced).toEqual([]);
  });
  describe('text annotations', () => {
    it('resolves text annotation to pixel position', () => {
      const spec = makeSpec([{ type: 'text', x: '2020-01-01', y: 20, text: 'Important point' }]);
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
      expect(annotations[0].type).toBe('text');
      expect(annotations[0].label).toBeDefined();
      expect(annotations[0].label!.text).toBe('Important point');
      expect(annotations[0].label!.visible).toBe(true);
    });

    it('text annotation label has a connector to the data point', () => {
      // The default 8px anchor offset produces a sub-MIN_CONNECTOR_LENGTH stub,
      // which is suppressed. Push the label out so a real leader survives.
      const spec = makeSpec([
        { type: 'text', x: '2020-01-01', y: 20, text: 'Note', offset: { dx: 0, dy: -60 } },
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

      expect(annotations[0].label!.connector).toBeDefined();
      expect(annotations[0].label!.connector!.from).toBeDefined();
      expect(annotations[0].label!.connector!.to).toBeDefined();
    });

    it('returns null for text annotation with invalid data value', () => {
      const spec = makeSpec([{ type: 'text', x: 'not-a-date', y: 999, text: 'Missing' }]);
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

      // Invalid date should result in null annotation (filtered out)
      expect(annotations).toHaveLength(0);
    });

    describe('drop-line connector', () => {
      it('produces a vertical line through the data point with end-anchored text on the left', () => {
        const spec = makeSpec([
          {
            type: 'text',
            x: '2020-01-01',
            y: 20,
            text: 'Peak',
            connector: 'drop-line',
            anchor: 'left',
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
        const c = ann.label?.connector;
        expect(c).toBeDefined();
        expect(c?.style).toBe('drop-line');
        // Vertical line: from.x === to.x and equals the data point's x
        expect(c?.from.x).toBe(c?.to.x);
        const px = resolvePosition('2020-01-01', scales.x);
        expect(c?.from.x).toBe(px);
        // Label sits to the left of the data point with end anchor
        expect(ann.label?.style.textAnchor).toBe('end');
        expect(ann.label?.x).toBeLessThan(px ?? Infinity);
      });

      it('flips a left-anchored label to the right when there is no room on the left', () => {
        // Place a long label very near the chart-area left edge — left side is too tight
        const spec = makeSpec([
          {
            type: 'text',
            x: '2019-01-01',
            y: 10,
            text: 'A long annotation that needs lots of horizontal room',
            connector: 'drop-line',
            anchor: 'left',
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
        const px = resolvePosition('2019-01-01', scales.x);
        expect(ann.label?.style.textAnchor).toBe('start');
        expect(ann.label?.x).toBeGreaterThan(px ?? -Infinity);
      });

      it('flips a right-anchored label to the left when there is no room on the right', () => {
        const spec = makeSpec([
          {
            type: 'text',
            x: '2022-01-01',
            y: 40,
            text: 'A long annotation that needs lots of horizontal room',
            connector: 'drop-line',
            anchor: 'right',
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
        const px = resolvePosition('2022-01-01', scales.x);
        expect(ann.label?.style.textAnchor).toBe('end');
        expect(ann.label?.x).toBeLessThan(px ?? Infinity);
      });

      it('picks the wider side when neither side fits cleanly', () => {
        // Tiny chart area + long label + data point near right edge means
        // neither side can fit the full label. Left side has more room
        // (x=50 ... px), so the auto-flip should land left.
        const tinyArea: typeof chartArea = { x: 50, y: 20, width: 120, height: 200 };
        const spec = makeSpec([
          {
            type: 'text',
            x: '2022-01-01',
            y: 40,
            text: 'A genuinely long annotation label that exceeds both sides',
            connector: 'drop-line',
            anchor: 'right',
          },
        ]);
        const scales = computeScales(spec, tinyArea, spec.data);
        const annotations = computeAnnotations(spec, {
          scales: scales,
          chartArea: tinyArea,
          strategy: fullStrategy,
          isDark: false,
          obstacles: [],
          svg: { width: tinyArea.x + tinyArea.width, height: tinyArea.y + tinyArea.height },
          measure: annotationMeasureForTest,
        });

        // anchor=right but the right side is even narrower than left, so flip
        expect(annotations[0].label?.style.textAnchor).toBe('end');
      });

      it('preserves the resolved text-anchor on multi-line drop-line labels', () => {
        const spec = makeSpec([
          {
            type: 'text',
            x: '2020-01-01',
            y: 20,
            text: 'Line one\nLine two',
            connector: 'drop-line',
            anchor: 'left',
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

        // Engine output retains end anchor; the renderer relies on this to
        // not override it back to middle.
        expect(annotations[0].label?.style.textAnchor).toBe('end');
      });
    });
  });

  describe('responsive behavior', () => {
    it('returns empty annotations at compact breakpoint', () => {
      const spec = makeSpec([
        { type: 'text', x: '2020-01-01', y: 20, text: 'Hidden' },
        { type: 'range', x1: '2020-01-01', x2: '2021-01-01' },
        { type: 'refline', y: 20 },
      ]);
      const scales = computeScales(spec, chartArea, spec.data);
      const annotations = computeAnnotations(spec, {
        scales: scales,
        chartArea: chartArea,
        strategy: compactStrategy,
        isDark: false,
        obstacles: [],
        svg: { width: chartArea.x + chartArea.width, height: chartArea.y + chartArea.height },
        measure: annotationMeasureForTest,
      });

      expect(annotations).toHaveLength(0);
    });

    it('keeps annotations at compact breakpoint when autoThin is on', () => {
      const spec = makeSpec([{ type: 'text', x: '2020-01-01', y: 20, text: 'Kept' }]);
      const scales = computeScales(spec, chartArea, spec.data);
      const annotations = computeAnnotations(spec, {
        scales,
        chartArea,
        strategy: compactStrategy,
        isDark: false,
        obstacles: [],
        svg: { width: 320, height: 300 },
        measure: (text, font) => text.length * font.fontSize * 0.6,
        autoThin: true,
      });

      expect(annotations).toHaveLength(1);
      expect(annotations[0].label!.text).toBe('Kept');
    });
  });

  describe('multiple annotations', () => {
    it('resolves multiple mixed annotations', () => {
      const spec = makeSpec([
        { type: 'text', x: '2020-01-01', y: 20, text: 'Note' },
        { type: 'range', x1: '2020-01-01', x2: '2021-01-01' },
        { type: 'refline', y: 25 },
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

      expect(annotations).toHaveLength(3);
      expect(annotations.map((a) => a.type)).toEqual(['text', 'range', 'refline']);
    });
  });

  describe('empty annotations', () => {
    it('returns empty array when spec has no annotations', () => {
      const spec = makeSpec([]);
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

  // -----------------------------------------------------------------
  // Fine-grained positioning (offset, anchor, connector, zIndex)
  // -----------------------------------------------------------------

  describe('text annotation offset', () => {
    it('applies dx/dy offset to text annotation position', () => {
      const spec = makeSpec([
        {
          type: 'text',
          x: '2020-01-01',
          y: 20,
          text: 'Offset label',
          anchor: 'top',
          offset: { dx: 20, dy: -30 },
        },
      ]);
      const scales = computeScales(spec, chartArea, spec.data);

      // Compute with and without offset
      const specNoOffset = makeSpec([
        { type: 'text', x: '2020-01-01', y: 20, text: 'Offset label', anchor: 'top' },
      ]);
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

      expect(withOffset).toHaveLength(1);
      expect(withoutOffset).toHaveLength(1);

      // The offset annotation should be shifted by the dx/dy amount
      const dx = withOffset[0].label!.x - withoutOffset[0].label!.x;
      const dy = withOffset[0].label!.y - withoutOffset[0].label!.y;
      expect(dx).toBeCloseTo(20);
      expect(dy).toBeCloseTo(-30);
    });
  });

  describe('text annotation anchor', () => {
    it('anchor "top" places label above the data point', () => {
      const spec = makeSpec([
        { type: 'text', x: '2020-01-01', y: 20, text: 'Above', anchor: 'top' },
      ]);
      const scales = computeScales(spec, chartArea, spec.data);

      const py = scales.y?.scale(20);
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
      // Label y should be above the data point y
      expect(annotations[0].label!.y).toBeLessThan(py as number);
    });

    it('anchor "bottom" places label below the data point', () => {
      const spec = makeSpec([
        { type: 'text', x: '2020-01-01', y: 20, text: 'Below', anchor: 'bottom' },
      ]);
      const scales = computeScales(spec, chartArea, spec.data);

      const py = scales.y?.scale(20);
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
      // Label y should be below the data point y
      expect(annotations[0].label!.y).toBeGreaterThan(py as number);
    });

    it('anchor "left" places label to the left of the data point', () => {
      const spec = makeSpec([
        { type: 'text', x: '2020-01-01', y: 20, text: 'Left', anchor: 'left' },
      ]);
      const scales = computeScales(spec, chartArea, spec.data);

      const px = scales.x?.scale(new Date('2020-01-01'));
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
      // Label x should be to the left of the data point x
      expect(annotations[0].label!.x).toBeLessThan(px as number);
    });

    it('anchor "right" places label to the right of the data point', () => {
      const spec = makeSpec([
        { type: 'text', x: '2020-01-01', y: 20, text: 'Right', anchor: 'right' },
      ]);
      const scales = computeScales(spec, chartArea, spec.data);

      const px = scales.x?.scale(new Date('2020-01-01'));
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
      // Label x should be to the right of the data point x
      expect(annotations[0].label!.x).toBeGreaterThan(px as number);
    });
  });

  describe('text annotation connector', () => {
    it('connector is present by default once the label clears the data point', () => {
      const spec = makeSpec([
        {
          type: 'text',
          x: '2020-01-01',
          y: 20,
          text: 'Has connector',
          offset: { dx: 0, dy: -60 },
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

      expect(annotations[0].label!.connector).toBeDefined();
    });

    it('connector can be disabled', () => {
      const spec = makeSpec([
        { type: 'text', x: '2020-01-01', y: 20, text: 'No connector', connector: false },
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

      expect(annotations[0].label!.connector).toBeUndefined();
    });

    it('connector "to" stops short of the endpoint marker', () => {
      const spec = makeSpec([
        {
          type: 'text',
          x: '2020-01-01',
          y: 20,
          text: 'Connector check',
          offset: { dx: 0, dy: -60 },
        },
      ]);
      const scales = computeScales(spec, chartArea, spec.data);

      const px = scales.x?.scale(new Date('2020-01-01')) as number;
      const py = scales.y?.scale(20) as number;
      const annotations = computeAnnotations(spec, {
        scales: scales,
        chartArea: chartArea,
        strategy: fullStrategy,
        isDark: false,
        obstacles: [],
        svg: { width: chartArea.x + chartArea.width, height: chartArea.y + chartArea.height },
        measure: annotationMeasureForTest,
      });

      const resolved = annotations[0];
      const connector = resolved.label!.connector!;
      const dot = resolved.dot!;

      // The "to" endpoint is pulled back so the line clears the marker's edge
      // instead of piercing it.
      const dist = Math.hypot(px - connector.to.x, py - connector.to.y);
      expect(dist).toBeGreaterThan(dot.radius);
      expect(dist).toBeLessThanOrEqual(dot.radius + dot.strokeWidth / 2 + 3 + 0.001);
    });
  });

  describe('zIndex', () => {
    it('annotations are sorted by zIndex', () => {
      const spec = makeSpec([
        { type: 'text', x: '2020-01-01', y: 20, text: 'Low', zIndex: 1 },
        { type: 'refline', y: 25, zIndex: 10 },
        { type: 'range', x1: '2020-01-01', x2: '2021-01-01', zIndex: 5 },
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

      expect(annotations).toHaveLength(3);
      // Should be sorted: zIndex 1, 5, 10
      expect(annotations[0].zIndex).toBe(1);
      expect(annotations[1].zIndex).toBe(5);
      expect(annotations[2].zIndex).toBe(10);
    });

    it('annotations without zIndex default to 0', () => {
      const spec = makeSpec([
        { type: 'text', x: '2020-01-01', y: 20, text: 'After', zIndex: 5 },
        { type: 'refline', y: 25 }, // no zIndex, defaults to 0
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

      expect(annotations).toHaveLength(2);
      // The refline (no zIndex = 0) should come before text (zIndex 5)
      expect(annotations[0].type).toBe('refline');
      expect(annotations[1].type).toBe('text');
    });
  });
});
