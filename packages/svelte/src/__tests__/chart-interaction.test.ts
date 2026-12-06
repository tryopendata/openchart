import type { ChartSpec } from '@opendata-ai/openchart-core';
import * as vanilla from '@opendata-ai/openchart-vanilla';
import { render, waitFor } from '@testing-library/svelte';
import { flushSync } from 'svelte';
import { fromStore, writable } from 'svelte/store';
import { describe, expect, it, vi } from 'vitest';
import Chart from '../Chart.svelte';

function props(options: vanilla.MountOptions) {
  return {
    spec,
    autoResize: false,
    interaction: options.interaction,
    theme: options.theme,
    selectionColor: options.selectionColor,
    selectedElement: options.selectedElement,
    onedit: options.onEdit,
    onselect: options.onSelect,
    ondeselect: options.onDeselect,
    onplacementtoolchange: options.onPlacementToolChange,
  };
}

async function renderChart(options: vanilla.MountOptions) {
  const view = render(Chart, { props: props(options) });
  await waitFor(() => expect(view.container.querySelector('svg')).not.toBeNull());
  return {
    container: view.container,
    async rerender(next: vanilla.MountOptions) {
      await view.rerender(props(next));
    },
  };
}

const spec: ChartSpec = {
  mark: 'line',
  animation: false,
  data: [
    { x: 1, y: 10 },
    { x: 2, y: 20 },
  ],
  encoding: {
    x: { field: 'x', type: 'ordinal' },
    y: { field: 'y', type: 'quantitative' },
  },
  chrome: { title: 'Example' },
  annotations: [{ type: 'text', x: 1, y: 10, text: 'Note', id: 'note', responsive: false }],
};

const mounts = vi.spyOn(vanilla, 'createChart');

function currentChart(): vanilla.ChartInstance {
  return mounts.mock.results.at(-1)!.value;
}

function click(container: HTMLElement, selector: string) {
  container.querySelector(selector)!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
}

describe('Chart interaction props', () => {
  it('applies controlled selection without taking external focus', async () => {
    const selections: unknown[] = [];
    const onSelect = (value: unknown) => selections.push(value);
    const view = await renderChart({ interaction: 'select', onSelect });
    const input = document.createElement('input');
    document.body.append(input);
    try {
      input.focus();
      await view.rerender({
        interaction: 'select',
        onSelect,
        selectedElement: { type: 'chrome', key: 'title' },
      });
      expect(document.activeElement).toBe(input);
      expect(currentChart().getSelectedElement()).toEqual({
        type: 'chrome',
        key: 'title',
        path: '/chrome/title',
      });
      expect(view.container.querySelector('.oc-title')?.getAttribute('data-selected')).toBe('true');
      expect(view.container.querySelector('.oc-selection-overlay rect')).not.toBeNull();
      expect(selections).toEqual([{ type: 'chrome', key: 'title', path: '/chrome/title' }]);
    } finally {
      input.remove();
    }
  });

  it('passes selection focus options through its handle', async () => {
    const selections: unknown[] = [];
    const view = render(Chart, {
      props: props({ interaction: 'select', onSelect: (value) => selections.push(value) }),
    });
    await waitFor(() => expect(view.container.querySelector('svg')).not.toBeNull());
    const input = document.createElement('input');
    view.container.append(input);
    input.focus();
    view.component.select({ type: 'chrome', key: 'title' }, { focus: false });
    expect(document.activeElement).toBe(input);
    expect(view.component.getSelectedElement()).toEqual({
      type: 'chrome',
      key: 'title',
      path: '/chrome/title',
    });
    expect(view.container.querySelector('.oc-title')?.getAttribute('data-selected')).toBe('true');
    expect(view.container.querySelector('.oc-selection-overlay rect')).not.toBeNull();
    expect(selections).toEqual([{ type: 'chrome', key: 'title', path: '/chrome/title' }]);
    view.component.select({ type: 'chrome', key: 'title' });
    expect(document.activeElement).toBe(view.container.querySelector('svg'));
  });

  it('switches explicit modes on the same instance and SVG', async () => {
    const onSelect = vi.fn(),
      onEdit = vi.fn();
    const view = await renderChart({ interaction: 'read', onSelect, onEdit });
    const chart = currentChart(),
      svg = view.container.querySelector('svg');
    const switchMode = vi.spyOn(chart, 'setInteraction');
    click(view.container, '.oc-title');
    expect(onSelect).not.toHaveBeenCalled();
    for (const interaction of ['select', 'edit', 'read'] as const) {
      await view.rerender({ interaction, onSelect, onEdit });
      expect(currentChart()).toBe(chart);
      expect(view.container.querySelector('svg')).toBe(svg);
      expect(chart.getInteraction()).toBe(interaction);
      expect(switchMode).toHaveBeenLastCalledWith(interaction);
    }
    expect(switchMode).toHaveBeenCalledTimes(3);
  });

  it('adds, replaces and removes inferred listeners without remounting', async () => {
    const onSelect = vi.fn(),
      onEdit = vi.fn(),
      nextEdit = vi.fn();
    const view = await renderChart({});
    const chart = currentChart(),
      svg = view.container.querySelector('svg');
    expect(chart.getInteraction()).toBe('read');
    await view.rerender({ onSelect });
    expect(currentChart()).toBe(chart);
    expect(chart.getInteraction()).toBe('select');
    click(view.container, '.oc-title');
    expect(onSelect).toHaveBeenCalledExactlyOnceWith({
      type: 'chrome',
      key: 'title',
      path: '/chrome/title',
    });
    await view.rerender({ onSelect, onEdit });
    expect(currentChart()).toBe(chart);
    expect(chart.getInteraction()).toBe('edit');
    await view.rerender({ onSelect, onEdit: nextEdit });
    click(view.container, '[data-annotation-index="0"]');
    view.container
      .querySelector('svg')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }));
    expect(onEdit).not.toHaveBeenCalled();
    expect(nextEdit).toHaveBeenCalledTimes(1);
    expect(nextEdit.mock.calls[0][0].ops).toEqual([
      { op: 'remove', path: '/annotations/0', expect: { id: 'note', text: 'Note', type: 'text' } },
    ]);
    await view.rerender({ onSelect, onEdit: undefined });
    expect(chart.getInteraction()).toBe('select');
    await view.rerender({ onSelect: undefined, onEdit: undefined });
    expect(chart.getInteraction()).toBe('read');
    expect(view.container.querySelector('svg')).toBe(svg);
    expect(currentChart()).toBe(chart);
  });

  it('infers select mode from a deselect listener added after mount', async () => {
    const view = await renderChart({});
    const chart = currentChart(),
      svg = view.container.querySelector('svg');
    const onDeselect = vi.fn();
    await view.rerender({ onDeselect });
    expect(currentChart()).toBe(chart);
    expect(chart.getInteraction()).toBe('select');
    click(view.container, '.oc-title');
    chart.deselect();
    expect(onDeselect).toHaveBeenCalledExactlyOnceWith({
      type: 'chrome',
      key: 'title',
      path: '/chrome/title',
    });
    await view.rerender({ onDeselect: undefined });
    expect(chart.getInteraction()).toBe('read');
    expect(view.container.querySelector('svg')).toBe(svg);
  });

  it('keeps an explicit read mode when listeners change', async () => {
    const view = await renderChart({ interaction: 'read' });
    const chart = currentChart(),
      svg = view.container.querySelector('svg');
    const onEdit = vi.fn(),
      onSelect = vi.fn();
    await view.rerender({ interaction: 'read', onEdit, onSelect });
    expect(currentChart()).toBe(chart);
    expect(view.container.querySelector('svg')).toBe(svg);
    expect(chart.getInteraction()).toBe('read');
    click(view.container, '.oc-title');
    expect(onSelect).not.toHaveBeenCalled();
  });

  it.each([
    'select',
    'edit',
  ] as const)('restores controlled selection when entering %s from read', async (interaction) => {
    const selectedElement = { type: 'chrome', key: 'title' } as const;
    const onEdit = vi.fn(),
      onSelect = vi.fn();
    const mode = writable<vanilla.InteractionMode>('read');
    const currentMode = fromStore(mode);
    const view = render(Chart, {
      props: {
        ...props({ selectedElement, onEdit, onSelect }),
        get interaction() {
          return currentMode.current;
        },
      },
    });
    await waitFor(() => expect(view.container.querySelector('svg')).not.toBeNull());
    const chart = currentChart(),
      svg = view.container.querySelector('svg');
    expect(chart.getSelectedElement()).toBeNull();
    flushSync(() => mode.set(interaction));
    expect(chart.getSelectedElement()).toEqual({ ...selectedElement, path: '/chrome/title' });
    expect(view.container.querySelector('.oc-selection-overlay')).not.toBeNull();
    flushSync(() => mode.set('read'));
    expect(chart.getSelectedElement()).toBeNull();
    flushSync(() => mode.set(interaction));
    expect(chart.getSelectedElement()).toEqual({ ...selectedElement, path: '/chrome/title' });
    expect(currentChart()).toBe(chart);
    expect(view.container.querySelector('svg')).toBe(svg);
    expect(onSelect).toHaveBeenCalledTimes(2);
    await view.rerender(
      props({
        interaction: interaction === 'edit' ? 'select' : 'edit',
        selectedElement: undefined,
        onEdit,
      }),
    );
    expect(chart.getSelectedElement()).toBeNull();
  });

  it('preserves uncontrolled selection when switching from select to edit', async () => {
    const onEdit = vi.fn();
    const view = await renderChart({ interaction: 'select', onEdit });
    const chart = currentChart();
    click(view.container, '.oc-title');
    const selected = chart.getSelectedElement();
    await view.rerender({ interaction: 'edit', onEdit });
    expect(chart.getSelectedElement()).toEqual(selected);
    expect(view.container.querySelector('.oc-selection-overlay')).not.toBeNull();
  });

  it('warns when edit mode has no consumer edit handler', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const message =
      "[openchart] interaction: 'edit' was set without an onEdit handler; edit gestures will run but their transactions have no sink.";
    try {
      const view = await renderChart({ interaction: 'edit' });
      const svg = view.container.querySelector('svg');
      expect(warn).toHaveBeenCalledExactlyOnceWith(message);
      await view.rerender({ interaction: 'read' });
      await view.rerender({ interaction: 'edit' });
      expect(warn).toHaveBeenCalledTimes(2);
      await view.rerender({ interaction: 'edit', onEdit: vi.fn() });
      expect(warn).toHaveBeenCalledTimes(2);
      await view.rerender({ interaction: 'edit', onEdit: undefined });
      expect(warn).toHaveBeenCalledTimes(3);
      expect(warn.mock.calls.every(([text]) => text === message)).toBe(true);
      expect(view.container.querySelector('svg')).toBe(svg);
    } finally {
      warn.mockRestore();
    }
  });

  it('uses the selection color and recreates when it changes', async () => {
    const view = await renderChart({ interaction: 'select', selectionColor: '#ff0000' });
    const svg = view.container.querySelector('svg');
    click(view.container, '.oc-title');
    expect(view.container.querySelector('.oc-selection-overlay rect')?.getAttribute('stroke')).toBe(
      '#ff0000',
    );
    await view.rerender({ interaction: 'select', selectionColor: '#00ff00' });
    expect(view.container.querySelector('svg')).not.toBe(svg);
    click(view.container, '.oc-title');
    expect(view.container.querySelector('.oc-selection-overlay rect')?.getAttribute('stroke')).toBe(
      '#00ff00',
    );
  });

  it('delivers tool changes to the latest callback without recreating', async () => {
    const onEdit = vi.fn(),
      before = vi.fn(),
      after = vi.fn();
    const view = await renderChart({ interaction: 'edit', onEdit, onPlacementToolChange: before });
    const chart = currentChart(),
      svg = view.container.querySelector('svg');
    chart.setPlacementTool({ type: 'text' });
    expect(before).not.toHaveBeenCalled();
    await view.rerender({ interaction: 'edit', onEdit, onPlacementToolChange: after });
    expect(view.container.querySelector('svg')).toBe(svg);
    expect(currentChart()).toBe(chart);
    view.container
      .querySelector('.oc-placement-surface')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(before).not.toHaveBeenCalled();
    expect(after).toHaveBeenCalledExactlyOnceWith(null);
    expect(chart.getPlacementTool()).toBeNull();
  });

  it('updates the theme on the same instance and keeps the current mode', async () => {
    const view = await renderChart({ interaction: 'select' });
    const chart = currentChart(),
      svg = view.container.querySelector('svg');
    const theme = { colors: { categorical: ['#ff0000'] } };
    const setTheme = vi.spyOn(chart, 'setTheme');
    const mountCount = mounts.mock.calls.length;
    await view.rerender({ interaction: 'select', theme });
    expect(mounts.mock.calls).toHaveLength(mountCount);
    expect(setTheme).toHaveBeenCalledExactlyOnceWith({ theme, darkMode: undefined });
    expect(currentChart()).toBe(chart);
    expect(view.container.querySelector('svg')).toBe(svg);
    expect(currentChart().getInteraction()).toBe('select');
  });
});
