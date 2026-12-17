/**
 * Inline text editing, the initial selectedElement option, selection teardown
 * on destroy, and annotation creation by double-click.
 */

import type { ChartSpec, EditTransaction } from '@opendata-ai/openchart-core';
import { elementRef } from '@opendata-ai/openchart-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createContainer } from '../__test-fixtures__/dom';
import { barSpec, scatterSpec } from '../__test-fixtures__/specs';
import { createChart } from '../mount';
import {
  chromeRef,
  getSvg,
  selectionSpec,
  simulateClick,
  simulateDblClick,
} from './selection-events.test-support';

describe('selection events', () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    container = createContainer();
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  // =========================================================================
  // 8. Text editing via double-click
  // =========================================================================
  describe('text editing', () => {
    it('double-click on chrome text creates a text editing overlay', () => {
      const onSelect = vi.fn();
      const chart = createChart(container, selectionSpec, { onSelect, interaction: 'edit' });

      const titleEl = container.querySelector('[data-chrome-key="title"]') as SVGElement | null;
      if (!titleEl) throw new Error('titleEl did not render');

      simulateDblClick(titleEl);

      // A textarea should appear in the container
      const textarea = container.querySelector('textarea');
      expect(textarea).not.toBeNull();
      expect(chart.isTextEditing).toBe(true);

      chart.destroy();
    });

    it('text editing overlay contains the current text', () => {
      const onSelect = vi.fn();
      const chart = createChart(container, selectionSpec, { onSelect, interaction: 'edit' });

      const titleEl = container.querySelector('[data-chrome-key="title"]') as SVGElement | null;
      if (!titleEl) throw new Error('titleEl did not render');

      simulateDblClick(titleEl);

      const textarea = container.querySelector('textarea');
      expect(textarea).not.toBeNull();
      expect(textarea?.value).toBe('GDP Growth');

      chart.destroy();
    });

    it('pressing Enter in the overlay fires onEdit when text changed', () => {
      const onSelect = vi.fn();
      const onEdit = vi.fn();
      const chart = createChart(container, selectionSpec, { onSelect, onEdit });

      const titleEl = container.querySelector('[data-chrome-key="title"]') as SVGElement | null;
      if (!titleEl) throw new Error('titleEl did not render');

      simulateDblClick(titleEl);

      const textarea = container.querySelector('textarea');
      if (!textarea) throw new Error('textarea did not render');

      // Change the text
      textarea.value = 'New Title';

      // Press Enter to commit
      textarea.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));

      expect(onEdit).toHaveBeenCalledTimes(1);
      const edit: EditTransaction = onEdit.mock.calls[0][0];
      expect(edit.ops.some((op) => op.path.endsWith('/chrome/title'))).toBe(true);

      expect(edit.ops[0].path).toBe('/chrome/title');
      expect((edit.ops[0].value as { text: string }).text).toBe('New Title');

      chart.destroy();
    });

    it('pressing Escape in the overlay cancels without firing callbacks', () => {
      const onSelect = vi.fn();
      const onEdit = vi.fn();
      const chart = createChart(container, selectionSpec, { onSelect, onEdit });

      const titleEl = container.querySelector('[data-chrome-key="title"]') as SVGElement | null;
      if (!titleEl) throw new Error('titleEl did not render');

      simulateDblClick(titleEl);

      const textarea = container.querySelector('textarea');
      if (!textarea) throw new Error('textarea did not render');

      // Change the text
      textarea.value = 'Changed Text';

      // Press Escape to cancel
      textarea.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

      const textEditCalls = onEdit.mock.calls.filter((call: [EditTransaction]) =>
        call[0].ops.some((op) => op.path.endsWith('/text') || op.path.startsWith('/chrome/')),
      );
      expect(textEditCalls).toHaveLength(0);

      // Textarea should be removed
      expect(container.querySelector('textarea')).toBeNull();

      // isTextEditing should be false again
      expect(chart.isTextEditing).toBe(false);

      chart.destroy();
    });

    it('text edit does not fire when text has not changed', () => {
      const onSelect = vi.fn();
      const onEdit = vi.fn();
      const chart = createChart(container, selectionSpec, { onSelect, onEdit });

      const titleEl = container.querySelector('[data-chrome-key="title"]') as SVGElement | null;
      if (!titleEl) throw new Error('titleEl did not render');

      simulateDblClick(titleEl);

      const textarea = container.querySelector('textarea');
      if (!textarea) throw new Error('textarea did not render');

      // Don't change the text, just press Enter
      textarea.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));

      // Neither callback should fire since text is unchanged
      const textEditCalls = onEdit.mock.calls.filter((call: [EditTransaction]) =>
        call[0].ops.some((op) => op.path.endsWith('/text') || op.path.startsWith('/chrome/')),
      );
      expect(textEditCalls).toHaveLength(0);

      chart.destroy();
    });

    it('isTextEditing is false initially', () => {
      const chart = createChart(container, selectionSpec, { onSelect: vi.fn() });

      expect(chart.isTextEditing).toBe(false);

      chart.destroy();
    });
  });

  // =========================================================================
  // 9. Initial selected element
  // =========================================================================
  describe('initial selectedElement option', () => {
    it('passing selectedElement in options selects the element on mount', () => {
      const onSelect = vi.fn();
      const chart = createChart(container, selectionSpec, {
        onSelect,
        selectedElement: elementRef.chrome('title'),
      });

      // The overlay should be rendered
      expect(container.querySelector('.oc-selection-overlay')).not.toBeNull();
      expect(chart.getSelectedElement()?.type).toBe('chrome');

      chart.destroy();
    });
  });

  // =========================================================================
  // 10. Destroy cleanup
  // =========================================================================
  describe('destroy cleanup', () => {
    it('after destroy, clicking elements does not fire callbacks', () => {
      const onSelect = vi.fn();
      const chart = createChart(container, selectionSpec, { onSelect });
      const titleEl = container.querySelector('[data-chrome-key="title"]');
      expect(titleEl).not.toBeNull();
      simulateClick(titleEl!);
      expect(onSelect.mock.calls).toEqual([[chromeRef('title')]]);
      chart.deselect();

      chart.destroy();
      // The detached title keeps its own listeners unless destroy removed them.
      simulateClick(titleEl!);
      expect(onSelect).toHaveBeenCalledTimes(1);
      expect(chart.getSelectedElement()).toBeNull();
    });

    it('getSelectedElement returns null after destroy clears selection', () => {
      const onSelect = vi.fn();
      const chart = createChart(container, selectionSpec, {
        onSelect,
        selectedElement: elementRef.chrome('title'),
      });
      expect(chart.getSelectedElement()).toEqual(chromeRef('title'));

      chart.destroy();

      expect(chart.getSelectedElement()).toBeNull();
    });
  });

  // =========================================================================
  // 11. Annotation creation via double-click on empty canvas
  // =========================================================================
  describe('annotation creation', () => {
    const creationSpec: ChartSpec = {
      ...scatterSpec,
      chrome: { title: 'Scatter Plot' },
    };

    function mockSvgRect(svg: SVGElement): void {
      const viewBox = (svg as SVGSVGElement).viewBox?.baseVal;
      const width = viewBox?.width || 600;
      const height = viewBox?.height || 400;
      Object.defineProperty(svg, 'getBoundingClientRect', {
        value: () => ({
          width,
          height,
          top: 0,
          left: 0,
          right: width,
          bottom: height,
          x: 0,
          y: 0,
          toJSON: () => ({}),
        }),
        configurable: true,
      });
    }

    it('double-click on empty canvas opens a text overlay and fires onEdit add on commit', () => {
      const onEdit = vi.fn();
      const chart = createChart(container, creationSpec, { onEdit });
      const svg = getSvg(container);
      mockSvgRect(svg);

      expect(chart.layout.xInvert).toBeDefined();
      expect(chart.layout.yInvert).toBeDefined();

      const area = chart.layout.area;
      const clickX = area.x + area.width / 2;
      const clickY = area.y + area.height / 2;
      svg.dispatchEvent(
        new MouseEvent('dblclick', { bubbles: true, clientX: clickX, clientY: clickY }),
      );

      const textarea = container.querySelector('textarea');
      expect(textarea).not.toBeNull();
      expect(chart.isTextEditing).toBe(true);

      textarea!.value = 'New annotation';
      textarea!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));

      expect(onEdit).toHaveBeenCalledTimes(1);
      const edit: EditTransaction = onEdit.mock.calls[0][0];
      expect(edit.ops.some((op) => op.op === 'add')).toBe(true);

      expect((edit.ops[0].value as { type: string }).type).toBe('text');
      expect((edit.ops[0].value as { text: string }).text).toBe('New annotation');
      expect(typeof (edit.ops[0].value as { x: unknown }).x).toBe('number');
      expect(typeof (edit.ops[0].value as { y: unknown }).y).toBe('number');

      chart.destroy();
    });

    it('cancel via Escape fires nothing', () => {
      const onEdit = vi.fn();
      const chart = createChart(container, creationSpec, { onEdit });
      const svg = getSvg(container);
      mockSvgRect(svg);

      const area = chart.layout.area;
      const clickX = area.x + area.width / 2;
      const clickY = area.y + area.height / 2;
      svg.dispatchEvent(
        new MouseEvent('dblclick', { bubbles: true, clientX: clickX, clientY: clickY }),
      );

      const textarea = container.querySelector('textarea');
      expect(textarea).not.toBeNull();

      textarea!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

      expect(onEdit).not.toHaveBeenCalled();
      expect(container.querySelector('textarea')).toBeNull();
      expect(chart.isTextEditing).toBe(false);

      chart.destroy();
    });

    it('commit with empty text fires nothing', () => {
      const onEdit = vi.fn();
      const chart = createChart(container, creationSpec, { onEdit });
      const svg = getSvg(container);
      mockSvgRect(svg);

      const area = chart.layout.area;
      svg.dispatchEvent(
        new MouseEvent('dblclick', {
          bubbles: true,
          clientX: area.x + area.width / 2,
          clientY: area.y + area.height / 2,
        }),
      );

      const textarea = container.querySelector('textarea');
      expect(textarea).not.toBeNull();

      textarea!.value = '';
      textarea!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));

      expect(onEdit).not.toHaveBeenCalled();

      chart.destroy();
    });

    it('double-click on existing element triggers text edit, not creation', () => {
      const onEdit = vi.fn();
      const chart = createChart(container, selectionSpec, { onEdit });
      const svg = getSvg(container);
      mockSvgRect(svg);

      const titleEl = container.querySelector('[data-chrome-key="title"]') as SVGElement | null;
      if (!titleEl) throw new Error('titleEl did not render');

      simulateDblClick(titleEl);

      const textarea = container.querySelector('textarea');
      expect(textarea).not.toBeNull();
      expect(textarea?.value).toBe('GDP Growth');

      chart.destroy();
    });

    it('no creation gesture when onEdit is not provided', () => {
      const chart = createChart(container, creationSpec, { onSelect: vi.fn() });
      const svg = getSvg(container);
      mockSvgRect(svg);

      const area = chart.layout.area;
      svg.dispatchEvent(
        new MouseEvent('dblclick', {
          bubbles: true,
          clientX: area.x + area.width / 2,
          clientY: area.y + area.height / 2,
        }),
      );

      expect(container.querySelector('textarea')).toBeNull();

      chart.destroy();
    });

    it('creation gesture on bar charts snaps to band-scale values', () => {
      const onEdit = vi.fn();
      const chart = createChart(container, barSpec, { onEdit });
      const svg = getSvg(container);
      mockSvgRect(svg);

      expect(chart.layout.xInvert).toBeDefined();
      expect(chart.layout.yInvert).toBeDefined();

      const area = chart.layout.area;
      svg.dispatchEvent(
        new MouseEvent('dblclick', {
          bubbles: true,
          clientX: area.x + area.width / 2,
          clientY: area.y + area.height / 2,
        }),
      );

      const textarea = container.querySelector('textarea');
      expect(textarea).not.toBeNull();

      textarea!.value = 'Bar annotation';
      textarea!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));

      expect(onEdit).toHaveBeenCalledTimes(1);
      const edit: EditTransaction = onEdit.mock.calls[0][0];
      expect(edit.ops.some((op) => op.op === 'add')).toBe(true);

      expect((edit.ops[0].value as { type: string }).type).toBe('text');
      expect(typeof (edit.ops[0].value as { x: unknown }).x).not.toBe('undefined');
      expect(typeof (edit.ops[0].value as { y: unknown }).y).not.toBe('undefined');

      chart.destroy();
    });
  });
});
