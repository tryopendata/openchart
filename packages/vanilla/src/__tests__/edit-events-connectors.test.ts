/**
 * Connector endpoint handles in edit mode: hover visibility, the offsets each
 * endpoint drag emits, render-order independence and curved connectors.
 */

import type { ChartSpec, EditTransaction } from '@opendata-ai/openchart-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createContainer } from '../__test-fixtures__/dom';
import { barSpec } from '../__test-fixtures__/specs';
import { createChart } from '../mount';
import {
  connectorDrag,
  curvedAnnotatedSpec,
  reorderedAnnotatedSpec,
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
  // 6. wireConnectorEndpointDrag
  // =========================================================================
  describe('wireConnectorEndpointDrag', () => {
    it('connector handles are created dynamically when onEdit is provided', () => {
      const onEdit = vi.fn();
      const chart = createChart(container, textAnnotatedSpec, { onEdit });

      const annotationG = container.querySelector('.oc-annotation-text') as SVGGElement | null;
      if (!annotationG) throw new Error('annotationG was not rendered');

      // One hidden handle per connector endpoint.
      expect(annotationG.querySelector('.oc-annotation-connector')).not.toBeNull();
      const handles = [...annotationG.querySelectorAll('.oc-connector-handle')];
      expect(handles.map((h) => h.getAttribute('data-endpoint')).sort()).toEqual(['from', 'to']);

      chart.destroy();
    });

    it('handles appear on mouseenter of annotation group', () => {
      const onEdit = vi.fn();
      const chart = createChart(container, textAnnotatedSpec, { onEdit });

      const annotationG = container.querySelector('.oc-annotation-text') as SVGGElement | null;
      if (!annotationG) throw new Error('annotationG was not rendered');

      const handles = annotationG.querySelectorAll('.oc-connector-handle');
      expect(handles).toHaveLength(2);

      // Initially handles should be invisible (opacity: 0)
      for (const h of handles) {
        expect(h.getAttribute('opacity')).toBe('0');
      }

      // Trigger mouseenter on the annotation group
      annotationG.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));

      // Now handles should be visible
      for (const h of handles) {
        expect(h.getAttribute('opacity')).toBe('0.6');
      }

      chart.destroy();
    });

    it('handles disappear on mouseleave', () => {
      const onEdit = vi.fn();
      const chart = createChart(container, textAnnotatedSpec, { onEdit });

      const annotationG = container.querySelector('.oc-annotation-text') as SVGGElement | null;
      if (!annotationG) throw new Error('annotationG was not rendered');

      const handles = annotationG.querySelectorAll('.oc-connector-handle');
      expect(handles).toHaveLength(2);

      // Show handles first
      annotationG.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
      for (const h of handles) {
        expect(h.getAttribute('opacity')).toBe('0.6');
      }
      // Then hide them
      annotationG.dispatchEvent(new MouseEvent('mouseleave', { bubbles: true }));

      for (const h of handles) {
        expect(h.getAttribute('opacity')).toBe('0');
      }

      chart.destroy();
    });

    it('dragging a handle fires onEdit with type annotation-connector and correct endpoint/offset', () => {
      const onEdit = vi.fn();
      const chart = createChart(container, textAnnotatedSpec, { onEdit });

      const annotationG = container.querySelector('.oc-annotation-text') as SVGGElement | null;
      if (!annotationG) throw new Error('annotationG was not rendered');

      // Find the "from" handle
      const fromHandle = annotationG.querySelector(
        '.oc-connector-handle[data-endpoint="from"]',
      ) as SVGCircleElement | null;

      if (!fromHandle) throw new Error('fromHandle was not rendered');

      simulateDrag(fromHandle, 100, 100, 130, 115);

      // No existing connectorOffset, so offset = delta (30, 15)
      expect(onEdit.mock.calls).toStrictEqual([
        [connectorDrag({ from: { dx: 30, dy: 15 } }, { type: 'text', text: 'Peak' })],
      ]);

      chart.destroy();
    });

    it('a "from" handle drag takes EFFECT: writing the fired offset back to the spec moves the connector', () => {
      // The roundtrip the other handle tests skip: host receives the edit, writes
      // `connectorOffset.from` into the spec, calls update() -- and the connector
      // origin must actually move by the dragged delta. Auto-placed on purpose:
      // Pass 2 moves every auto annotation, which is exactly the path that used to
      // drop the offset on the floor.
      const onEdit = vi.fn();
      const autoAnnotatedSpec: ChartSpec = {
        ...barSpec,
        annotations: [{ type: 'text', x: 10, y: 'A', text: 'Peak', connector: true }],
      };
      const chart = createChart(container, autoAnnotatedSpec, { onEdit });

      const before = chart.layout.annotations?.[0]?.label?.connector?.from;
      expect(before).toBeTruthy();
      const beforeX = before!.x;
      const beforeY = before!.y;

      const fromHandle = container.querySelector(
        '.oc-connector-handle[data-endpoint="from"]',
      ) as SVGCircleElement | null;
      expect(fromHandle).toBeTruthy();

      simulateDrag(fromHandle!, 100, 100, 130, 118);

      expect(onEdit).toHaveBeenCalledTimes(1);
      const edit: EditTransaction = onEdit.mock.calls[0][0];
      expect(edit.ops.some((op) => op.path.endsWith('/connectorOffset'))).toBe(true);
      expect(
        valueAt<Record<string, { dx: number; dy: number }>>(edit, '/connectorOffset').from,
      ).toEqual({ dx: 30, dy: 18 });

      // Host writes the edit back to the spec and re-renders.
      chart.update({
        ...autoAnnotatedSpec,
        annotations: [
          {
            ...autoAnnotatedSpec.annotations![0],
            connectorOffset: {
              from: valueAt<Record<string, { dx: number; dy: number }>>(edit, '/connectorOffset')
                .from,
            },
          },
        ],
      } as ChartSpec);

      const after = chart.layout.annotations?.[0]?.label?.connector?.from;
      expect(after).toBeTruthy();
      // Moved by the dragged delta (30, 18), within half a pixel.
      expect(after!.x - beforeX).toBeCloseTo(30, 0);
      expect(after!.y - beforeY).toBeCloseTo(18, 0);

      chart.destroy();
    });

    it('dragging the "to" handle fires onEdit with endpoint "to"', () => {
      const onEdit = vi.fn();
      const chart = createChart(container, textAnnotatedSpec, { onEdit });

      const annotationG = container.querySelector('.oc-annotation-text') as SVGGElement | null;
      if (!annotationG) throw new Error('annotationG was not rendered');

      const toHandle = annotationG.querySelector(
        '.oc-connector-handle[data-endpoint="to"]',
      ) as SVGCircleElement | null;

      if (!toHandle) throw new Error('toHandle was not rendered');

      simulateDrag(toHandle, 100, 100, 140, 125);

      // No existing connectorOffset, so offset = delta (40, 25)
      expect(onEdit.mock.calls).toStrictEqual([
        [connectorDrag({ to: { dx: 40, dy: 25 } }, { type: 'text', text: 'Peak' })],
      ]);

      chart.destroy();
    });

    it('dragging one endpoint keeps the authored offset of the other', () => {
      const onEdit = vi.fn();
      const spec: ChartSpec = {
        ...textAnnotatedSpec,
        annotations: [
          {
            type: 'text',
            x: 10,
            y: 'A',
            text: 'Peak',
            offset: { dx: 10, dy: -20 },
            connector: true,
            connectorOffset: { to: { dx: 4, dy: -6 } },
          },
        ],
      };
      const chart = createChart(container, spec, { onEdit });
      const fromHandle = container.querySelector('.oc-connector-handle[data-endpoint="from"]');
      if (!fromHandle) throw new Error('fromHandle was not rendered');

      simulateDrag(fromHandle, 100, 100, 130, 115);

      expect(onEdit.mock.calls).toStrictEqual([
        [
          connectorDrag(
            { to: { dx: 4, dy: -6 }, from: { dx: 30, dy: 15 } },
            { type: 'text', text: 'Peak' },
          ),
        ],
      ]);
      chart.destroy();
    });

    // The engine sorts annotations by zIndex, so the order the renderer draws them
    // in is NOT the order they appear in the spec. Edit mode maps a dragged label
    // back to its spec annotation, and if it maps by render position it edits the
    // wrong one -- you drag one callout and a different one jumps.
    describe('drags map to the right spec annotation, whatever the render order', () => {
      it('drags the annotation you grabbed, not the one that shares its slot', () => {
        const onEdit = vi.fn();
        const chart = createChart(container, reorderedAnnotatedSpec, { onEdit });

        // Grab by identity, not by position: this is the one the user clicked.
        const secondG = container.querySelector(
          '.oc-annotation-text[data-annotation-id="second"]',
        ) as SVGGElement;
        expect(secondG).toBeTruthy();

        simulateDrag(secondG, 100, 100, 120, 110);

        expect(onEdit).toHaveBeenCalledTimes(1);
        const edit: EditTransaction = onEdit.mock.calls[0][0];
        expect(edit.ops.some((op) => op.path.endsWith('/offset'))).toBe(true);

        // The edit must carry the annotation whose label was actually dragged.
        // Pre-fix this returned the *other* one (zIndex had swapped their slots).
        expect(edit.ops[0].expect?.id).toBe('second');

        chart.destroy();
      });

      it('each label carries the index of its own spec annotation', () => {
        const chart = createChart(container, reorderedAnnotatedSpec, { onEdit: vi.fn() });

        const groups = Array.from(
          container.querySelectorAll('.oc-annotation-text'),
        ) as SVGGElement[];
        expect(groups).toHaveLength(2);

        for (const g of groups) {
          const id = g.getAttribute('data-annotation-id');
          const index = Number(g.getAttribute('data-annotation-index'));
          const expected = reorderedAnnotatedSpec.annotations!.findIndex(
            (a) => 'id' in a && a.id === id,
          );
          expect(index).toBe(expected);
        }

        chart.destroy();
      });
    });

    // A curved connector has no <line> to read x2/y2 from, so edit mode recovers
    // the tip by parsing the arrowhead polyline (`polyline.oc-annotation-arrowhead`,
    // whose middle point is the tip). If that selector ever stops matching what the
    // renderer emits, `querySelector` returns null, the tip silently falls back to
    // (0, 0), and the "to" handle jumps to the SVG origin. Nothing else in this file
    // renders an arrowed connector, so these are the only tests that can catch it.
    describe('curved connector (the arrowhead-tip path)', () => {
      it('renders exactly one arrowhead polyline that edit mode can find', () => {
        const chart = createChart(container, curvedAnnotatedSpec, { onEdit: vi.fn() });

        const annotationG = container.querySelector('.oc-annotation-text') as SVGGElement;
        expect(annotationG).toBeTruthy();
        // The path the renderer draws...
        expect(annotationG.querySelector('path.oc-annotation-connector')).toBeTruthy();
        // ...and the exact selector the drag code uses to find its tip.
        const arrowheads = annotationG.querySelectorAll('polyline.oc-annotation-arrowhead');
        expect(arrowheads).toHaveLength(1);

        chart.destroy();
      });

      it('puts the "to" handle on the arrowhead tip, not at the origin', () => {
        const chart = createChart(container, curvedAnnotatedSpec, { onEdit: vi.fn() });

        const annotationG = container.querySelector('.oc-annotation-text') as SVGGElement;
        const arrowhead = annotationG.querySelector(
          'polyline.oc-annotation-arrowhead',
        ) as SVGPolylineElement;
        const toHandle = annotationG.querySelector(
          '.oc-connector-handle[data-endpoint="to"]',
        ) as SVGCircleElement;
        expect(toHandle).toBeTruthy();

        // "baseLeft tip baseRight" -- the tip is the middle point.
        const [tipX, tipY] = (arrowhead.getAttribute('points')?.split(' ')[1] ?? '').split(',');
        expect(Number(tipX)).toBeGreaterThan(0);

        expect(Number(toHandle.getAttribute('cx'))).toBeCloseTo(Number(tipX), 3);
        expect(Number(toHandle.getAttribute('cy'))).toBeCloseTo(Number(tipY), 3);

        chart.destroy();
      });

      it('dragging the "to" handle of a curved connector fires a real edit', () => {
        const onEdit = vi.fn();
        const chart = createChart(container, curvedAnnotatedSpec, { onEdit });

        const annotationG = container.querySelector('.oc-annotation-text') as SVGGElement;
        const toHandle = annotationG.querySelector(
          '.oc-connector-handle[data-endpoint="to"]',
        ) as SVGCircleElement;
        expect(toHandle).toBeTruthy();

        simulateDrag(toHandle, 100, 100, 130, 115);

        expect(onEdit.mock.calls).toStrictEqual([
          [connectorDrag({ to: { dx: 30, dy: 15 } }, { type: 'text', text: 'Peak' })],
        ]);

        chart.destroy();
      });
    });
  });
});
