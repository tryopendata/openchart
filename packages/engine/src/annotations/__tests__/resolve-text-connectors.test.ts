/** Text-annotation resolver: connector shorthand, arrows and short-leader suppression. */

import { describe, expect, it } from 'vitest';
import { computeScales } from '../../layout/scales';
import { computeAnnotations } from '../compute';
import { MIN_CONNECTOR_LENGTH } from '../constants';
import { heuristicMeasure as annotationMeasureForTest } from '../geometry';
import { chartArea, fullStrategy, layoutAnnotations, makeSpec } from './annotations.test-support';

describe('text annotation: connector suppression', () => {
  // A label pulled back toward its point leaves no room for a leader: the
  // standoff and marker pullback eat the whole span, and what's left is a nub
  // touching the marker it's meant to point at. Suppress it, keep the dot.
  // (anchor 'top' sets the label ANCHOR_OFFSET above the point; +dy drags it
  // back down onto it.)
  it('suppresses a connector shorter than MIN_CONNECTOR_LENGTH but keeps the dot', () => {
    const spec = makeSpec([
      {
        type: 'text',
        x: '2020-01-01',
        y: 20,
        text: 'Tiny leader',
        anchor: 'top',
        offset: { dx: 0, dy: 16 },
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

    expect(annotations[0].label!.connector).toBeUndefined();
    expect(annotations[0].dot).toBeDefined();
  });

  // The default (no offset, no anchor) must draw a leader. A bare annotation is
  // the spec an author writes first, and floating text with no line back to the
  // data is exactly what this redesign set out to kill.
  it('draws a connector for a bare text annotation with no offset', () => {
    const spec = makeSpec([{ type: 'text', x: '2020-01-01', y: 20, text: 'Default callout' }]);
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

    const connector = annotations[0].label!.connector;
    expect(connector).toBeDefined();
    const length = Math.hypot(
      connector!.to.x - connector!.from.x,
      connector!.to.y - connector!.from.y,
    );
    expect(length).toBeGreaterThanOrEqual(MIN_CONNECTOR_LENGTH);
    expect(annotations[0].dot).toBeDefined();
  });

  it('suppresses the connector when the data point lands inside the text block', () => {
    // Offset pulls the label back over its own point so the box straddles it.
    // A connector here would be drawn straight through the text.
    const spec = makeSpec([
      {
        type: 'text',
        x: '2020-01-01',
        y: 20,
        text: 'The point sits inside this label',
        offset: { dx: -110, dy: 4 },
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

    expect(annotations[0].label!.connector).toBeUndefined();
    expect(annotations[0].dot).toBeDefined();
  });

  it('keeps the connector once the label is far enough from the point', () => {
    const spec = makeSpec([
      { type: 'text', x: '2020-01-01', y: 20, text: 'Far label', offset: { dx: 0, dy: -60 } },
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

    const connector = annotations[0].label!.connector!;
    expect(connector).toBeDefined();
    const length = Math.hypot(connector.to.x - connector.from.x, connector.to.y - connector.from.y);
    expect(length).toBeGreaterThanOrEqual(MIN_CONNECTOR_LENGTH);
  });
});

describe('text annotation: connector config', () => {
  it('bare "curve" string defaults arrow to false', () => {
    const spec = makeSpec([
      {
        type: 'text',
        x: '2020-01-01',
        y: 20,
        text: 'Curve',
        connector: 'curve',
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

    const c = annotations[0].label!.connector!;
    expect(c.style).toBe('curve');
    expect(c.arrow).toBe(false);
  });

  it('bare "straight" string defaults arrow to false', () => {
    const spec = makeSpec([
      {
        type: 'text',
        x: '2020-01-01',
        y: 20,
        text: 'Straight',
        connector: 'straight',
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

    const c = annotations[0].label!.connector!;
    expect(c.style).toBe('straight');
    expect(c.arrow).toBe(false);
  });

  it('boolean true defaults to straight with no arrow', () => {
    const spec = makeSpec([
      {
        type: 'text',
        x: '2020-01-01',
        y: 20,
        text: 'Default',
        connector: true,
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

    const c = annotations[0].label!.connector!;
    expect(c.style).toBe('straight');
    expect(c.arrow).toBe(false);
  });

  it('object form { type: "straight", arrow: true } enables arrow on straight', () => {
    const spec = makeSpec([
      {
        type: 'text',
        x: '2020-01-01',
        y: 20,
        text: 'Arrow straight',
        connector: { type: 'straight', arrow: true },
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

    const c = annotations[0].label!.connector!;
    expect(c.style).toBe('straight');
    expect(c.arrow).toBe(true);
  });

  it('object form { type: "curve", arrow: false } disables arrow on curve', () => {
    const spec = makeSpec([
      {
        type: 'text',
        x: '2020-01-01',
        y: 20,
        text: 'No arrow curve',
        connector: { type: 'curve', arrow: false },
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

    const c = annotations[0].label!.connector!;
    expect(c.style).toBe('curve');
    expect(c.arrow).toBe(false);
  });

  it('object form { type: "curve" } defaults arrow to false', () => {
    const spec = makeSpec([
      {
        type: 'text',
        x: '2020-01-01',
        y: 20,
        text: 'Default curve',
        connector: { type: 'curve' },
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

    const c = annotations[0].label!.connector!;
    expect(c.style).toBe('curve');
    expect(c.arrow).toBe(false);
  });

  it('connector: false disables connector entirely', () => {
    // Far enough from the point that the default straight leader is drawn.
    const note = {
      type: 'text',
      x: '2020-01-01',
      y: 20,
      text: 'No connector',
      offset: { dx: 0, dy: -60 },
    } as const;
    const [drawn] = layoutAnnotations([note]);
    const [bare] = layoutAnnotations([{ ...note, connector: false }]);

    expect(drawn.label!.connector).toMatchObject({ style: 'straight', arrow: false });
    expect(drawn.dot).toBeDefined();
    expect(bare.label!.connector).toBeUndefined();
    expect(bare.dot).toBeUndefined();
    expect([bare.label!.text, bare.label!.x, bare.label!.y]).toEqual([
      drawn.label!.text,
      drawn.label!.x,
      drawn.label!.y,
    ]);
  });

  it('drop-line string connector always has arrow: false', () => {
    const spec = makeSpec([
      { type: 'text', x: '2020-01-01', y: 20, text: 'Drop line', connector: 'drop-line' },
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

    const c = annotations[0].label!.connector!;
    expect(c.style).toBe('drop-line');
    expect(c.arrow).toBe(false);
  });

  it('object form { type: "drop-line", arrow: true } clamps arrow to false', () => {
    const spec = makeSpec([
      {
        type: 'text',
        x: '2020-01-01',
        y: 20,
        text: 'Drop line forced',
        connector: { type: 'drop-line', arrow: true },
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

    const c = annotations[0].label!.connector!;
    expect(c.style).toBe('drop-line');
    expect(c.arrow).toBe(false);
  });
});
