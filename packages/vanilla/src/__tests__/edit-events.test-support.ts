/**
 * Specs and gesture helpers shared by the edit-event suites, and the exact
 * transactions the standard drags emit.
 */

import type { ChartSpec, EditTransaction } from '@opendata-ai/openchart-core';
import { expect } from 'vitest';
import { createMouseEvent } from '../__test-fixtures__/dom';
import { barSpec, lineSpec } from '../__test-fixtures__/specs';

// ---------------------------------------------------------------------------
// Shared specs
// ---------------------------------------------------------------------------

/**
 * Line chart with text annotation + connector, range, refline, chrome, legend,
 * and multi-series data (which produces series labels).
 */
export const fullEditSpec: ChartSpec = {
  ...lineSpec,
  labels: true,
  annotations: [
    {
      type: 'text',
      x: '2020-01-01',
      y: 10,
      text: 'Peak',
      offset: { dx: 10, dy: -20 },
      connector: true,
    },
    { type: 'range', x1: '2020-01-01', x2: '2021-01-01', label: 'Boom Period' },
    { type: 'refline', y: 30, label: 'Target' },
  ],
  chrome: {
    title: 'GDP Growth',
    subtitle: 'US vs UK over time',
    source: 'World Bank',
  },
};

/**
 * v9 identifies multi-series lines with the endpoint column by default; turning
 * it off brings back the traditional legend these drag tests need.
 */
export const legendEditSpec: ChartSpec = { ...fullEditSpec, endpointLabels: false };

/** Simple text annotation spec for focused annotation tests. */
export const textAnnotatedSpec: ChartSpec = {
  ...barSpec,
  annotations: [
    { type: 'text', x: 10, y: 'A', text: 'Peak', offset: { dx: 10, dy: -20 }, connector: true },
  ],
};

/**
 * Two annotations whose `zIndex` REVERSES their spec order.
 *
 * The engine sorts `layout.annotations` by zIndex before handing them to the
 * renderer, so render position 0 here is spec annotation 1. Every other spec in
 * this file has exactly one annotation, which makes `index === specIndex`
 * trivially true and hides the difference entirely.
 */
export const reorderedAnnotatedSpec: ChartSpec = {
  ...barSpec,
  annotations: [
    { type: 'text', x: 10, y: 'A', text: 'First in the spec', id: 'first', zIndex: 5 },
    { type: 'text', x: 30, y: 'C', text: 'Second in the spec', id: 'second', zIndex: 1 },
  ],
};

/**
 * Curved connector, which is the ONLY path that draws an arrowhead — and the only
 * one where edit mode has to find the connector's tip by parsing the arrowhead
 * polyline (`wireConnectorEndpointDrag`'s curved branch). Every other spec in this
 * file uses `connector: true` (straight, no arrow), so without this the arrowhead
 * selector and the tip-parsing code never execute in any test.
 */
export const curvedAnnotatedSpec: ChartSpec = {
  ...barSpec,
  annotations: [
    {
      type: 'text',
      x: 10,
      y: 'A',
      text: 'Peak',
      offset: { dx: 40, dy: -50 },
      connector: { type: 'curve', arrow: true },
    },
  ],
};

/** Range-only annotation spec. */
export const rangeAnnotatedSpec: ChartSpec = {
  ...lineSpec,
  annotations: [
    {
      type: 'range',
      x1: '2020-01-01',
      x2: '2021-01-01',
      label: 'Boom Period',
      labelOffset: { dx: 5, dy: 3 },
    },
  ],
};

/** Refline-only annotation spec. */
export const reflineAnnotatedSpec: ChartSpec = {
  ...lineSpec,
  annotations: [{ type: 'refline', y: 30, label: 'Target', labelOffset: { dx: 2, dy: -4 } }],
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Simulate a drag sequence: mousedown -> mousemove -> mouseup.
 * Dispatches mousedown on the element, then mousemove/mouseup on document.
 */
export function simulateDrag(
  el: Element,
  startX: number,
  startY: number,
  endX: number,
  endY: number,
): void {
  el.dispatchEvent(createMouseEvent('mousedown', startX, startY));
  document.dispatchEvent(createMouseEvent('mousemove', endX, endY));
  document.dispatchEvent(createMouseEvent('mouseup', endX, endY));
}

/**
 * The transaction a (100,100) -> (150,130) drag of a text note at offset (10, -20)
 * emits: canonical placement pins the implicit diagonal anchor to 'right'.
 */
export function peakDrag(guard: Record<string, unknown>, at = '/annotations/0'): EditTransaction {
  return {
    ops: [
      { op: 'set', path: `${at}/anchor`, value: 'right', expect: guard },
      { op: 'set', path: `${at}/offset`, value: { dx: 60, dy: 38 }, expect: guard },
      { op: 'set', path: `${at}/responsive`, value: false, expect: guard },
    ],
  } as EditTransaction;
}

/** A connector-endpoint drag of the first annotation. */
export function connectorDrag(
  value: Record<string, { dx: number; dy: number }>,
  guard: Record<string, unknown>,
): EditTransaction {
  return {
    ops: [{ op: 'set', path: '/annotations/0/connectorOffset', value, expect: guard }],
  } as EditTransaction;
}

/** The cursor each draggable element shows: chrome texts, the legend and annotation labels. */
export function grabCursors(container: HTMLElement) {
  const cursor = (el: Element | null) => (el as HTMLElement | null)?.style.cursor;
  return {
    chrome: [...container.querySelectorAll('.oc-chrome text[data-chrome-key]')].map(cursor),
    legend: cursor(container.querySelector('.oc-legend')),
    annotations: [
      container.querySelector('.oc-annotation-text'),
      container.querySelector('.oc-annotation-range .oc-annotation-label'),
      container.querySelector('.oc-annotation-refline .oc-annotation-label'),
    ].map(cursor),
  };
}

export function valueAt<T>(tx: EditTransaction, suffix: string): T {
  const op = tx.ops.find((op) => op.path.endsWith(suffix));
  expect(op, `transaction operation ending in ${suffix}`).toBeDefined();
  return op!.value as T;
}
