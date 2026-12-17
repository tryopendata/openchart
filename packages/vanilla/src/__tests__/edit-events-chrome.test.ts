/**
 * Label, chrome and legend drags in edit mode, transient legend visibility,
 * and the RFC 6901 spec pointers carried by selection and edit payloads.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createContainer, createMouseEvent } from '../__test-fixtures__/dom';
import { lineSpec } from '../__test-fixtures__/specs';
import { encodePointerToken } from '../interactions/selection';
import { createChart } from '../mount';
import {
  connectorDrag,
  curvedAnnotatedSpec,
  fullEditSpec,
  legendEditSpec,
  rangeAnnotatedSpec,
  reflineAnnotatedSpec,
  simulateDrag,
  textAnnotatedSpec,
} from './edit-events.test-support';

describe('edit events', () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    container = createContainer();
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  // =========================================================================
  // 3. wireAnnotationLabelDrag (range/refline)
  // =========================================================================
  describe('wireAnnotationLabelDrag', () => {
    it('range annotation labels get cursor:grab when onEdit is provided', () => {
      const onEdit = vi.fn();
      const chart = createChart(container, rangeAnnotatedSpec, { onEdit });

      const rangeLabel = container.querySelector(
        '.oc-annotation-range .oc-annotation-label',
      ) as SVGTextElement | null;
      if (!rangeLabel) throw new Error('rangeLabel was not rendered');

      expect(rangeLabel.style.cursor).toBe('grab');
      chart.destroy();
    });

    it('dragging a range label fires onEdit with type range-label and accumulated labelOffset', () => {
      const onEdit = vi.fn();
      const chart = createChart(container, rangeAnnotatedSpec, { onEdit });

      const rangeLabel = container.querySelector(
        '.oc-annotation-range .oc-annotation-label',
      ) as SVGTextElement | null;
      if (!rangeLabel) throw new Error('rangeLabel was not rendered');

      simulateDrag(rangeLabel, 100, 100, 140, 120);

      // Original labelOffset (5, 3) + drag delta (40, 20) = (45, 23)
      expect(onEdit.mock.calls).toStrictEqual([
        [
          {
            ops: [
              {
                op: 'set',
                path: '/annotations/0/labelOffset',
                value: { dx: 45, dy: 23 },
                expect: { type: 'range', text: 'Boom Period' },
              },
            ],
          },
        ],
      ]);

      chart.destroy();
    });

    it('refline annotation labels get cursor:grab when onEdit is provided', () => {
      const onEdit = vi.fn();
      const chart = createChart(container, reflineAnnotatedSpec, { onEdit });

      const reflineLabel = container.querySelector(
        '.oc-annotation-refline .oc-annotation-label',
      ) as SVGTextElement | null;
      if (!reflineLabel) throw new Error('reflineLabel was not rendered');

      expect(reflineLabel.style.cursor).toBe('grab');
      chart.destroy();
    });

    it('dragging a refline label fires onEdit with type refline-label and accumulated labelOffset', () => {
      const onEdit = vi.fn();
      const chart = createChart(container, reflineAnnotatedSpec, { onEdit });

      const reflineLabel = container.querySelector(
        '.oc-annotation-refline .oc-annotation-label',
      ) as SVGTextElement | null;
      if (!reflineLabel) throw new Error('reflineLabel was not rendered');

      simulateDrag(reflineLabel, 100, 100, 130, 115);

      // Original labelOffset (2, -4) + drag delta (30, 15) = (32, 11)
      expect(onEdit.mock.calls).toStrictEqual([
        [
          {
            ops: [
              {
                op: 'set',
                path: '/annotations/0/labelOffset',
                value: { dx: 32, dy: 11 },
                expect: { type: 'refline', text: 'Target' },
              },
            ],
          },
        ],
      ]);

      chart.destroy();
    });
  });

  // =========================================================================
  // 4. wireChromeDrag
  // =========================================================================
  describe('wireChromeDrag', () => {
    it('chrome text elements get cursor:grab when onEdit is provided', () => {
      const onEdit = vi.fn();
      const chart = createChart(container, fullEditSpec, { onEdit });

      const chromeTexts = container.querySelectorAll('.oc-chrome text[data-chrome-key]');
      expect(chromeTexts.length).toBeGreaterThan(0);

      for (const el of chromeTexts) {
        expect((el as HTMLElement).style.cursor).toBe('grab');
      }

      chart.destroy();
    });

    it('dragging a chrome element fires onEdit with type chrome, correct key, text, and accumulated offset', () => {
      const onEdit = vi.fn();
      const chart = createChart(container, fullEditSpec, { onEdit });

      const titleEl = container.querySelector(
        '.oc-chrome text[data-chrome-key="title"]',
      ) as SVGTextElement | null;
      if (!titleEl) throw new Error('titleEl was not rendered');

      simulateDrag(titleEl, 100, 100, 130, 115);

      // The title's text is carried through unchanged; with no existing offset the
      // offset is the drag delta (30, 15).
      expect(onEdit.mock.calls).toStrictEqual([
        [
          {
            ops: [
              {
                op: 'set',
                path: '/chrome/title',
                value: { text: 'GDP Growth', offset: { dx: 30, dy: 15 } },
              },
            ],
          },
        ],
      ]);

      chart.destroy();
    });
  });

  // =========================================================================
  // 5. wireLegendDrag
  // =========================================================================
  describe('wireLegendDrag', () => {
    it('legend group gets cursor:grab when onEdit is provided', () => {
      const onEdit = vi.fn();
      const chart = createChart(container, legendEditSpec, { onEdit });

      const legendG = container.querySelector('.oc-legend') as SVGGElement | null;
      if (!legendG) throw new Error('legendG was not rendered');

      expect(legendG.style.cursor).toBe('grab');
      chart.destroy();
    });

    it('dragging legend fires onEdit with type legend and accumulated offset', () => {
      const onEdit = vi.fn();
      const chart = createChart(container, legendEditSpec, { onEdit });

      const legendG = container.querySelector('.oc-legend') as SVGGElement | null;
      if (!legendG) throw new Error('legendG was not rendered');

      simulateDrag(legendG, 200, 50, 250, 70);

      // The spec has no legend object yet, so the edit adds one.
      expect(onEdit.mock.calls).toStrictEqual([
        [{ ops: [{ op: 'add', path: '/legend', value: { offset: { dx: 50, dy: 20 } } }] }],
      ]);

      chart.destroy();
    });

    it('click event after drag is suppressed (does not fire onLegendToggle)', () => {
      const onLegendToggle = vi.fn();
      const onEdit = vi.fn();
      const chart = createChart(container, legendEditSpec, { onLegendToggle, onEdit });

      const legendG = container.querySelector('.oc-legend') as SVGGElement | null;
      if (!legendG) throw new Error('legendG was not rendered');

      // Drag the legend
      simulateDrag(legendG, 200, 50, 250, 70);

      // Fire a click after drag
      legendG.dispatchEvent(createMouseEvent('click', 250, 70));

      expect(onEdit).toHaveBeenCalledTimes(1);
      // Click should have been suppressed by the drag handler
      expect(onLegendToggle).not.toHaveBeenCalled();

      chart.destroy();
    });
  });

  // =========================================================================
  // 7. legend-toggle onEdit payload
  // =========================================================================
  describe('transient legend visibility', () => {
    it('reports visibility through onLegendToggle without a durable transaction', () => {
      const onEdit = vi.fn();
      const onLegendToggle = vi.fn();
      const chart = createChart(
        container,
        { ...lineSpec, legend: { show: true, position: 'top' } },
        { onEdit, onLegendToggle },
      );
      const entry = container.querySelector(
        '.oc-legend:not(.oc-legend--size) [data-legend-index]',
      )!;
      expect(entry).not.toBeNull();
      const series = entry.getAttribute('data-legend-label')!;
      entry.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      expect(onLegendToggle).toHaveBeenLastCalledWith(series, false);
      container
        .querySelector(`[data-legend-label="${series}"]`)!
        .dispatchEvent(new MouseEvent('click', { bubbles: true }));
      expect(onLegendToggle).toHaveBeenLastCalledWith(series, true);
      expect(onEdit).not.toHaveBeenCalled();
      chart.destroy();
    });
  });

  // =========================================================================
  // 8. Spec-pointer paths on edit events (RFC 6901)
  // =========================================================================
  describe('spec-pointer paths (RFC 6901)', () => {
    it('delete edit carries path from buildElementRef', () => {
      const onEdit = vi.fn();
      const onSelect = vi.fn();
      const chart = createChart(container, textAnnotatedSpec, { onEdit, onSelect });

      const annotation = container.querySelector('.oc-annotation-text') as SVGGElement | null;
      if (!annotation) throw new Error('annotation was not rendered');

      annotation.dispatchEvent(createMouseEvent('click', 100, 100));
      expect(onSelect).toHaveBeenCalled();

      const svg = container.querySelector('svg')!;
      svg.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }));

      expect(onEdit.mock.calls).toStrictEqual([
        [
          {
            ops: [{ op: 'remove', path: '/annotations/0', expect: { type: 'text', text: 'Peak' } }],
          },
        ],
      ]);

      chart.destroy();
    });

    it('select annotation carries path from buildElementRef', () => {
      const onSelect = vi.fn();
      const chart = createChart(container, textAnnotatedSpec, { onEdit: vi.fn(), onSelect });

      const annotation = container.querySelector('.oc-annotation-text') as SVGGElement | null;
      if (!annotation) throw new Error('annotation was not rendered');

      annotation.dispatchEvent(createMouseEvent('click', 100, 100));
      expect(onSelect.mock.calls).toEqual([
        [{ type: 'annotation', index: 0, path: '/annotations/0' }],
      ]);

      chart.destroy();
    });

    it('buildElementRef produces /chrome/<key> path for chrome elements', () => {
      const onSelect = vi.fn();
      const chart = createChart(container, fullEditSpec, { onEdit: vi.fn(), onSelect });

      const titleEl = container.querySelector(
        '.oc-chrome text[data-chrome-key="title"]',
      ) as SVGTextElement | null;
      if (!titleEl) throw new Error('titleEl was not rendered');

      titleEl.dispatchEvent(createMouseEvent('click', 100, 100));
      expect(onSelect.mock.calls).toEqual([
        [{ type: 'chrome', key: 'title', path: '/chrome/title' }],
      ]);

      chart.destroy();
    });

    it('buildElementRef produces /legend path for legend clicks', () => {
      const onSelect = vi.fn();
      const chart = createChart(container, legendEditSpec, { onEdit: vi.fn(), onSelect });

      const legendG = container.querySelector('.oc-legend') as SVGGElement | null;
      if (!legendG) throw new Error('legendG was not rendered');

      legendG.dispatchEvent(createMouseEvent('click', 200, 50));
      expect(onSelect.mock.calls).toEqual([[{ type: 'legend', path: '/legend' }]]);

      chart.destroy();
    });

    it('curved connector drag includes connectorOffset path', () => {
      const onEdit = vi.fn();
      const chart = createChart(container, curvedAnnotatedSpec, { onEdit });

      const annotationG = container.querySelector('.oc-annotation-text') as SVGGElement;
      const toHandle = annotationG?.querySelector(
        '.oc-connector-handle[data-endpoint="to"]',
      ) as SVGCircleElement;
      if (!toHandle) throw new Error('toHandle was not rendered');

      simulateDrag(toHandle, 100, 100, 130, 115);

      expect(onEdit.mock.calls).toStrictEqual([
        [connectorDrag({ to: { dx: 30, dy: 15 } }, { type: 'text', text: 'Peak' })],
      ]);

      chart.destroy();
    });
  });

  // =========================================================================
  // 9. RFC 6901 token escaping
  // =========================================================================
  describe('RFC 6901 token escaping', () => {
    it('encodePointerToken escapes ~ and / per RFC 6901', () => {
      expect(encodePointerToken('US/UK')).toBe('US~1UK');
      expect(encodePointerToken('A~B')).toBe('A~0B');
      expect(encodePointerToken('a~b/c')).toBe('a~0b~1c');
      expect(encodePointerToken('plain')).toBe('plain');
    });
  });
});
