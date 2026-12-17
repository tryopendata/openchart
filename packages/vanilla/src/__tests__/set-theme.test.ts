import { afterEach, describe, expect, it, vi } from 'vitest';
import { createContainer } from '../__test-fixtures__/dom';
import { lineSpec } from '../__test-fixtures__/specs';
import { createGeoMap } from '../map-mount';
import { createChart } from '../mount';
import { createReader } from '../reader';
import { createTable } from '../table-mount';

const chart = {
  mark: 'bar' as const,
  data: [{ x: 'A', y: 2 }],
  chrome: { title: 'Title' },
  encoding: {
    x: { field: 'x', type: 'nominal' as const },
    y: { field: 'y', type: 'quantitative' as const },
  },
};
const table = { type: 'table' as const, data: [{ x: 2 }], columns: [{ key: 'x', label: 'X' }] };
const map = {
  type: 'map' as const,
  geo: {
    features: {
      type: 'Topology',
      objects: {
        regions: {
          type: 'GeometryCollection',
          geometries: [{ type: 'Polygon', id: 'a', arcs: [[0]] }],
        },
      },
      arcs: [
        [
          [0, 0],
          [10, 0],
          [10, 10],
          [0, 10],
          [0, 0],
        ],
      ],
    },
    projection: 'identity' as const,
  },
  data: [{ id: 'a', value: 2 }],
  encoding: {
    key: { field: 'id', type: 'nominal' as const },
    color: { field: 'value', type: 'quantitative' as const },
  },
};
const appearance = {
  theme: { colors: { background: { light: '#ffffff', dark: '#112233' } } },
  darkMode: 'force' as const,
};
afterEach(() => {
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('setTheme', () => {
  it('updates a chart without replaying entrance and retains interaction and appearance after update', () => {
    const container = createContainer();
    const instance = createChart(container, chart, {
      autoResize: false,
      interaction: 'edit',
      onEdit: vi.fn(),
    });
    const svg = container.querySelector('svg');
    const selected = { type: 'chrome' as const, key: 'title' as const, path: '/chrome/title' };
    instance.select(selected);
    instance.setPlacementTool({ type: 'text' });
    expect(instance.getSelectedElement()).toEqual(selected);
    instance.setTheme(appearance);
    expect(container.classList.contains('oc-dark')).toBe(true);
    expect(instance.layout.theme.colors.background).toBe('#112233');
    expect(container.querySelector('svg')).toBe(svg);
    expect(instance.getInteraction()).toBe('edit');
    expect(instance.getPlacementTool()).toEqual({ type: 'text' });
    expect(instance.getSelectedElement()).toEqual(selected);
    instance.update(chart);
    expect(instance.layout.theme.colors.background).toBe('#112233');
    instance.destroy();
    const afterDestroy = container.innerHTML;
    instance.setTheme(appearance);
    expect(container.innerHTML).toBe(afterDestroy);
  });
  it('keeps hidden series and pinned panel and clears emphasis without a tooltip', () => {
    const container = createContainer();
    const panel = document.createElement('aside');
    document.body.append(panel);
    const spec = { ...lineSpec, animation: false as const, legend: { show: true } };
    const instance = createChart(container, spec, { autoResize: false });
    const reader = createReader(container, instance, spec, () => {}, {
      panel: { container: panel },
    });
    try {
      const hidden = container.querySelector('[data-legend-label="US"]');
      if (!hidden) throw new Error('US legend entry missing');
      hidden.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      reader.pin(spec.data[2]);
      const highlighted = container.querySelector('[data-legend-label="UK"]');
      if (!highlighted) throw new Error('UK legend entry missing');
      highlighted.dispatchEvent(new MouseEvent('mouseenter'));
      const state = () => ({
        highlighted: [...container.querySelectorAll('.oc-mark--hover')].map((mark) => ({
          id: mark.getAttribute('data-mark-id'),
          series: mark.getAttribute('data-series'),
        })),
        hidden: [...container.querySelectorAll('[data-legend-active="false"]')].map((entry) =>
          entry.getAttribute('data-legend-label'),
        ),
        visibleSeries: [...container.querySelectorAll('.oc-mark[data-series]')].map((mark) =>
          mark.getAttribute('data-series'),
        ),
        panelOpen: panel.querySelector('[aria-label="Chart inspection"]') !== null,
        panelText: panel.textContent,
        pinned: reader.selection.pinned,
      });
      const before = state();
      expect(reader.selection.preview?.datum).toEqual(spec.data[2]);
      expect(before.highlighted).not.toEqual([]);
      expect(before.highlighted.every((mark) => mark.series === 'UK')).toBe(true);
      expect(before.hidden).toEqual(['US']);
      expect(before.visibleSeries).toEqual(['UK']);
      expect(before.panelOpen).toBe(true);
      expect(before.panelText).toContain('UK');
      for (const darkMode of ['force', 'off'] as const) {
        instance.setTheme({ darkMode });
        expect(container.classList.contains('oc-dark')).toBe(darkMode === 'force');
        expect(reader.selection.preview).toBeNull();
        expect(state()).toEqual({ ...before, highlighted: [] });
        expect(container.querySelector<HTMLElement>('.oc-tooltip')?.style.display).not.toBe(
          'block',
        );
      }
    } finally {
      reader.destroy();
      instance.destroy();
    }
  });
  it('updates a table and retains appearance on update', () => {
    const container = createContainer();
    const instance = createTable(container, table, { autoResize: false });
    instance.setState({ search: '2' });
    const state = instance.getState();
    instance.setTheme(appearance);
    expect(container.classList.contains('oc-dark')).toBe(true);
    expect(container.querySelector<HTMLElement>('.oc-table-wrapper')?.style.background).toBe(
      '#112233',
    );
    expect(instance.getState()).toEqual(state);
    instance.update(table);
    expect(container.classList.contains('oc-dark')).toBe(true);
    instance.destroy();
    const afterDestroy = container.innerHTML;
    instance.setTheme(appearance);
    expect(container.innerHTML).toBe(afterDestroy);
  });
  it('updates a map and retains appearance on update', () => {
    const container = createContainer();
    const instance = createGeoMap(container, map, { autoResize: false });
    const camera = instance.getCamera();
    instance.setTheme(appearance);
    expect(container.classList.contains('oc-dark')).toBe(true);
    expect(instance.layout.theme.colors.background).toBe('#112233');
    expect(instance.getCamera()).toEqual(camera);
    instance.update(map);
    expect(instance.layout.theme.colors.background).toBe('#112233');
    instance.destroy();
    const afterDestroy = container.innerHTML;
    instance.setTheme(appearance);
    expect(container.innerHTML).toBe(afterDestroy);
  });
  it('resolves auto immediately and releases the color-scheme listener on destroy', () => {
    const listeners = new Set<EventListener>();
    const addEventListener = (_event: string, listener: EventListener) => listeners.add(listener);
    const removeEventListener = (_event: string, listener: EventListener) =>
      listeners.delete(listener);
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => ({ matches: true, addEventListener, removeEventListener })),
    );
    const container = createContainer();
    const instance = createChart(container, chart, { autoResize: false });
    instance.setTheme({ darkMode: 'auto' });
    expect(container.classList.contains('oc-dark')).toBe(true);
    instance.destroy();
    expect([...listeners]).toEqual([]);
    const tableHost = createContainer();
    const tableInstance = createTable(tableHost, table, { autoResize: false });
    tableInstance.setTheme({ darkMode: 'auto' });
    expect(tableHost.classList.contains('oc-dark')).toBe(true);
    expect([...listeners]).toEqual([expect.any(Function)]);
    tableInstance.destroy();
    expect([...listeners]).toEqual([]);
    const mapHost = createContainer();
    const mapInstance = createGeoMap(mapHost, map, { autoResize: false });
    mapInstance.setTheme({ darkMode: 'auto' });
    expect(mapHost.classList.contains('oc-dark')).toBe(true);
    mapInstance.destroy();
    expect([...listeners]).toEqual([]);
    vi.unstubAllGlobals();
  });
  it.each([
    ['chart', (container: HTMLElement) => createChart(container, chart, { autoResize: false })],
    ['table', (container: HTMLElement) => createTable(container, table, { autoResize: false })],
    ['map', (container: HTMLElement) => createGeoMap(container, map, { autoResize: false })],
  ])('checks the new font after a %s theme change', (_kind, mount) => {
    const original = Object.getOwnPropertyDescriptor(document, 'fonts');
    const check = vi.fn(() => false);
    Object.defineProperty(document, 'fonts', {
      configurable: true,
      value: { check, ready: new Promise(() => {}) },
    });
    try {
      const instance = mount(createContainer());
      instance.setTheme({ theme: { fonts: { family: 'NewFamily' } } });
      expect(check).toHaveBeenCalledWith('12px "NewFamily"');
      instance.destroy();
    } finally {
      if (original) Object.defineProperty(document, 'fonts', original);
      else Object.defineProperty(document, 'fonts', { configurable: true, value: undefined });
    }
  });
});
