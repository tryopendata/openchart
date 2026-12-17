import type { ChartSpec, EditTransaction } from '@opendata-ai/openchart-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createContainer, createMouseEvent } from '../__test-fixtures__/dom';
import { barSpec, lineSpec } from '../__test-fixtures__/specs';
import { createChart, type MountOptions, resolveInteractionMode } from '../mount';

const textAnnotatedSpec: ChartSpec = {
  ...barSpec,
  annotations: [
    { type: 'text', x: 10, y: 'A', text: 'Peak', offset: { dx: 10, dy: -20 }, connector: true },
  ],
};

const fullEditSpec: ChartSpec = {
  ...lineSpec,
  annotations: [
    { type: 'text', x: '2020-01-01', y: 10, text: 'Peak', offset: { dx: 10, dy: -20 } },
  ],
  chrome: { title: 'GDP Growth', subtitle: 'US vs UK over time', source: 'World Bank' },
};

function simulateDrag(el: Element): void {
  el.dispatchEvent(createMouseEvent('mousedown', 100, 100));
  document.dispatchEvent(createMouseEvent('mousemove', 150, 130));
  document.dispatchEvent(createMouseEvent('mouseup', 150, 130));
}

function key(el: Element, k: string): void {
  el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
}

describe('interaction mode', () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    container = createContainer();
  });

  afterEach(() => {
    document.body.innerHTML = '';
    vi.restoreAllMocks();
  });

  const focusedMarks = () =>
    [...container.querySelectorAll('.oc-mark-focused')].map((el) =>
      el.getAttribute('data-mark-id'),
    );

  function mount(spec: ChartSpec, options: MountOptions) {
    const chart = createChart(container, spec, { autoResize: false, ...options });
    const svg = container.querySelector('svg') as SVGSVGElement;
    const annotation = () => container.querySelector('.oc-annotation-text') as SVGGElement;
    return { chart, svg, annotation };
  }

  describe('resolveInteractionMode', () => {
    const fn = () => {};
    it.each<[MountOptions | undefined, string]>([
      [undefined, 'read'],
      [{}, 'read'],
      [{ onSelect: fn }, 'select'],
      [{ onDeselect: fn }, 'select'],
      [{ onEdit: fn }, 'edit'],
      [{ onEdit: fn, onSelect: fn }, 'edit'],
      [{ interaction: 'read', onEdit: fn }, 'read'],
      [{ interaction: 'select', onEdit: fn }, 'select'],
      [{ interaction: 'edit' }, 'edit'],
    ])('%o resolves to %s', (opts, mode) => {
      expect(resolveInteractionMode(opts)).toBe(mode);
    });
  });

  describe('read', () => {
    it('has no selection, drag, or delete even with callbacks', () => {
      const onSelect = vi.fn();
      const onEdit = vi.fn();
      const { chart, svg, annotation } = mount(textAnnotatedSpec, {
        interaction: 'read',
        onSelect,
        onEdit,
      });

      expect(annotation().style.cursor).not.toBe('grab');
      annotation().dispatchEvent(createMouseEvent('click', 100, 100));
      expect(onSelect).not.toHaveBeenCalled();
      expect(chart.getSelectedElement()).toBeNull();

      simulateDrag(annotation());
      key(svg, 'Delete');
      expect(onEdit).not.toHaveBeenCalled();
      chart.destroy();
    });

    it('ignores programmatic and initial selection', () => {
      const ref = { type: 'chrome', key: 'title' } as const;
      const { chart } = mount(fullEditSpec, { selectedElement: ref });
      expect(chart.getSelectedElement()).toBeNull();
      chart.select(ref);
      expect(chart.getSelectedElement()).toBeNull();
      expect(container.querySelector('.oc-selection-overlay')).toBeNull();
      chart.destroy();
    });

    it('is the inferred mode without callbacks and keeps reader keyboard nav', () => {
      const { chart, svg } = mount(barSpec, {});
      expect(chart.getInteraction()).toBe('read');
      key(svg, 'ArrowRight');
      expect(focusedMarks()).toEqual(['rect-0']);
      chart.destroy();
    });

    it('chrome and legend are not draggable', () => {
      // endpointLabels: false brings back the legend the cursor check needs.
      const spec = { ...fullEditSpec, endpointLabels: false };
      const cursors = () => ({
        chrome: [...container.querySelectorAll('.oc-chrome text[data-chrome-key]')].map(
          (el) => (el as SVGElement).style.cursor,
        ),
        legend: (container.querySelector('.oc-legend') as SVGGElement | null)?.style.cursor,
      });
      const read = mount(spec, { interaction: 'read', onEdit: vi.fn() });
      expect(cursors()).toEqual({ chrome: ['', '', ''], legend: '' });
      read.chart.destroy();

      // The same spec and handler in edit mode make them draggable.
      const edit = mount(spec, { interaction: 'edit', onEdit: vi.fn() });
      expect(cursors()).toEqual({ chrome: ['grab', 'grab', 'grab'], legend: 'grab' });
      edit.chart.destroy();
    });
  });

  describe('select', () => {
    it.each<[string, Partial<MountOptions>]>([
      ['explicit', { interaction: 'select', onEdit: vi.fn() }],
      ['inferred from onSelect', {}],
    ])('%s: selects, keeps reader arrows, and never edits', (_label, extra) => {
      const onSelect = vi.fn();
      const { chart, svg, annotation } = mount(textAnnotatedSpec, { onSelect, ...extra });
      const onEdit = extra.onEdit as ReturnType<typeof vi.fn> | undefined;

      expect(chart.getInteraction()).toBe('select');
      annotation().dispatchEvent(createMouseEvent('click', 100, 100));
      const ref = { type: 'annotation', index: 0, path: '/annotations/0' };
      expect(onSelect.mock.calls).toEqual([[ref]]);
      expect(chart.getSelectedElement()).toEqual(ref);

      // Arrows still move the reader's data-point focus; nothing is nudged.
      const before = chart.layout.annotations[0].label!.x;
      key(svg, 'ArrowRight');
      expect(focusedMarks()).toEqual(['rect-0']);
      key(svg, 'Escape');
      expect(chart.layout.annotations[0].label!.x).toBe(before);

      // No drags, delete, or text editing.
      expect(annotation().style.cursor).not.toBe('grab');
      simulateDrag(annotation());
      annotation().dispatchEvent(createMouseEvent('click', 100, 100));
      key(svg, 'Delete');
      key(svg, 'Enter');
      annotation().dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
      expect(chart.isTextEditing).toBe(false);
      expect(container.querySelector('textarea, input, [contenteditable]')).toBeNull();
      if (onEdit) expect(onEdit).not.toHaveBeenCalled();
      chart.destroy();
    });

    it('Tab selects editable elements', () => {
      const onSelect = vi.fn();
      const { chart, svg } = mount(fullEditSpec, { interaction: 'select', onSelect });
      key(svg, 'Tab');
      expect(onSelect.mock.calls).toEqual([
        [{ type: 'chrome', key: 'title', path: '/chrome/title' }],
      ]);
      expect(chart.getSelectedElement()).toEqual(onSelect.mock.calls[0][0]);
      chart.destroy();
    });
  });

  describe('edit', () => {
    it('inferred from onEdit: arrows nudge instead of navigating', () => {
      const transactions: EditTransaction[] = [];
      const { chart, svg, annotation } = mount(textAnnotatedSpec, {
        onEdit: (tx) => transactions.push(tx),
      });
      expect(annotation().style.cursor).toBe('grab');
      annotation().dispatchEvent(createMouseEvent('click', 100, 100));
      key(svg, 'ArrowRight');
      expect(container.querySelector('.oc-mark-focused')).toBeNull();
      key(svg, 'Escape');
      // One nudge, 1px right of the authored dx 10, flushed by Escape.
      const peak = { type: 'text', text: 'Peak' };
      expect(transactions).toStrictEqual([
        {
          ops: [
            { op: 'set', path: '/annotations/0/anchor', value: 'right', expect: peak },
            { op: 'set', path: '/annotations/0/offset', value: { dx: 11, dy: 8 }, expect: peak },
            { op: 'set', path: '/annotations/0/responsive', value: false, expect: peak },
          ],
        },
      ]);
      chart.destroy();
    });

    it('drags emit edits', () => {
      const onEdit = vi.fn();
      const { chart, annotation } = mount(textAnnotatedSpec, { onEdit });
      simulateDrag(annotation());
      expect(
        onEdit.mock.calls.map(([tx]) => tx.ops.map((op: { path: string }) => op.path)),
      ).toEqual([['/annotations/0/anchor', '/annotations/0/offset', '/annotations/0/responsive']]);
      chart.destroy();
    });

    it("warns once when interaction: 'edit' has no onEdit sink", () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const { chart, annotation } = mount(textAnnotatedSpec, { interaction: 'edit' });
      chart.resize();
      chart.update({ ...textAnnotatedSpec });
      const sinkWarnings = warn.mock.calls.filter((c) => String(c[0]).includes('onEdit'));
      expect(sinkWarnings).toHaveLength(1);
      // Selection still works in edit mode.
      annotation().dispatchEvent(createMouseEvent('click', 100, 100));
      expect(chart.getSelectedElement()).toMatchObject({ type: 'annotation' });
      chart.destroy();
    });

    it('does not warn when onEdit is provided', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const { chart } = mount(textAnnotatedSpec, { interaction: 'edit', onEdit: vi.fn() });
      expect(warn.mock.calls.some((c) => String(c[0]).includes('onEdit'))).toBe(false);
      chart.destroy();
    });
  });
});
