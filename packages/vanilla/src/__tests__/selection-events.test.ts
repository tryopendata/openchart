import type { ChartSpec, EditTransaction, ElementRef } from '@opendata-ai/openchart-core';
import { elementRef } from '@opendata-ai/openchart-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createContainer } from '../__test-fixtures__/dom';
import { barSpec, lineSpec, scatterSpec } from '../__test-fixtures__/specs';
import { buildElementRef, withElementPath } from '../interactions/selection';
import { createChart } from '../mount';

// ---------------------------------------------------------------------------
// Shared specs
// ---------------------------------------------------------------------------

/**
 * Line chart with chrome, annotations, multi-series (produces legend + series labels).
 * Useful for testing selection across different element types.
 */
const selectionSpec: ChartSpec = {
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
const chromeOnlySpec: ChartSpec = {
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
function simulateClick(el: Element): void {
  el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
}

/**
 * Dispatch a double-click event on an element.
 */
function simulateDblClick(el: Element): void {
  el.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
}

/**
 * Dispatch a keydown event on an element.
 */
function simulateKeyDown(el: Element, key: string, opts?: { shiftKey?: boolean }): void {
  el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, ...opts }));
}

/** The ref a chrome element's selection reports, path included. */
function chromeRef(key: 'title' | 'subtitle' | 'source'): ElementRef {
  return { type: 'chrome', key, path: `/chrome/${key}` };
}

/**
 * Find the SVG element inside a container.
 */
function getSvg(container: HTMLDivElement): SVGElement {
  return container.querySelector('svg') as SVGElement;
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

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

      // Now press Delete: should NOT fire onEdit for deletion since text editing is active
      simulateKeyDown(getSvg(container), 'Delete');

      // onEdit should not have been called with type 'delete'
      const deleteCalls = onEdit.mock.calls.filter((call: [EditTransaction]) =>
        call[0].ops.some((op) => op.op === 'remove'),
      );
      expect(deleteCalls).toHaveLength(0);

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
      chart.destroy();

      // The SVG is removed, so we can't click. But verify no errors.
      expect(onSelect).not.toHaveBeenCalled();
    });

    it('getSelectedElement returns null after destroy clears selection', () => {
      const onSelect = vi.fn();
      const chart = createChart(container, selectionSpec, {
        onSelect,
        selectedElement: elementRef.chrome('title'),
      });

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
      chart.select({ type: 'chrome', key: 'subtitle' });
      chart.select({ type: 'annotation', index: 0 });

      expect(selected.map((r) => r.type)).toEqual(expect.arrayContaining(['chrome', 'annotation']));
      for (const ref of selected) expect(ref.path).toEqual(expect.stringMatching(/^\//));
      expect(selected.find((r) => r.type === 'chrome')?.path).toBe('/chrome/title');
      expect(selected.at(-1)).toMatchObject({ type: 'annotation', path: '/annotations/0' });
      expect(chart.getSelectedElement()?.path).toBe('/annotations/0');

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
