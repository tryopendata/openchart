/**
 * Tests for the text-annotation resolver: the endpoint dot and the label
 * background.
 */

import { describe, expect, it } from 'vitest';
import { computeScales } from '../../layout/scales';
import { computeAnnotations } from '../compute';
import {
  DARK_CONNECTOR_STROKE,
  DARK_DOT_FILL,
  DARK_LABEL_BACKGROUND,
  DEFAULT_DOT_RADIUS,
  DEFAULT_DOT_STROKE_WIDTH,
  LIGHT_CONNECTOR_STROKE,
  LIGHT_DOT_FILL,
  LIGHT_LABEL_BACKGROUND,
} from '../constants';
import { heuristicMeasure as annotationMeasureForTest } from '../geometry';
import { chartArea, fullStrategy, makeSpec } from './annotations.test-support';

describe('text annotation: dot', () => {
  // A connector with no arrowhead needs a terminator at the data point, so the
  // engine resolves the default marker for it. `dot: false` opts out.
  it('resolves the default dot when a connector is enabled and no dot key is set', () => {
    const spec = makeSpec([{ type: 'text', x: '2020-01-01', y: 20, text: 'No dot key' }]);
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

    const dot = annotations[0].dot;
    expect(dot).toBeDefined();
    expect(dot!.radius).toBe(DEFAULT_DOT_RADIUS);
  });

  it('resolves the default dot for an explicit straight connector', () => {
    const spec = makeSpec([
      { type: 'text', x: '2020-01-01', y: 20, text: 'Straight', connector: 'straight' },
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

    expect(annotations[0].dot).toBeDefined();
  });

  it('resolves the default dot for a drop-line connector', () => {
    const spec = makeSpec([
      { type: 'text', x: '2020-01-01', y: 20, text: 'Drop', connector: 'drop-line' },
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

    expect(annotations[0].dot).toBeDefined();
  });

  it('honors an explicit dot: true on a drop-line connector', () => {
    const spec = makeSpec([
      { type: 'text', x: '2020-01-01', y: 20, text: 'Drop', connector: 'drop-line', dot: true },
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
    const px = scales.x!.scale(new Date('2020-01-01')) as number;
    const py = scales.y!.scale(20) as number;
    expect(ann.dot).toBeDefined();
    expect(ann.dot!.x).toBeCloseTo(px, 5);
    expect(ann.dot!.y).toBeCloseTo(py, 5);
  });

  // An arrowhead is already a terminator; adding a marker under it double-marks
  // the data point.
  it('does not resolve a default dot when the connector has an arrowhead', () => {
    const spec = makeSpec([
      {
        type: 'text',
        x: '2020-01-01',
        y: 20,
        text: 'Arrowed',
        connector: { type: 'curve', arrow: true },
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

    expect(annotations[0].dot).toBeUndefined();
  });

  it('does not populate dot when the connector is disabled', () => {
    const spec = makeSpec([
      { type: 'text', x: '2020-01-01', y: 20, text: 'Bare', connector: false },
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

    expect(annotations[0].dot).toBeUndefined();
  });

  it('dot: false suppresses the default marker', () => {
    const spec = makeSpec([
      { type: 'text', x: '2020-01-01', y: 20, text: 'No marker', dot: false },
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

    expect(annotations[0].dot).toBeUndefined();
  });

  it('populates dot with default styling when dot: true (light mode)', () => {
    const spec = makeSpec([{ type: 'text', x: '2020-01-01', y: 20, text: 'With dot', dot: true }]);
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

    const dot = annotations[0].dot;
    expect(dot).toBeDefined();
    expect(dot!.radius).toBe(DEFAULT_DOT_RADIUS);
    expect(dot!.strokeWidth).toBe(DEFAULT_DOT_STROKE_WIDTH);
    expect(dot!.fill).toBe(LIGHT_DOT_FILL);
    // Marker and its (non-arrowed) leader share the quiet gray.
    expect(dot!.stroke).toBe(LIGHT_CONNECTOR_STROKE);
  });

  it('populates dot with dark-mode defaults when isDark is true', () => {
    const spec = makeSpec([{ type: 'text', x: '2020-01-01', y: 20, text: 'Dark', dot: true }]);
    const scales = computeScales(spec, chartArea, spec.data);
    const annotations = computeAnnotations(spec, {
      scales: scales,
      chartArea: chartArea,
      strategy: fullStrategy,
      isDark: true,
      obstacles: [],
      svg: { width: chartArea.x + chartArea.width, height: chartArea.y + chartArea.height },
      measure: annotationMeasureForTest,
    });

    const dot = annotations[0].dot;
    expect(dot).toBeDefined();
    expect(dot!.fill).toBe(DARK_DOT_FILL);
    expect(dot!.stroke).toBe(DARK_CONNECTOR_STROKE);
  });

  it('respects user-supplied dot style overrides', () => {
    const spec = makeSpec([
      {
        type: 'text',
        x: '2020-01-01',
        y: 20,
        text: 'Custom dot',
        dot: { radius: 8, fill: '#ff00ff', stroke: '#00ff00', strokeWidth: 4 },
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

    const dot = annotations[0].dot;
    expect(dot).toBeDefined();
    expect(dot!.radius).toBe(8);
    expect(dot!.fill).toBe('#ff00ff');
    expect(dot!.stroke).toBe('#00ff00');
    expect(dot!.strokeWidth).toBe(4);
  });

  it('partial dot overrides merge with defaults', () => {
    const spec = makeSpec([
      { type: 'text', x: '2020-01-01', y: 20, text: 'Partial', dot: { radius: 3 } },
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

    const dot = annotations[0].dot;
    expect(dot).toBeDefined();
    expect(dot!.radius).toBe(3);
    // Other fields fall back to defaults.
    expect(dot!.fill).toBe(LIGHT_DOT_FILL);
    expect(dot!.stroke).toBe(LIGHT_CONNECTOR_STROKE);
    expect(dot!.strokeWidth).toBe(DEFAULT_DOT_STROKE_WIDTH);
  });

  // The marker sits ON the data point; the connector stops short of it. The old
  // behavior put the dot at the pulled-back connector tip, which offset it from
  // the point it was marking.
  it('dot coordinates sit exactly on the data point, not the pulled-back connector tip', () => {
    const spec = makeSpec([
      {
        type: 'text',
        x: '2020-01-01',
        y: 20,
        text: 'Co-render',
        dot: true,
        offset: { dx: 60, dy: -60 },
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

    const resolved = annotations[0];
    const px = scales.x!.scale(new Date('2020-01-01')) as number;
    const py = scales.y!.scale(20) as number;

    expect(resolved.dot).toBeDefined();
    expect(resolved.dot!.x).toBeCloseTo(px, 5);
    expect(resolved.dot!.y).toBeCloseTo(py, 5);

    // The connector stops short of the marker.
    const connector = resolved.label!.connector!;
    const gap = Math.hypot(px - connector.to.x, py - connector.to.y);
    expect(gap).toBeGreaterThan(resolved.dot!.radius);
  });

  it('dot coordinates apply user connectorOffset.to', () => {
    const baseSpec = makeSpec([{ type: 'text', x: '2020-01-01', y: 20, text: 'A', dot: true }]);
    const baseScales = computeScales(baseSpec, chartArea, baseSpec.data);
    const withoutOffset = computeAnnotations(baseSpec, {
      scales: baseScales,
      chartArea: chartArea,
      strategy: fullStrategy,
      isDark: false,
      obstacles: [],
      svg: { width: chartArea.x + chartArea.width, height: chartArea.y + chartArea.height },
      measure: annotationMeasureForTest,
    });
    const baseDot = withoutOffset[0].dot!;

    const withOffsetSpec = makeSpec([
      {
        type: 'text',
        x: '2020-01-01',
        y: 20,
        text: 'A',
        dot: true,
        connectorOffset: { to: { dx: 10, dy: -5 } },
      },
    ]);
    const scales2 = computeScales(withOffsetSpec, chartArea, withOffsetSpec.data);
    const withOffset = computeAnnotations(withOffsetSpec, {
      scales: scales2,
      chartArea: chartArea,
      strategy: fullStrategy,
      isDark: false,
      obstacles: [],
      svg: { width: chartArea.x + chartArea.width, height: chartArea.y + chartArea.height },
      measure: annotationMeasureForTest,
    });
    const offsetDot = withOffset[0].dot!;

    // The user's connector offset shifts the data-side endpoint, so the marker
    // tracks it.
    expect(offsetDot.x).toBeCloseTo(baseDot.x + 10, 5);
    expect(offsetDot.y).toBeCloseTo(baseDot.y - 5, 5);
  });
});

describe('text annotation: background', () => {
  it('does not populate background when not specified', () => {
    const spec = makeSpec([{ type: 'text', x: '2020-01-01', y: 20, text: 'No plate' }]);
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

    expect(annotations[0].label.background).toBeUndefined();
  });

  it('resolves background: true to the light surface in light mode', () => {
    const spec = makeSpec([
      { type: 'text', x: '2020-01-01', y: 20, text: 'Plate', background: true },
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

    expect(annotations[0].label.background).toBe(LIGHT_LABEL_BACKGROUND);
  });

  // The dark-mode regression: `background: true` must NOT stay white, or the
  // theme's light text renders light-gray-on-white and is unreadable.
  it('resolves background: true to the dark surface when isDark is true', () => {
    const spec = makeSpec([
      { type: 'text', x: '2020-01-01', y: 20, text: 'Plate', background: true },
    ]);
    const scales = computeScales(spec, chartArea, spec.data);
    const annotations = computeAnnotations(spec, {
      scales: scales,
      chartArea: chartArea,
      strategy: fullStrategy,
      isDark: true,
      obstacles: [],
      svg: { width: chartArea.x + chartArea.width, height: chartArea.y + chartArea.height },
      measure: annotationMeasureForTest,
    });

    expect(annotations[0].label.background).toBe(DARK_LABEL_BACKGROUND);
    expect(annotations[0].label.background).not.toBe(LIGHT_LABEL_BACKGROUND);
  });

  it('passes an explicit background color through unchanged in both modes', () => {
    const spec = makeSpec([
      { type: 'text', x: '2020-01-01', y: 20, text: 'Plate', background: '#ff00ff' },
    ]);
    const scales = computeScales(spec, chartArea, spec.data);

    expect(
      computeAnnotations(spec, {
        scales: scales,
        chartArea: chartArea,
        strategy: fullStrategy,
        isDark: false,
        obstacles: [],
        svg: { width: chartArea.x + chartArea.width, height: chartArea.y + chartArea.height },
        measure: annotationMeasureForTest,
      })[0].label.background,
    ).toBe('#ff00ff');
    expect(
      computeAnnotations(spec, {
        scales: scales,
        chartArea: chartArea,
        strategy: fullStrategy,
        isDark: true,
        obstacles: [],
        svg: { width: chartArea.x + chartArea.width, height: chartArea.y + chartArea.height },
        measure: annotationMeasureForTest,
      })[0].label.background,
    ).toBe('#ff00ff');
  });
});
