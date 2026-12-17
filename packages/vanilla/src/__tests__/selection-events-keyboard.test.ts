/**
 * Selection overlay, keyboard deletion, Escape and Tab navigation, hover
 * feedback, and a selection carried across chart updates.
 */

import type { EditTransaction } from '@opendata-ai/openchart-core';
import { elementRef } from '@opendata-ai/openchart-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createContainer } from '../__test-fixtures__/dom';
import { createChart } from '../mount';
import {
  chromeOnlySpec,
  chromeRef,
  getSvg,
  selectionSpec,
  simulateClick,
  simulateDblClick,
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

  // =========================================================================
  // 3. Selection overlay
  // =========================================================================
  describe('selection overlay', () => {
    it('oc-selection-overlay group appears after selection', () => {
      const onSelect = vi.fn();
      const chart = createChart(container, selectionSpec, { onSelect });

      const titleEl = container.querySelector('[data-chrome-key="title"]') as SVGElement | null;
      if (!titleEl) throw new Error('titleEl did not render');

      // No overlay initially
      expect(container.querySelector('.oc-selection-overlay')).toBeNull();

      simulateClick(titleEl);

      // Overlay should now exist
      expect(container.querySelector('.oc-selection-overlay')).not.toBeNull();

      chart.destroy();
    });

    it('selection overlay disappears after deselection', () => {
      const onSelect = vi.fn();
      const onDeselect = vi.fn();
      const chart = createChart(container, selectionSpec, { onSelect, onDeselect });

      const titleEl = container.querySelector('[data-chrome-key="title"]') as SVGElement | null;
      if (!titleEl) throw new Error('titleEl did not render');

      // Select
      simulateClick(titleEl);
      expect(container.querySelector('.oc-selection-overlay')).not.toBeNull();

      // Deselect by clicking empty area
      const svg = getSvg(container);
      svg.dispatchEvent(new MouseEvent('click', { bubbles: false }));

      expect(container.querySelector('.oc-selection-overlay')).toBeNull();

      chart.destroy();
    });
  });

  // =========================================================================
  // 4. Deletion via keyboard
  // =========================================================================
  describe('deletion via keyboard', () => {
    it('Delete key fires onEdit({ type: "delete" }) when an element is selected', () => {
      const onSelect = vi.fn();
      const onEdit = vi.fn();
      const chart = createChart(container, selectionSpec, { onSelect, onEdit });

      const titleEl = container.querySelector('[data-chrome-key="title"]') as SVGElement | null;
      if (!titleEl) throw new Error('titleEl did not render');

      simulateClick(titleEl);
      simulateKeyDown(getSvg(container), 'Delete');

      expect(onEdit).toHaveBeenCalledTimes(1);
      const edit: EditTransaction = onEdit.mock.calls[0][0];
      expect(edit.ops.some((op) => op.op === 'remove')).toBe(true);

      expect(edit.ops[0].path).toMatch(/^\/chrome\//);

      chart.destroy();
    });

    it('Backspace key fires onEdit({ type: "delete" }) when an element is selected', () => {
      const onSelect = vi.fn();
      const onEdit = vi.fn();
      const chart = createChart(container, selectionSpec, { onSelect, onEdit });

      const titleEl = container.querySelector('[data-chrome-key="title"]') as SVGElement | null;
      if (!titleEl) throw new Error('titleEl did not render');

      simulateClick(titleEl);
      simulateKeyDown(getSvg(container), 'Backspace');

      expect(onEdit).toHaveBeenCalledTimes(1);
      const edit: EditTransaction = onEdit.mock.calls[0][0];
      expect(edit.ops.some((op) => op.op === 'remove')).toBe(true);

      chart.destroy();
    });

    it('Delete key does nothing when no element is selected', () => {
      const onEdit = vi.fn();
      const chart = createChart(container, selectionSpec, { onSelect: vi.fn(), onEdit });

      simulateKeyDown(getSvg(container), 'Delete');

      expect(onEdit).not.toHaveBeenCalled();

      // Near miss: the same key on a selected title removes exactly that title.
      const titleEl = container.querySelector('[data-chrome-key="title"]') as SVGElement | null;
      if (!titleEl) throw new Error('titleEl did not render');
      simulateClick(titleEl);
      simulateKeyDown(getSvg(container), 'Delete');
      expect(
        onEdit.mock.calls.map(([edit]: [EditTransaction]) =>
          edit.ops.map((op) => [op.op, op.path]),
        ),
      ).toEqual([[['remove', '/chrome/title']]]);

      chart.destroy();
    });

    it('Delete key does nothing when text editing is active', () => {
      const onSelect = vi.fn();
      const onEdit = vi.fn();
      const chart = createChart(container, selectionSpec, { onSelect, onEdit });

      const titleEl = container.querySelector('[data-chrome-key="title"]') as SVGElement | null;
      if (!titleEl) throw new Error('titleEl did not render');

      // Select and enter text editing via double-click
      simulateDblClick(titleEl);
      expect(chart.isTextEditing).toBe(true);
      expect(chart.getSelectedElement()).toEqual(chromeRef('title'));

      // Delete belongs to the open editor: no edit of any kind, and it stays open.
      simulateKeyDown(getSvg(container), 'Delete');

      expect(onEdit.mock.calls).toEqual([]);
      expect(chart.isTextEditing).toBe(true);
      expect(container.querySelectorAll('textarea')).toHaveLength(1);

      chart.destroy();
    });
  });

  // =========================================================================
  // 5. Keyboard events
  // =========================================================================
  describe('keyboard events', () => {
    it('Escape key deselects the selected element and fires onDeselect', () => {
      const onSelect = vi.fn();
      const onDeselect = vi.fn();
      const chart = createChart(container, selectionSpec, { onSelect, onDeselect });

      const titleEl = container.querySelector('[data-chrome-key="title"]') as SVGElement | null;
      if (!titleEl) throw new Error('titleEl did not render');

      simulateClick(titleEl);
      expect(chart.getSelectedElement()).not.toBeNull();

      simulateKeyDown(getSvg(container), 'Escape');

      expect(onDeselect).toHaveBeenCalledTimes(1);
      expect(chart.getSelectedElement()).toBeNull();

      chart.destroy();
    });

    it('Escape key does nothing when nothing is selected', () => {
      const onDeselect = vi.fn();
      const chart = createChart(container, selectionSpec, { onSelect: vi.fn(), onDeselect });

      simulateKeyDown(getSvg(container), 'Escape');

      expect(onDeselect).not.toHaveBeenCalled();

      // Near miss: with the title selected, the same key deselects it once.
      const titleEl = container.querySelector('[data-chrome-key="title"]') as SVGElement | null;
      if (!titleEl) throw new Error('titleEl did not render');
      simulateClick(titleEl);
      simulateKeyDown(getSvg(container), 'Escape');
      expect(onDeselect.mock.calls).toEqual([[chromeRef('title')]]);

      chart.destroy();
    });

    it('Tab and Shift+Tab cycle through editable elements when one is selected', () => {
      const onSelect = vi.fn();
      const onDeselect = vi.fn();
      const chart = createChart(container, chromeOnlySpec, { onSelect, onDeselect });

      // First select the title by clicking it
      const titleEl = getSvg(container).querySelector('[data-chrome-key="title"]');
      if (!titleEl) throw new Error('titleEl did not render');
      titleEl.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      expect(onSelect.mock.calls).toEqual([[chromeRef('title')]]);

      // Tab should cycle to the next element (subtitle), deselecting title
      simulateKeyDown(getSvg(container), 'Tab');

      expect(onDeselect.mock.calls).toEqual([[chromeRef('title')]]);
      expect(onSelect.mock.calls).toEqual([[chromeRef('title')], [chromeRef('subtitle')]]);
      getSvg(container).dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true }),
      );
      expect(chart.getSelectedElement()).toEqual(chromeRef('title'));

      // Shift+Tab past the first element releases selection and focus (no keyboard trap).
      const exit = new KeyboardEvent('keydown', {
        key: 'Tab',
        shiftKey: true,
        bubbles: true,
        cancelable: true,
      });
      getSvg(container).dispatchEvent(exit);
      expect(exit.defaultPrevented).toBe(false);
      expect(chart.getSelectedElement()).toBeNull();

      chart.destroy();
    });

    it('Tab past the last editable element lets focus leave the chart', () => {
      const chart = createChart(container, chromeOnlySpec, { onSelect: vi.fn() });
      const svg = getSvg(container);
      let prevented = 0;
      for (let i = 0; i < 20; i++) {
        const tab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
        svg.dispatchEvent(tab);
        if (!tab.defaultPrevented) break;
        prevented++;
      }
      expect(prevented).toBeGreaterThan(0);
      expect(prevented).toBeLessThan(20);
      expect(chart.getSelectedElement()).toBeNull();
      chart.destroy();
    });

    it('selection callbacks alone keep reader keyboard navigation', () => {
      const chart = createChart(container, selectionSpec, { onSelect: vi.fn() });
      expect(container.getAttribute('tabindex')).toBe('0');
      chart.destroy();
    });
  });

  // =========================================================================
  // 6. Selection persistence across updates
  // =========================================================================
  describe('selection persistence across updates', () => {
    const selectedKeys = () =>
      [...container.querySelectorAll('[data-selected="true"]')].map((el) =>
        el.getAttribute('data-chrome-key'),
      );
    const chromeElement = (key: string) => {
      const el = container.querySelector(`[data-chrome-key="${key}"]`);
      if (!el) throw new Error(`no ${key} chrome element`);
      return el;
    };

    it('keeps the selection on the redrawn element across chart.update()', () => {
      const onSelect = vi.fn();
      const onDeselect = vi.fn();
      const chart = createChart(container, selectionSpec, { onSelect, onDeselect });
      simulateClick(chromeElement('title'));
      expect(onSelect.mock.calls).toEqual([[chromeRef('title')]]);

      chart.update({
        ...selectionSpec,
        chrome: { ...selectionSpec.chrome, title: 'GDP, revised' },
      });

      // The new title element carries the selection; the host hears nothing new.
      expect(chromeElement('title').textContent).toBe('GDP, revised');
      expect(chart.getSelectedElement()).toEqual(chromeRef('title'));
      expect(selectedKeys()).toEqual(['title']);
      expect(container.querySelectorAll('.oc-selection-overlay')).toHaveLength(1);
      expect(onSelect).toHaveBeenCalledTimes(1);
      expect(onDeselect).not.toHaveBeenCalled();

      // Selection wiring is live on the new SVG: a click on empty space clears it.
      simulateClick(getSvg(container));
      expect(onDeselect.mock.calls).toEqual([[chromeRef('title')]]);
      expect(selectedKeys()).toEqual([]);
      chart.destroy();
    });

    it('clears and announces a selection whose element the update removes', async () => {
      const chart = createChart(container, selectionSpec, { onSelect: vi.fn() });
      simulateClick(chromeElement('source'));
      expect(selectedKeys()).toEqual(['source']);
      const live = container.querySelector('[aria-live="polite"]');
      await vi.waitFor(() => expect(live?.textContent).toBe('Selected Source'));

      chart.update({ ...selectionSpec, chrome: { title: 'GDP Growth' } });

      expect(container.querySelector('[data-chrome-key="source"]')).toBeNull();
      expect(chart.getSelectedElement()).toBeNull();
      expect(selectedKeys()).toEqual([]);
      expect(container.querySelector('.oc-selection-overlay')).toBeNull();
      expect(live?.textContent).toBe('Selection cleared');
      chart.destroy();
    });

    it('chart.update(spec, { selectedElement: ref }) moves the selection without a callback', () => {
      const onSelect = vi.fn();
      const onDeselect = vi.fn();
      const chart = createChart(container, selectionSpec, { onSelect, onDeselect });
      simulateClick(chromeElement('title'));
      expect(selectedKeys()).toEqual(['title']);

      chart.update(selectionSpec, { selectedElement: elementRef.chrome('subtitle') });

      expect(chart.getSelectedElement()).toEqual(chromeRef('subtitle'));
      expect(selectedKeys()).toEqual(['subtitle']);
      expect(container.querySelectorAll('.oc-selection-overlay')).toHaveLength(1);
      // The host chose this selection, so it is not echoed back.
      expect(onSelect.mock.calls).toEqual([[chromeRef('title')]]);
      expect(onDeselect).not.toHaveBeenCalled();
      chart.destroy();
    });
  });

  // =========================================================================
  // 7. Hover feedback
  // =========================================================================
  describe('hover feedback', () => {
    it('mouse enter on editable element adds oc-editable-hover class', () => {
      const onSelect = vi.fn();
      const chart = createChart(container, selectionSpec, { onSelect });

      const titleEl = container.querySelector('[data-chrome-key="title"]') as SVGElement | null;
      if (!titleEl) throw new Error('titleEl did not render');

      // Trigger mouseenter (uses capture so dispatch on the target itself)
      titleEl.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));

      expect(titleEl.classList.contains('oc-editable-hover')).toBe(true);

      chart.destroy();
    });

    it('mouse leave removes oc-editable-hover class', () => {
      const onSelect = vi.fn();
      const chart = createChart(container, selectionSpec, { onSelect });

      const titleEl = container.querySelector('[data-chrome-key="title"]') as SVGElement | null;
      if (!titleEl) throw new Error('titleEl did not render');

      // Add hover class first
      titleEl.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
      expect(titleEl.classList.contains('oc-editable-hover')).toBe(true);

      // Remove hover class
      titleEl.dispatchEvent(new MouseEvent('mouseleave', { bubbles: true }));
      expect(titleEl.classList.contains('oc-editable-hover')).toBe(false);

      chart.destroy();
    });
  });
});
