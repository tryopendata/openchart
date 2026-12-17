/**
 * Selecting chart elements: click selection including endpoint labels,
 * the programmatic select and deselect API, and the spec path on every ref.
 */

import type { ChartSpec, ElementRef } from '@opendata-ai/openchart-core';
import { elementRef } from '@opendata-ai/openchart-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createContainer } from '../__test-fixtures__/dom';
import { lineSpec } from '../__test-fixtures__/specs';
import { buildElementRef, withElementPath } from '../interactions/selection';
import { createChart } from '../mount';
import {
  chromeRef,
  getSvg,
  selectionSpec,
  simulateClick,
  simulateKeyDown,
} from './selection-events.test-support';

describe('selection events', () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    container = createContainer();
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('rejects the labels.show toggle, which label config never had', () => {
    expect(() =>
      createChart(container, { ...selectionSpec, labels: { show: true } } as ChartSpec),
    ).toThrow(/\/labels\/show: Unknown field "show" at \/labels/);
    expect(container.querySelector('svg')).toBeNull();
  });

  // =========================================================================
  // 1. Click selection
  // =========================================================================
  describe('click selection', () => {
    describe.each(['select', 'edit'] as const)('%s mode endpoint labels', (interaction) => {
      it.each([
        ['line', 'US'],
        ['line', 'UK'],
        ['area', 'US'],
        ['area', 'UK'],
      ] as const)('selects the %s endpoint label for %s exactly like its mark', (mark, series) => {
        const onSelect = vi.fn();
        // Stacked areas label the highlighted band. Lines also label muted series.
        const highlight = mark === 'area' ? series : 'US';
        const chart = createChart(
          container,
          {
            ...lineSpec,
            mark,
            animation: false,
            encoding: {
              ...lineSpec.encoding,
              color: { field: 'country', type: 'nominal', highlight },
            },
          },
          { interaction, onSelect, onEdit: vi.fn(), autoResize: false },
        );
        try {
          const markElement = container.querySelector(`[data-mark-id][data-series="${series}"]`);
          const label = container.querySelector(
            `[data-endpoint-key="${series}"] .oc-endpoint-label`,
          );
          expect(markElement).not.toBeNull();
          expect(label).not.toBeNull();
          simulateClick(markElement!);
          const ref = chart.getSelectedElement();
          expect(ref).toEqual({ type: 'series', series, path: '/encoding/color' });
          chart.deselect();
          onSelect.mockClear();
          simulateClick(label!);
          expect(chart.getSelectedElement()).toEqual(ref);
          expect(onSelect.mock.calls).toEqual([[ref]]);
        } finally {
          chart.destroy();
        }
      });
    });

    it('click on an annotation fires onSelect with correct ElementRef', () => {
      const onSelect = vi.fn();
      const chart = createChart(container, selectionSpec, { onSelect });

      const annotation = container.querySelector('[data-annotation-index]') as SVGElement | null;
      if (!annotation) throw new Error('annotation did not render');

      simulateClick(annotation);

      expect(onSelect.mock.calls).toEqual([
        [{ type: 'annotation', index: 0, path: '/annotations/0' }],
      ]);

      chart.destroy();
    });

    it('click on a chrome element fires onSelect with correct ElementRef', () => {
      const onSelect = vi.fn();
      const chart = createChart(container, selectionSpec, { onSelect });

      const titleEl = container.querySelector('[data-chrome-key="title"]') as SVGElement | null;
      if (!titleEl) throw new Error('titleEl did not render');

      simulateClick(titleEl);

      expect(onSelect.mock.calls).toEqual([[chromeRef('title')]]);
      expect(titleEl.getAttribute('data-selected')).toBe('true');

      chart.destroy();
    });

    it('click on empty SVG area fires onDeselect for the previously selected element', () => {
      const onSelect = vi.fn();
      const onDeselect = vi.fn();
      const chart = createChart(container, selectionSpec, { onSelect, onDeselect });

      const titleEl = container.querySelector('[data-chrome-key="title"]') as SVGElement | null;
      if (!titleEl) throw new Error('titleEl did not render');

      // First select the title
      simulateClick(titleEl);
      expect(onSelect).toHaveBeenCalledTimes(1);

      // Then click on empty SVG area (the SVG root itself)
      const svg = getSvg(container);
      svg.dispatchEvent(new MouseEvent('click', { bubbles: false }));

      expect(onDeselect.mock.calls).toEqual([[chromeRef('title')]]);
      expect(chart.getSelectedElement()).toBeNull();
      expect(titleEl.hasAttribute('data-selected')).toBe(false);

      chart.destroy();
    });

    it('clicking a new element when one is already selected fires onDeselect then onSelect', () => {
      const onSelect = vi.fn();
      const onDeselect = vi.fn();
      const chart = createChart(container, selectionSpec, { onSelect, onDeselect });

      const titleEl = container.querySelector('[data-chrome-key="title"]') as SVGElement | null;
      const subtitleEl = container.querySelector(
        '[data-chrome-key="subtitle"]',
      ) as SVGElement | null;
      if (!titleEl || !subtitleEl) throw new Error('titleEl or subtitleEl did not render');

      // Select title
      simulateClick(titleEl);
      expect(onSelect).toHaveBeenCalledTimes(1);

      // Select subtitle (should deselect title first)
      simulateClick(subtitleEl);

      expect(onDeselect.mock.calls).toEqual([[chromeRef('title')]]);
      expect(onSelect.mock.calls).toEqual([[chromeRef('title')], [chromeRef('subtitle')]]);
      expect(onDeselect.mock.invocationCallOrder[0]).toBeLessThan(
        onSelect.mock.invocationCallOrder[1],
      );
      expect(titleEl.hasAttribute('data-selected')).toBe(false);
      expect(subtitleEl.getAttribute('data-selected')).toBe('true');

      chart.destroy();
    });

    it('a click with only onEdit selects the element without emitting an edit', () => {
      const onEdit = vi.fn();
      const chart = createChart(container, selectionSpec, { onEdit });

      const titleEl = container.querySelector('[data-chrome-key="title"]') as SVGElement | null;
      if (!titleEl) throw new Error('titleEl did not render');

      simulateClick(titleEl);

      // A plain click selects; only drag, delete and text edits produce transactions.
      expect(chart.getSelectedElement()).toEqual(chromeRef('title'));
      expect(titleEl.getAttribute('data-selected')).toBe('true');
      expect(onEdit).not.toHaveBeenCalled();

      chart.destroy();
    });
  });

  // =========================================================================
  // 2. Programmatic selection API
  // =========================================================================
  describe('programmatic selection API', () => {
    it('getSelectedElement() returns null initially', () => {
      const chart = createChart(container, selectionSpec, { onSelect: vi.fn() });

      expect(chart.getSelectedElement()).toBeNull();

      chart.destroy();
    });

    it('getSelectedElement() returns the correct ElementRef after clicking an element', () => {
      const onSelect = vi.fn();
      const chart = createChart(container, selectionSpec, { onSelect });

      const titleEl = container.querySelector('[data-chrome-key="title"]') as SVGElement | null;
      if (!titleEl) throw new Error('titleEl did not render');

      simulateClick(titleEl);

      expect(chart.getSelectedElement()).toEqual(chromeRef('title'));

      chart.destroy();
    });

    it('chart.select(ref) programmatically selects an element and fires onSelect', () => {
      const onSelect = vi.fn();
      const chart = createChart(container, selectionSpec, { onSelect });

      const titleEl = container.querySelector('[data-chrome-key="title"]') as SVGElement | null;
      if (!titleEl) throw new Error('titleEl did not render');

      const ref = elementRef.chrome('title');
      chart.select(ref);

      expect(onSelect).toHaveBeenCalledTimes(1);
      // select() fills in the authored path the caller left out.
      expect(onSelect.mock.calls[0][0]).toEqual({ ...ref, path: '/chrome/title' });
      expect(chart.getSelectedElement()).toEqual({ ...ref, path: '/chrome/title' });

      chart.destroy();
    });

    it('chart.deselect() programmatically deselects and fires onDeselect', () => {
      const onSelect = vi.fn();
      const onDeselect = vi.fn();
      const chart = createChart(container, selectionSpec, { onSelect, onDeselect });

      const titleEl = container.querySelector('[data-chrome-key="title"]') as SVGElement | null;
      if (!titleEl) throw new Error('titleEl did not render');

      chart.select(elementRef.chrome('title'));
      expect(titleEl.getAttribute('data-selected')).toBe('true');
      chart.deselect();

      expect(onDeselect.mock.calls).toEqual([[chromeRef('title')]]);
      expect(chart.getSelectedElement()).toBeNull();
      expect(titleEl.hasAttribute('data-selected')).toBe(false);
      expect(container.querySelector('.oc-selection-overlay')).toBeNull();

      chart.destroy();
    });

    it('chart.select(ref) with an invalid ref is a silent no-op', () => {
      const onSelect = vi.fn();
      const chart = createChart(container, selectionSpec, { onSelect });

      // Select an element that doesn't exist in the chart
      const invalidRef = elementRef.chrome('footer');
      chart.select(invalidRef);

      // Should not fire onSelect since the element wasn't found in the DOM
      expect(onSelect).not.toHaveBeenCalled();
      expect(chart.getSelectedElement()).toBeNull();

      chart.destroy();
    });
  });

  // =========================================================================
  // Every emitted ref carries its authored-object path
  // =========================================================================
  describe('ElementRef.path', () => {
    it('is set on refs from Tab, clicks, and programmatic select()', () => {
      const selected: ElementRef[] = [];
      const chart = createChart(container, selectionSpec, {
        onSelect: (ref) => selected.push(ref),
      });
      const svg = getSvg(container);

      // Tab walks chrome then annotations.
      for (let i = 0; i < 4; i++) simulateKeyDown(svg, 'Tab');
      simulateClick(container.querySelector('[data-chrome-key="source"]')!);
      simulateClick(container.querySelector('[data-annotation-index="0"]')!);
      chart.select({ type: 'chrome', key: 'subtitle' });
      chart.select({ type: 'annotation', index: 0 });

      const annotation = { type: 'annotation', index: 0, path: '/annotations/0' };
      expect(selected).toEqual([
        chromeRef('title'),
        chromeRef('subtitle'),
        chromeRef('source'),
        annotation,
        chromeRef('source'),
        annotation,
        chromeRef('subtitle'),
        annotation,
      ]);
      expect(chart.getSelectedElement()).toEqual(annotation);

      chart.destroy();
    });

    it('legend and legend-entry refs point at the legend config', () => {
      const entry = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      entry.setAttribute('data-legend-index', '1');
      entry.setAttribute('data-legend-label', 'UK');
      expect(buildElementRef(entry, [])).toMatchObject({ type: 'legend-entry', path: '/legend' });
      expect(withElementPath({ type: 'legend' }, selectionSpec).path).toBe('/legend');
      expect(
        withElementPath({ type: 'legend-entry', series: 'UK', index: 1 }, selectionSpec).path,
      ).toBe('/legend');
    });
  });
});
