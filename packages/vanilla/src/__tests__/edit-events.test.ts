import type { ChartSpec, EditTransaction } from '@opendata-ai/openchart-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createContainer, createMouseEvent } from '../__test-fixtures__/dom';
import { barSpec, lineSpec } from '../__test-fixtures__/specs';
import { encodePointerToken } from '../interactions/selection';
import { createChart } from '../mount';

// ---------------------------------------------------------------------------
// Shared specs
// ---------------------------------------------------------------------------

/**
 * Line chart with text annotation + connector, range, refline, chrome, legend,
 * and multi-series data (which produces series labels).
 */
const fullEditSpec: ChartSpec = {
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
const legendEditSpec: ChartSpec = { ...fullEditSpec, endpointLabels: false };

/** Simple text annotation spec for focused annotation tests. */
const textAnnotatedSpec: ChartSpec = {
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
const reorderedAnnotatedSpec: ChartSpec = {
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
const curvedAnnotatedSpec: ChartSpec = {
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
const rangeAnnotatedSpec: ChartSpec = {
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
const reflineAnnotatedSpec: ChartSpec = {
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
function simulateDrag(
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

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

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

/**
 * The transaction a (100,100) -> (150,130) drag of a text note at offset (10, -20)
 * emits: canonical placement pins the implicit diagonal anchor to 'right'.
 */
function peakDrag(guard: Record<string, unknown>, at = '/annotations/0'): EditTransaction {
  return {
    ops: [
      { op: 'set', path: `${at}/anchor`, value: 'right', expect: guard },
      { op: 'set', path: `${at}/offset`, value: { dx: 60, dy: 38 }, expect: guard },
      { op: 'set', path: `${at}/responsive`, value: false, expect: guard },
    ],
  } as EditTransaction;
}

/** A connector-endpoint drag of the first annotation. */
function connectorDrag(
  value: Record<string, { dx: number; dy: number }>,
  guard: Record<string, unknown>,
): EditTransaction {
  return {
    ops: [{ op: 'set', path: '/annotations/0/connectorOffset', value, expect: guard }],
  } as EditTransaction;
}

/** The cursor each draggable element shows: chrome texts, the legend and annotation labels. */
function grabCursors(container: HTMLElement) {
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

function valueAt<T>(tx: EditTransaction, suffix: string): T {
  const op = tx.ops.find((op) => op.path.endsWith(suffix));
  expect(op, `transaction operation ending in ${suffix}`).toBeDefined();
  return op!.value as T;
}
