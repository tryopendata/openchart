/**
 * Annotation drags in edit mode: the drag threshold, cursors and click
 * suppression, onEdit wiring, the element guard on annotation payloads, and
 * anchor handle drags through the chart scales.
 */

import type { ChartSpec, EditTransaction } from '@opendata-ai/openchart-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createContainer, createMouseEvent } from '../__test-fixtures__/dom';
import { barSpec } from '../__test-fixtures__/specs';
import { createChart } from '../mount';
import {
  connectorDrag,
  grabCursors,
  legendEditSpec,
  peakDrag,
  rangeAnnotatedSpec,
  reflineAnnotatedSpec,
  simulateDrag,
  textAnnotatedSpec,
  valueAt,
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
  // 1. createDragHandler utility (tested through annotation drag)
  // =========================================================================
  describe('createDragHandler utility (via annotation drag)', () => {
    it('sets cursor:grab on the element', () => {
      const onEdit = vi.fn();
      const chart = createChart(container, textAnnotatedSpec, { onEdit });

      const annotation = container.querySelector('.oc-annotation-text') as SVGGElement | null;
      if (!annotation) throw new Error('annotation was not rendered');

      expect(annotation.style.cursor).toBe('grab');
      chart.destroy();
    });

    it('fires onEnd with correct dx/dy after drag', () => {
      const onEdit = vi.fn();
      const chart = createChart(container, textAnnotatedSpec, { onEdit });

      const annotation = container.querySelector('.oc-annotation-text') as SVGGElement | null;
      if (!annotation) throw new Error('annotation was not rendered');

      const bounds = chart.layout.annotations[0].bounds!;
      expect(bounds.y).toBeGreaterThanOrEqual(chart.layout.area.y);
      expect(bounds.y + bounds.height).toBeLessThanOrEqual(
        chart.layout.area.y + chart.layout.area.height,
      );

      simulateDrag(annotation, 100, 100, 150, 130);

      // Canonical placement converts the implicit diagonal anchor into explicit right.
      expect(onEdit.mock.calls).toStrictEqual([[peakDrag({ type: 'text', text: 'Peak' })]]);

      chart.destroy();
    });

    it('does NOT fire onEnd when movement is below threshold (3px)', () => {
      const onEdit = vi.fn();
      const chart = createChart(container, textAnnotatedSpec, { onEdit });

      const annotation = container.querySelector('.oc-annotation-text') as SVGGElement | null;
      if (!annotation) throw new Error('annotation was not rendered');

      // Move less than 3px
      simulateDrag(annotation, 100, 100, 101, 101);

      expect(onEdit).not.toHaveBeenCalled();
      chart.destroy();
    });

    it('suppresses click event after real drag', () => {
      const onAnnotationClick = vi.fn();
      const onEdit = vi.fn();
      const chart = createChart(container, textAnnotatedSpec, { onAnnotationClick, onEdit });

      const annotation = container.querySelector('.oc-annotation-text') as SVGGElement | null;
      if (!annotation) throw new Error('annotation was not rendered');

      // Drag beyond threshold
      simulateDrag(annotation, 100, 100, 150, 130);

      // Fire a click right after drag
      annotation.dispatchEvent(createMouseEvent('click', 150, 130));

      expect(onEdit).toHaveBeenCalledTimes(1);
      // Click should be suppressed
      expect(onAnnotationClick).not.toHaveBeenCalled();

      chart.destroy();
    });

    it('sets cursor:grabbing during drag', () => {
      const onEdit = vi.fn();
      const chart = createChart(container, textAnnotatedSpec, { onEdit });

      const annotation = container.querySelector('.oc-annotation-text') as SVGGElement | null;
      if (!annotation) throw new Error('annotation was not rendered');

      annotation.dispatchEvent(createMouseEvent('mousedown', 100, 100));
      // During drag (after mousedown, before mouseup) the cursor should be grabbing
      expect(annotation.style.cursor).toBe('grabbing');

      // Complete the drag to clean up
      document.dispatchEvent(createMouseEvent('mousemove', 120, 110));
      document.dispatchEvent(createMouseEvent('mouseup', 120, 110));

      // After drag, cursor should revert to grab
      expect(annotation.style.cursor).toBe('grab');

      chart.destroy();
    });

    it('cleanup function removes all listeners', () => {
      const onEdit = vi.fn();
      const chart = createChart(container, textAnnotatedSpec, { onEdit });

      chart.destroy();

      // After destroy, dispatching events should not fire the callback
      document.dispatchEvent(createMouseEvent('mousemove', 200, 200));
      document.dispatchEvent(createMouseEvent('mouseup', 200, 200));

      expect(onEdit).not.toHaveBeenCalled();
    });
  });

  // =========================================================================
  // 2. onEdit callback integration
  // =========================================================================
  describe('onEdit callback integration', () => {
    it('when onEdit is NOT provided, no grab cursors appear on chrome/legend/labels', () => {
      // Mount without onEdit; the next case mounts the same spec with it.
      const chart = createChart(container, legendEditSpec, {});

      expect(grabCursors(container)).toEqual({
        chrome: ['', '', ''],
        legend: '',
        annotations: ['', '', ''],
      });

      chart.destroy();
    });

    it('when onEdit IS provided, grab cursors appear on editable elements', () => {
      const onEdit = vi.fn();
      const chart = createChart(container, legendEditSpec, { onEdit });

      expect(grabCursors(container)).toEqual({
        chrome: ['grab', 'grab', 'grab'],
        legend: 'grab',
        annotations: ['grab', 'grab', 'grab'],
      });

      chart.destroy();
    });

    it('dragging a text annotation fires only onEdit when only onEdit is provided', () => {
      const onEdit = vi.fn();
      const chart = createChart(container, textAnnotatedSpec, { onEdit });

      const annotation = container.querySelector('.oc-annotation-text') as SVGGElement | null;
      if (!annotation) throw new Error('annotation was not rendered');

      simulateDrag(annotation, 100, 100, 150, 130);

      expect(onEdit.mock.calls).toStrictEqual([[peakDrag({ type: 'text', text: 'Peak' })]]);

      chart.destroy();
    });
  });

  // =========================================================================
  // 8. element field on annotation edit payloads
  // =========================================================================
  describe('element field on annotation edit payloads', () => {
    it('keeps first-leaf drag pointers canonical', () => {
      const onEdit = vi.fn();
      const chart = createChart(container, { layer: [textAnnotatedSpec] }, { onEdit });
      const annotation = container.querySelector('.oc-annotation-text');
      expect(annotation).not.toBeNull();
      simulateDrag(annotation!, 100, 100, 150, 130);

      expect(onEdit.mock.calls).toStrictEqual([
        [peakDrag({ type: 'text', text: 'Peak' }, '/layer/0/annotations/0')],
      ]);
      chart.destroy();
    });

    it('text annotation drag includes element with index', () => {
      const onEdit = vi.fn();
      const chart = createChart(container, textAnnotatedSpec, { onEdit });

      const annotation = container.querySelector('.oc-annotation-text') as SVGGElement | null;
      if (!annotation) throw new Error('annotation was not rendered');

      simulateDrag(annotation, 100, 100, 150, 130);

      expect(onEdit.mock.calls).toStrictEqual([[peakDrag({ type: 'text', text: 'Peak' })]]);

      chart.destroy();
    });

    it('text annotation drag includes element with id when annotation has id', () => {
      const specWithId: ChartSpec = {
        ...barSpec,
        annotations: [
          {
            type: 'text',
            x: 10,
            y: 'A',
            text: 'Peak',
            id: 'test-id',
            offset: { dx: 10, dy: -20 },
            connector: true,
          },
        ],
      };
      const onEdit = vi.fn();
      const chart = createChart(container, specWithId, { onEdit });

      const annotation = container.querySelector('.oc-annotation-text') as SVGGElement | null;
      if (!annotation) throw new Error('annotation was not rendered');

      simulateDrag(annotation, 100, 100, 150, 130);

      expect(onEdit.mock.calls).toStrictEqual([
        [peakDrag({ type: 'text', text: 'Peak', id: 'test-id' })],
      ]);

      chart.destroy();
    });

    it('text annotation drag element.id is undefined when annotation has no id', () => {
      const onEdit = vi.fn();
      const chart = createChart(container, textAnnotatedSpec, { onEdit });

      const annotation = container.querySelector('.oc-annotation-text') as SVGGElement | null;
      if (!annotation) throw new Error('annotation was not rendered');

      simulateDrag(annotation, 100, 100, 150, 130);

      // toStrictEqual: an `id: undefined` key in the guard would fail here.
      expect(onEdit.mock.calls).toStrictEqual([[peakDrag({ type: 'text', text: 'Peak' })]]);

      chart.destroy();
    });

    it('connector endpoint drag includes element', () => {
      const specWithId: ChartSpec = {
        ...barSpec,
        annotations: [
          {
            type: 'text',
            x: 10,
            y: 'A',
            text: 'Peak',
            id: 'conn-id',
            offset: { dx: 10, dy: -20 },
            connector: true,
          },
        ],
      };
      const onEdit = vi.fn();
      const chart = createChart(container, specWithId, { onEdit });

      const annotationG = container.querySelector('.oc-annotation-text') as SVGGElement | null;
      if (!annotationG) throw new Error('annotationG was not rendered');

      const fromHandle = annotationG.querySelector(
        '.oc-connector-handle[data-endpoint="from"]',
      ) as SVGCircleElement | null;

      if (!fromHandle) throw new Error('fromHandle was not rendered');

      simulateDrag(fromHandle, 100, 100, 130, 115);

      expect(onEdit.mock.calls).toStrictEqual([
        [
          connectorDrag(
            { from: { dx: 30, dy: 15 } },
            { type: 'text', text: 'Peak', id: 'conn-id' },
          ),
        ],
      ]);

      chart.destroy();
    });

    it('range-label drag includes element', () => {
      const onEdit = vi.fn();
      const chart = createChart(container, rangeAnnotatedSpec, { onEdit });

      const rangeLabel = container.querySelector(
        '.oc-annotation-range .oc-annotation-label',
      ) as SVGTextElement | null;
      if (!rangeLabel) throw new Error('rangeLabel was not rendered');

      simulateDrag(rangeLabel, 100, 100, 140, 120);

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

    it('refline-label drag includes element', () => {
      const onEdit = vi.fn();
      const chart = createChart(container, reflineAnnotatedSpec, { onEdit });

      const reflineLabel = container.querySelector(
        '.oc-annotation-refline .oc-annotation-label',
      ) as SVGTextElement | null;
      if (!reflineLabel) throw new Error('reflineLabel was not rendered');

      simulateDrag(reflineLabel, 100, 100, 130, 115);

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
  // 9. wireAnchorDrag
  // =========================================================================
  describe('wireAnchorDrag', () => {
    it('anchor handle is created when onEdit is provided and annotation has a dot', () => {
      const onEdit = vi.fn();
      const chart = createChart(container, textAnnotatedSpec, { onEdit });

      const annotationG = container.querySelector('.oc-annotation-text') as SVGGElement | null;
      if (!annotationG) throw new Error('annotationG was not rendered');

      const handle = annotationG.querySelector('.oc-anchor-handle');
      expect(handle?.getAttribute('r')).toBe('4');
      expect(handle?.getAttribute('opacity')).toBe('0');

      chart.destroy();
    });

    it('anchor handle shows on mouseenter, hides on mouseleave', () => {
      const onEdit = vi.fn();
      const chart = createChart(container, textAnnotatedSpec, { onEdit });

      const annotationG = container.querySelector('.oc-annotation-text') as SVGGElement | null;
      if (!annotationG) throw new Error('annotationG was not rendered');

      const handle = annotationG.querySelector('.oc-anchor-handle');
      if (!handle) throw new Error('handle was not rendered');

      expect(handle.getAttribute('opacity')).toBe('0');

      annotationG.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
      expect(handle.getAttribute('opacity')).toBe('0.6');

      annotationG.dispatchEvent(new MouseEvent('mouseleave', { bubbles: true }));
      expect(handle.getAttribute('opacity')).toBe('0');

      chart.destroy();
    });

    it('dragging anchor handle fires onEdit with type annotation-anchor', () => {
      const onEdit = vi.fn();
      const chart = createChart(container, textAnnotatedSpec, { onEdit });

      const annotationG = container.querySelector('.oc-annotation-text') as SVGGElement | null;
      if (!annotationG) throw new Error('annotationG was not rendered');

      const handle = annotationG.querySelector('.oc-anchor-handle') as SVGCircleElement | null;
      if (!handle) throw new Error('handle was not rendered');

      const cx = Number(handle.getAttribute('cx'));
      const cy = Number(handle.getAttribute('cy'));
      simulateDrag(handle, cx, cy, cx + 30, cy + 20);

      const anchorCall = onEdit.mock.calls.find((call: [EditTransaction]) =>
        call[0].ops.some((op) => op.path.endsWith('/x')),
      );
      expect(anchorCall).toBeDefined();
      const edit: EditTransaction = anchorCall![0];
      expect(edit.ops.some((op) => op.path.endsWith('/x'))).toBe(true);

      // Each op guards against a concurrent edit replacing the annotation.
      for (const op of edit.ops) expect(op.expect).toEqual({ type: 'text', text: 'Peak' });
      expect(edit.ops.map((op) => op.path)).toEqual(['/annotations/0/x', '/annotations/0/y']);
      // x is quantitative: the 30px move converts through the x scale's px-per-unit.
      const ticks = chart.layout.axes.x!.ticks;
      const pxPerUnit =
        (ticks[1].position - ticks[0].position) /
        ((ticks[1].value as number) - (ticks[0].value as number));
      expect(valueAt<number>(edit, '/x')).toBeCloseTo(10 + 30 / pxPerUnit, 6);
      // y is a band: 20px stays inside the 'A' band.
      expect(valueAt(edit, '/y')).toBe('A');

      chart.destroy();
    });
  });
});
