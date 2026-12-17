import type { ChartSpec, EditTransaction } from '@opendata-ai/openchart-core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createContainer, createMouseEvent } from '../__test-fixtures__/dom';
import { lineSpec } from '../__test-fixtures__/specs';
import { type ChartInstance, createChart, type MountOptions } from '../mount';

const spec: ChartSpec = {
  ...lineSpec,
  animation: false,
  legend: { show: true },
  annotations: [
    { type: 'text', x: '2020-01-01', y: 10, text: 'Peak', offset: { dx: 10, dy: -20 } },
  ],
};
const charts: ChartInstance[] = [];
afterEach(() => {
  for (const chart of charts.splice(0)) chart.destroy();
  document.body.innerHTML = '';
});
function mount(options: MountOptions = {}, input = spec) {
  const container = createContainer();
  const chart = createChart(container, input, {
    interaction: 'read',
    autoResize: false,
    ...options,
  });
  charts.push(chart);
  const el = (selector: string) => {
    const found = container.querySelector<SVGElement>(selector);
    if (!found) throw new Error(`Missing ${selector}`);
    return found;
  };
  return { chart, container, el };
}
function key(el: Element, value: string, type = 'keydown') {
  el.dispatchEvent(new KeyboardEvent(type, { key: value, bubbles: true }));
}

describe('switching interaction in place', () => {
  it('keeps the SVG root, suppresses entrance, and enables axis selection', () => {
    const onSelect = vi.fn();
    const { chart, container, el } = mount(
      { onSelect },
      { ...spec, animation: { enter: { trigger: 'mount' } } },
    );
    const svg = el('svg');
    chart.setInteraction('select');
    expect(el('svg')).toBe(svg);
    expect(svg.classList.contains('oc-animate')).toBe(false);
    expect(container.querySelector('[data-animation-index]')).toBeNull();
    el('.oc-axis-y text').dispatchEvent(createMouseEvent('click'));
    expect(onSelect).toHaveBeenCalledExactlyOnceWith({
      type: 'axis',
      axis: 'y',
      path: '/encoding/y/axis',
    });
    expect(chart.getInteraction()).toBe('select');
  });

  it('preserves selection into edit and enables both dragging and keyboard nudges', async () => {
    const edits: EditTransaction[] = [];
    const { chart, el } = mount({ interaction: 'select', onEdit: (tx) => edits.push(tx) });
    chart.select({ type: 'annotation', index: 0 });
    const selected = chart.getSelectedElement();
    chart.setInteraction('edit');
    expect(chart.getSelectedElement()).toEqual(selected);
    expect(chart.getInteraction()).toBe('edit');
    key(el('svg'), 'ArrowRight');
    key(el('svg'), 'ArrowRight', 'keyup');
    await vi.waitFor(() => expect(edits).toHaveLength(1));
    el('.oc-annotation-text').dispatchEvent(createMouseEvent('mousedown', 100, 100));
    document.dispatchEvent(createMouseEvent('mousemove', 150, 130));
    document.dispatchEvent(createMouseEvent('mouseup', 150, 130));
    // Both gestures write the selected note's placement, guarded by its identity:
    // the nudge moves it 1px right of its authored dx 10, the drag 50px.
    const peak = { type: 'text', text: 'Peak' };
    expect(edits.map((tx) => tx.ops.map(({ op, path, expect }) => ({ op, path, expect })))).toEqual(
      Array.from({ length: 2 }, () => [
        { op: 'set', path: '/annotations/0/anchor', expect: peak },
        { op: 'set', path: '/annotations/0/offset', expect: peak },
        { op: 'set', path: '/annotations/0/responsive', expect: peak },
      ]),
    );
    expect(edits.map((tx) => (tx.ops[1].value as { dx: number }).dx)).toEqual([11, 60]);
  });

  it('clears selection silently, closes text editing and disarms when leaving edit', () => {
    const onDeselect = vi.fn();
    const onSelect = vi.fn();
    const onPlacementToolChange = vi.fn();
    const { chart, el, container } = mount({
      interaction: 'edit',
      onEdit: vi.fn(),
      onDeselect,
      onSelect,
      onPlacementToolChange,
    });
    el('[data-chrome-key="title"]').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    expect(chart.isTextEditing).toBe(true);
    chart.setPlacementTool({ type: 'range' });
    onSelect.mockClear();
    chart.setInteraction('read');
    expect(chart.getInteraction()).toBe('read');
    expect(chart.getSelectedElement()).toBeNull();
    expect(chart.isTextEditing).toBe(false);
    expect(container.querySelector('.oc-selection-overlay, textarea')).toBeNull();
    expect(chart.getPlacementTool()).toBeNull();
    expect(onPlacementToolChange).toHaveBeenCalledExactlyOnceWith(null);
    expect(onDeselect).not.toHaveBeenCalled();
    el('.oc-axis-y text').dispatchEvent(createMouseEvent('click'));
    expect(onSelect).not.toHaveBeenCalled();
    chart.setInteraction('select');
    chart.setInteraction('read');
    expect(onPlacementToolChange).toHaveBeenCalledTimes(1);
  });

  it('disarms on edit to select and preserves reader visibility and highlight across every mode', () => {
    const onPlacementToolChange = vi.fn();
    const { chart, el, container } = mount({ onEdit: vi.fn(), onPlacementToolChange });
    el('[data-legend-index="0"]').dispatchEvent(createMouseEvent('click'));
    chart.setHighlight(['UK']);
    const before = chart.layout.marks;
    for (const mode of ['select', 'edit', 'select', 'read'] as const) {
      chart.setInteraction(mode);
      expect(chart.getInteraction()).toBe(mode);
      expect(chart.layout.marks).toEqual(before);
      expect(container.querySelector('[data-mark-id][data-series="US"]')).toBeNull();
      if (mode === 'edit') chart.setPlacementTool({ type: 'text' });
    }
    expect(chart.getPlacementTool()).toBeNull();
    expect(onPlacementToolChange).toHaveBeenCalledExactlyOnceWith(null);
  });

  it('does not rerender for the current mode and ignores switches after destroy', () => {
    const { chart, el, container } = mount();
    const svg = el('svg');
    const title = el('[data-chrome-key="title"]');
    const generation = container.dataset.ocRenderGen;
    chart.setInteraction('read');
    expect(el('svg')).toBe(svg);
    expect(el('[data-chrome-key="title"]')).toBe(title);
    expect(container.dataset.ocRenderGen).toBe(generation);
    chart.destroy();
    expect(() => chart.setInteraction('edit')).not.toThrow();
    expect(chart.getInteraction()).toBe('read');
    expect(container.querySelector('svg')).toBeNull();
  });

  it('keeps the latest controlled revision when rebuilding the edit session', () => {
    const onEdit = vi.fn();
    const { chart, el } = mount({ interaction: 'select', revision: 1, onEdit });
    chart.update(spec, { revision: 2 });
    chart.select({ type: 'chrome', key: 'title' });
    chart.setInteraction('edit');
    key(el('svg'), 'Delete');
    expect(onEdit).toHaveBeenCalledExactlyOnceWith({
      revision: 2,
      ops: [{ op: 'remove', path: '/chrome/title' }],
    });
  });

  it('keeps the root when switching cancels a drag with a queued resize', () => {
    const onEdit = vi.fn();
    const { chart, el, container } = mount({ interaction: 'edit', onEdit });
    const svg = el('svg');
    const renders = () => Number(container.dataset.ocRenderGen);
    const before = renders();
    el('.oc-annotation-text').dispatchEvent(createMouseEvent('mousedown', 100, 100));
    document.dispatchEvent(createMouseEvent('mousemove', 150, 130));
    chart.resize();
    // The resize waits for the drag to end.
    expect(renders()).toBe(before);
    chart.setInteraction('select');
    expect(el('svg')).toBe(svg);
    expect(renders()).toBe(before + 1);

    // The cancelled drag's release neither edits nor replays the queued render.
    document.dispatchEvent(createMouseEvent('mouseup', 150, 130));
    expect(onEdit).not.toHaveBeenCalled();
    expect(renders()).toBe(before + 1);
    expect(chart.getInteraction()).toBe('select');
  });

  it('delivers one host click for a mark covered by the reader overlay', () => {
    const { chart, el, container } = mount();
    chart.setInteraction('select');
    const onClick = vi.fn();
    container.addEventListener('click', onClick);
    Object.defineProperty(document, 'elementsFromPoint', {
      value: () => [el('[data-voronoi-overlay]'), el('[data-mark-id]')],
      configurable: true,
    });
    try {
      el('[data-voronoi-overlay]').dispatchEvent(createMouseEvent('click'));
      // One click reaches the host, and it is the covered mark's, not the overlay's.
      expect(onClick.mock.calls.map(([event]) => (event as MouseEvent).target)).toEqual([
        el('[data-mark-id]'),
      ]);
    } finally {
      Reflect.deleteProperty(document, 'elementsFromPoint');
    }
  });

  it.each([
    '[data-mark-id]',
    '.oc-axis-y text',
  ])('does not add a note on a covered %s double-click', (selector) => {
    const { chart, el, container } = mount({ onEdit: vi.fn() });
    chart.setInteraction('edit');
    const svg = el('svg');
    svg.getBoundingClientRect = container.getBoundingClientRect;
    Object.defineProperty(document, 'elementsFromPoint', {
      value: () => [el('[data-voronoi-overlay]'), el(selector)],
      configurable: true,
    });
    try {
      const area = chart.layout.area;
      el('[data-voronoi-overlay]').dispatchEvent(
        createMouseEvent('dblclick', area.x + area.width / 2, area.y + area.height / 2),
      );
      expect(container.querySelector('textarea')).toBeNull();
    } finally {
      Reflect.deleteProperty(document, 'elementsFromPoint');
    }
  });
});
