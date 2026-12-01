import { cleanup, render } from '@testing-library/react';
import { createElement, createRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Chart, type ChartHandle } from '../../../react/src/Chart';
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
  cleanup();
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
    expect(container.querySelector('.oc-animate')).toBeNull();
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
  it('keeps highlight, hidden series and pinned panel while clearing the transient preview', () => {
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
        expect(state()).toEqual(before);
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
    expect(container.querySelector('.oc-animate')).toBeNull();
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
    expect(container.querySelector('.oc-animate')).toBeNull();
    instance.update(map);
    expect(instance.layout.theme.colors.background).toBe('#112233');
    instance.destroy();
    const afterDestroy = container.innerHTML;
    instance.setTheme(appearance);
    expect(container.innerHTML).toBe(afterDestroy);
  });
  it('resolves auto at call time without adding a listener', () => {
    const addEventListener = vi.fn();
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => ({ matches: true, addEventListener })),
    );
    const container = createContainer();
    const instance = createChart(container, chart, { autoResize: false });
    instance.setTheme({ darkMode: 'auto' });
    expect(container.classList.contains('oc-dark')).toBe(true);
    expect(addEventListener).not.toHaveBeenCalled();
    instance.destroy();
    const tableHost = createContainer();
    const tableInstance = createTable(tableHost, table, { autoResize: false });
    tableInstance.setTheme({ darkMode: 'auto' });
    expect(tableHost.classList.contains('oc-dark')).toBe(true);
    tableInstance.destroy();
    const mapHost = createContainer();
    const mapInstance = createGeoMap(mapHost, map, { autoResize: false });
    mapInstance.setTheme({ darkMode: 'auto' });
    expect(mapHost.classList.contains('oc-dark')).toBe(true);
    mapInstance.destroy();
    expect(addEventListener).not.toHaveBeenCalled();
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
      expect(check).toHaveBeenLastCalledWith('12px "NewFamily"');
      instance.destroy();
    } finally {
      if (original) Object.defineProperty(document, 'fonts', original);
      else Object.defineProperty(document, 'fonts', { configurable: true, value: undefined });
    }
  });

  it('updates React appearance without creating a new instance', () => {
    const ref = createRef<ChartHandle>();
    const view = render(
      createElement(Chart, { spec: chart, darkMode: 'off', autoResize: false, ref }),
    );
    const instance = ref.current?.instance;
    if (!instance) throw new Error('chart not mounted');
    const setTheme = vi.spyOn(instance, 'setTheme');
    view.rerender(createElement(Chart, { spec: chart, darkMode: 'force', autoResize: false, ref }));
    expect(ref.current?.instance).toBe(instance);
    expect(setTheme).toHaveBeenCalledTimes(1);
    expect(setTheme).toHaveBeenCalledWith({ theme: undefined, darkMode: 'force' });
  });
});

describe('named continuous theme ramps', () => {
  const theme = {
    colors: {
      sequential: {
        blue: [
          { light: '#123456', dark: '#654321' },
          { light: '#abcdef', dark: '#fedcba' },
        ],
      },
    },
  };
  it.each([
    'off',
    'force',
  ] as const)('uses blue theme stops for chart and map in %s mode', (darkMode) => {
    const expected =
      darkMode === 'force'
        ? ['rgb(101, 67, 33)', 'rgb(254, 220, 186)']
        : ['rgb(18, 52, 86)', 'rgb(171, 205, 239)'];
    const chartSpec = {
      ...chart,
      data: [
        { x: 'A', y: 0 },
        { x: 'B', y: 10 },
      ],
      encoding: {
        ...chart.encoding,
        color: {
          field: 'y',
          type: 'quantitative' as const,
          scale: { scheme: 'blue', domain: [0, 10] },
        },
      },
    };
    const chartInstance = createChart(createContainer(), chartSpec, {
      autoResize: false,
      theme,
      darkMode,
    });
    const chartColors = chartInstance.layout.marks
      .filter((mark) => mark.type === 'rect')
      .map((mark) => mark.fill);
    expect(chartColors).toEqual(expected);
    chartInstance.destroy();
  });
  it.each(['off', 'force'] as const)('uses blue theme stops for map in %s mode', (darkMode) => {
    const expected = darkMode === 'force' ? ['#654321', '#fedcba'] : ['#123456', '#abcdef'];
    const mapSpec = {
      ...map,
      data: [{ id: 'a', value: 0 }],
      encoding: {
        ...map.encoding,
        color: { ...map.encoding.color, scale: { scheme: 'blue', domain: [0, 10] } },
      },
    };
    const mapInstance = createGeoMap(createContainer(), mapSpec, {
      autoResize: false,
      theme,
      darkMode,
    });
    expect(mapInstance.layout.continuousLegend?.bins.map((bin) => bin.color)).toEqual([
      expected[0],
      expected[0],
      expected[1],
      expected[1],
      expected[1],
    ]);
    mapInstance.destroy();
  });
  it('falls back to the built-in green ramp when the theme only overrides blue', () => {
    const chartSpec = {
      ...chart,
      data: [
        { x: 'A', y: 0 },
        { x: 'B', y: 10 },
      ],
      encoding: {
        ...chart.encoding,
        color: {
          field: 'y',
          type: 'quantitative' as const,
          scale: { scheme: 'green', domain: [0, 10] },
        },
      },
    };
    const chartInstance = createChart(createContainer(), chartSpec, { autoResize: false, theme });
    expect(
      chartInstance.layout.marks.filter((mark) => mark.type === 'rect').map((mark) => mark.fill),
    ).toEqual(['rgb(229, 245, 224)', 'rgb(0, 109, 44)']);
    chartInstance.destroy();
    const mapSpec = {
      ...map,
      encoding: {
        ...map.encoding,
        color: { ...map.encoding.color, scale: { scheme: 'green', domain: [0, 10] } },
      },
    };
    const mapInstance = createGeoMap(createContainer(), mapSpec, { autoResize: false, theme });
    expect(mapInstance.layout.continuousLegend?.bins.map((bin) => bin.color)).toEqual([
      '#e5f5e0',
      '#c7e9c0',
      '#74c476',
      '#31a354',
      '#006d2c',
    ]);
    mapInstance.destroy();
  });
  it('uses the themed named ramp in a layered chart', () => {
    const leaf = {
      ...chart,
      data: [
        { x: 'A', y: 0 },
        { x: 'B', y: 10 },
      ],
      encoding: {
        ...chart.encoding,
        color: {
          field: 'y',
          type: 'quantitative' as const,
          scale: { scheme: 'blue', domain: [0, 10] },
        },
      },
    };
    const instance = createChart(
      createContainer(),
      { layer: [leaf] },
      { autoResize: false, theme, darkMode: 'force' },
    );
    expect(
      instance.layout.marks.filter((mark) => mark.type === 'rect').map((mark) => mark.fill),
    ).toEqual(['rgb(101, 67, 33)', 'rgb(254, 220, 186)']);
    instance.destroy();
  });
});
