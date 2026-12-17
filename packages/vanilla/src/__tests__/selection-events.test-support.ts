/**
 * Specs and input helpers shared by the selection-event suites.
 */

import type { ChartSpec, ElementRef } from '@opendata-ai/openchart-core';
import { barSpec, lineSpec } from '../__test-fixtures__/specs';

// ---------------------------------------------------------------------------
// Shared specs
// ---------------------------------------------------------------------------

/**
 * Line chart with chrome, annotations, multi-series (produces legend + series labels).
 * Useful for testing selection across different element types.
 */
export const selectionSpec: ChartSpec = {
  ...lineSpec,
  labels: true,
  annotations: [
    {
      type: 'text',
      x: '2020-01-01',
      y: 10,
      text: 'Peak',
      offset: { dx: 10, dy: -20 },
    },
  ],
  chrome: {
    title: 'GDP Growth',
    subtitle: 'US vs UK over time',
    source: 'World Bank',
  },
};

/** Simple bar chart with chrome for focused chrome selection tests. */
export const chromeOnlySpec: ChartSpec = {
  ...barSpec,
  chrome: {
    title: 'Simple Chart',
    subtitle: 'With subtitle',
  },
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Dispatch a click event on an element.
 */
export function simulateClick(el: Element): void {
  el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
}

/**
 * Dispatch a double-click event on an element.
 */
export function simulateDblClick(el: Element): void {
  el.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
}

/**
 * Dispatch a keydown event on an element.
 */
export function simulateKeyDown(el: Element, key: string, opts?: { shiftKey?: boolean }): void {
  el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, ...opts }));
}

/** The ref a chrome element's selection reports, path included. */
export function chromeRef(key: 'title' | 'subtitle' | 'source'): ElementRef {
  return { type: 'chrome', key, path: `/chrome/${key}` };
}

/**
 * Find the SVG element inside a container.
 */
export function getSvg(container: HTMLDivElement): SVGElement {
  return container.querySelector('svg') as SVGElement;
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------
