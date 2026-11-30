import type { ChartSpec, ElementRef, LayerSpec } from '@opendata-ai/openchart-core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createContainer, createMouseEvent } from '../__test-fixtures__/dom';
import { type ChartInstance, createChart, type MountOptions } from '../mount';

const spec: ChartSpec = {
  mark: 'line',
  animation: false,
  data: ['Germany', 'France'].flatMap((country) => [
    { country, year: '2024-01-01', value: 10 },
    { country, year: '2024-02-01', value: 20 },
  ]),
  encoding: {
    x: { field: 'year', type: 'temporal', axis: { title: 'Year' } },
    y: { field: 'value', type: 'quantitative' },
    color: { field: 'country', type: 'nominal' },
  },
  chrome: { title: 'Trade' },
  legend: { show: true },
  endpointLabels: false,
  annotations: [{ type: 'text', x: '2024-01-01', y: 10, text: 'Start' }],
};
const charts: ChartInstance[] = [];
afterEach(() => {
  for (const chart of charts.splice(0)) chart.destroy();
  document.body.innerHTML = '';
});

function mount(input: ChartSpec | LayerSpec = spec, options: MountOptions = {}) {
  const container = createContainer();
  const chart = createChart(container, input, {
    interaction: 'select',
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
function click(el: Element) {
  el.dispatchEvent(createMouseEvent('click'));
}
function key(el: Element, value: string) {
  el.dispatchEvent(new KeyboardEvent('keydown', { key: value, bubbles: true }));
}

describe('axis and series selection', () => {
  it('selects ticks and axis titles with authored paths', () => {
    const onSelect = vi.fn();
    const { chart, el } = mount(spec, { onSelect });
    click(el('.oc-axis-y .oc-axis-tick'));
    expect(onSelect).toHaveBeenLastCalledWith({
      type: 'axis',
      axis: 'y',
      path: '/encoding/y/axis',
    });
    click(el('.oc-axis-x .oc-axis-title'));
    expect(chart.getSelectedElement()).toEqual({
      type: 'axis',
      axis: 'x',
      path: '/encoding/x/axis',
    });
  });

  it('selects a secondary layer axis without an authored path', () => {
    const { chart, el } = mount({
      layer: [spec, { ...spec, mark: 'area' }],
      resolve: { scale: { y: 'independent' } },
    });
    click(el('.oc-axis-y2 .oc-axis-tick'));
    expect(chart.getSelectedElement()).toEqual({ type: 'axis', axis: 'y2' });
  });

  it.each([
    'line',
    'area',
    'bar',
    'point',
  ] as const)('selects the series through a %s mark', (mark) => {
    const onMarkClick = vi.fn();
    const { chart, el, container } = mount(
      { ...spec, mark },
      { onMarkClick, selectionColor: '#ff0000' },
    );
    const target = el('[data-mark-id][data-series="Germany"]');
    click(target.firstElementChild ?? target);
    expect(chart.getSelectedElement()).toEqual({
      type: 'series',
      series: 'Germany',
      path: '/encoding/color',
    });
    const marks = container.querySelectorAll('[data-mark-id][data-series="Germany"]');
    const rects = container.querySelectorAll('.oc-selection-overlay rect');
    expect(rects).toHaveLength(marks.length);
    for (const rect of rects) expect(rect.getAttribute('stroke')).toBe('#ff0000');
    expect(onMarkClick).toHaveBeenCalledTimes(1);
  });

  it('selects all unnamed bars, irrespective of their category metadata', () => {
    const { chart, el, container } = mount({
      ...spec,
      mark: 'bar',
      encoding: {
        x: { field: 'year', type: 'ordinal' },
        y: spec.encoding.y,
      },
    });
    click(el('[data-mark-id]'));
    expect(chart.getSelectedElement()).toEqual({ type: 'series', series: null, path: '/mark' });
    expect(container.querySelectorAll('.oc-selection-overlay rect')).toHaveLength(4);
    chart.deselect();
    chart.select({ type: 'series', series: 'missing' });
    expect(chart.getSelectedElement()).toBeNull();
  });

  it('supports programmatic selection, one axis box, theme color, and missing-series no-op', () => {
    const { chart, container } = mount();
    chart.select({ type: 'axis', axis: 'y' });
    expect(chart.getSelectedElement()).toEqual({
      type: 'axis',
      axis: 'y',
      path: '/encoding/y/axis',
    });
    expect(container.querySelectorAll('.oc-selection-overlay rect')).toHaveLength(1);
    expect(container.querySelector('.oc-selection-overlay rect')?.getAttribute('stroke')).toBe(
      chart.layout.theme.colors.categorical[0],
    );
    chart.select({ type: 'series', series: 'France' });
    expect(chart.getSelectedElement()).toEqual({
      type: 'series',
      series: 'France',
      path: '/encoding/color',
    });
    chart.select({ type: 'series', series: 'missing' });
    expect(chart.getSelectedElement()).toMatchObject({ type: 'series', series: 'France' });
    chart.select({ type: 'series', series: 'France' });
    expect(container.querySelectorAll('.oc-selection-overlay')).toHaveLength(1);
  });

  it('matches literal series keys and caps the overlay at 200 marks', () => {
    const country = 'A"[test]\\';
    const { chart, container } = mount({
      ...spec,
      mark: 'point',
      data: Array.from({ length: 205 }, (_, value) => ({ country, year: '2024-01-01', value })),
    });
    chart.select({ type: 'series', series: country });
    expect(chart.getSelectedElement()).toMatchObject({ type: 'series', series: country });
    expect(container.querySelectorAll('.oc-selection-overlay rect')).toHaveLength(200);
  });

  it('tabs through chrome, annotations, legend and axes, with no axis or series editing', () => {
    const onEdit = vi.fn();
    const { chart, el, container } = mount(
      {
        layer: [spec, { ...spec, mark: 'area' }],
        resolve: { scale: { y: 'independent' } },
        chrome: spec.chrome,
      },
      { interaction: 'edit', onEdit },
    );
    const refs: Array<ElementRef | null> = [];
    for (let i = 0; i < 6; i++) {
      key(el('svg'), 'Tab');
      refs.push(chart.getSelectedElement());
    }
    expect(refs.map((ref) => ref?.type)).toEqual([
      'chrome',
      'annotation',
      'legend',
      'axis',
      'axis',
      'axis',
    ]);
    expect(refs.slice(3)).toEqual([
      { type: 'axis', axis: 'x', path: '/encoding/x/axis' },
      { type: 'axis', axis: 'y', path: '/encoding/y/axis' },
      { type: 'axis', axis: 'y2' },
    ]);
    key(el('svg'), 'Enter');
    key(el('svg'), 'Delete');
    chart.select({ type: 'series', series: 'France' });
    key(el('svg'), 'Enter');
    key(el('svg'), 'Delete');
    expect(container.querySelector('textarea')).toBeNull();
    expect(onEdit).not.toHaveBeenCalled();
  });

  it('preserves existing refs and deselects on empty plot', () => {
    const { chart, el } = mount();
    for (const [selector, type] of [
      ['[data-annotation-index]', 'annotation'],
      ['[data-chrome-key]', 'chrome'],
      ['[data-legend-index]', 'legend-entry'],
      ['.oc-legend', 'legend'],
    ]) {
      click(el(selector));
      expect(chart.getSelectedElement()?.type).toBe(type);
    }
    click(el('svg'));
    expect(chart.getSelectedElement()).toBeNull();
  });

  it('never selects a gridline as an axis', () => {
    const { chart, el } = mount();
    click(el('.oc-gridline'));
    expect(chart.getSelectedElement()).toBeNull();
    el('.oc-gridline').dispatchEvent(createMouseEvent('mouseenter'));
    expect(el('.oc-axis-y').classList.contains('oc-editable-hover')).toBe(false);
  });

  it('includes rendered faceted axes once each in keyboard selection', () => {
    const { chart, el } = mount({
      ...spec,
      encoding: { ...spec.encoding, facet: { field: 'country', type: 'nominal' } },
      chrome: undefined,
      annotations: [],
      legend: { show: false },
    });
    expect(chart.layout.facet?.panels).toHaveLength(2);
    key(el('svg'), 'Tab');
    expect(chart.getSelectedElement()).toEqual({
      type: 'axis',
      axis: 'x',
      path: '/encoding/x/axis',
    });
    key(el('svg'), 'Tab');
    expect(chart.getSelectedElement()).toEqual({
      type: 'axis',
      axis: 'y',
      path: '/encoding/y/axis',
    });
    key(el('svg'), 'Tab');
    expect(chart.getSelectedElement()).toBeNull();
  });

  it('picks marks beneath the reader overlay and still emits one mark callback', () => {
    const onMarkClick = vi.fn();
    const { chart, el } = mount(spec, { onMarkClick });
    const mark = el('[data-mark-id][data-series="Germany"]');
    Object.defineProperty(document, 'elementsFromPoint', {
      value: () => [el('[data-voronoi-overlay]'), mark],
      configurable: true,
    });
    try {
      click(el('[data-voronoi-overlay]'));
      expect(chart.getSelectedElement()).toEqual({
        type: 'series',
        series: 'Germany',
        path: '/encoding/color',
      });
      expect(onMarkClick).toHaveBeenCalledTimes(1);
    } finally {
      Reflect.deleteProperty(document, 'elementsFromPoint');
    }
  });

  it('outlines hovered axes while series keep reader hover feedback', () => {
    const { el, container } = mount({ ...spec, mark: 'point' });
    const axis = el('.oc-axis-y');
    el('.oc-axis-y text').dispatchEvent(createMouseEvent('mouseenter'));
    expect(axis.classList.contains('oc-editable-hover')).toBe(true);
    expect(container.querySelector('.oc-axis-hover-overlay rect')).not.toBeNull();
    el('.oc-axis-y text').dispatchEvent(createMouseEvent('mouseleave'));
    expect(axis.classList.contains('oc-editable-hover')).toBe(false);
    const mark = el('[data-mark-id]');
    mark.dispatchEvent(createMouseEvent('mouseenter'));
    expect(container.querySelector('.oc-marks .oc-editable-hover')).toBeNull();
  });

  it('keeps tooltips, crosshair, mark callbacks and legend toggling together in select mode', () => {
    const onMarkClick = vi.fn();
    const { chart, container, el } = mount(spec, { onMarkClick });
    const mark = el('[data-mark-id][data-series="Germany"]');
    const line = chart.layout.marks.find((m) => m.type === 'line');
    if (!line || line.type !== 'line' || !line.dataPoints?.length)
      throw new Error('Missing points');
    const point = line.dataPoints[0];
    el('[data-voronoi-overlay]').dispatchEvent(createMouseEvent('mousemove', point.x, point.y));
    expect(container.querySelector('[role="tooltip"]')?.textContent).toContain('Germany');
    expect(container.querySelectorAll('[data-snap-dots] circle').length).toBeGreaterThan(0);
    click(mark);
    expect(onMarkClick).toHaveBeenCalledTimes(1);
    click(el('[data-legend-index="0"]'));
    expect(chart.getSelectedElement()).toMatchObject({ type: 'legend-entry', series: 'Germany' });
    expect(container.querySelector('[data-mark-id][data-series="Germany"]')).toBeNull();
  });
});
