import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createContainer } from '../__test-fixtures__/dom';
import { barSpec, lineSpec } from '../__test-fixtures__/specs';
import { createFakeObserver, stubPageLayout } from '../__test-fixtures__/visibility';
import { createGeoMap } from '../map-mount';
import { createChart } from '../mount';
import { createTable } from '../table-mount';
import { setObserverFactory } from '../visibility';

const topology = {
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
};
const map = {
  type: 'map' as const,
  animation: true,
  geo: { features: topology, projection: 'identity' as const },
  data: [{ id: 'a', value: 2 }],
  encoding: {
    key: { field: 'id', type: 'nominal' as const },
    color: { field: 'value', type: 'quantitative' as const },
  },
};
const table = {
  type: 'table' as const,
  animation: true,
  search: { show: true },
  data: [{ x: 'Alpine' }, { x: 'Beta' }],
  columns: [{ key: 'x', label: 'X' }],
};
let fake: ReturnType<typeof createFakeObserver>;
let page: ReturnType<typeof stubPageLayout>;
beforeEach(() => {
  vi.useFakeTimers();
  fake = createFakeObserver();
  setObserverFactory(fake.factory);
  page = stubPageLayout();
});
afterEach(() => {
  setObserverFactory(null);
  page.mockRestore();
  vi.useRealTimers();
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});
const cases = [
  {
    name: 'chart',
    mount: (host: HTMLElement) =>
      createChart(host, { ...barSpec, animation: true }, { autoResize: false }),
    root: 'svg.oc-chart',
  },
  {
    name: 'table',
    mount: (host: HTMLElement) => createTable(host, table, { autoResize: false }),
    root: '.oc-table-wrapper',
  },
  {
    name: 'map',
    mount: (host: HTMLElement) => createGeoMap(host, map, { autoResize: false }),
    root: 'svg.oc-map',
  },
];
describe('theme changes and entrance lifecycle', () => {
  it.each(cases)('$name keeps a waiting entrance armed until seen', ({ mount, root }) => {
    const host = createContainer();
    const instance = mount(host);
    instance.setTheme({ darkMode: 'force' });
    const next = host.querySelector<HTMLElement | SVGElement>(root);
    expect(next?.classList.contains('oc-animate')).toBe(true);
    expect(next?.style.getPropertyValue('--oc-play-state')).toBe('paused');
    expect(fake.observedCount()).toBe(1);
    fake.fire(host, 1, 400);
    expect(next?.style.getPropertyValue('--oc-play-state')).toBe('');
    vi.advanceTimersByTime(10_000);
    expect(next?.classList.contains('oc-animate')).toBe(false);
    instance.destroy();
  });
  it.each(cases)('$name does not replay an already played entrance', ({ mount, root }) => {
    const host = createContainer();
    const instance = mount(host);
    fake.fire(host, 1, 400);
    vi.advanceTimersByTime(10_000);
    instance.setTheme({ darkMode: 'force' });
    expect(host.querySelector(root)?.classList.contains('oc-animate')).toBe(false);
    expect(fake.observedCount()).toBe(0);
    instance.destroy();
  });
});
it('retains keyboard mark focus and advances from it after a theme change', () => {
  const host = createContainer();
  const instance = createChart(host, { ...barSpec, animation: false }, { autoResize: false });
  const key = () =>
    host.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
  key();
  key();
  const focused = host.querySelector('.oc-mark-focused');
  expect(focused?.getAttribute('data-mark-id')).toBe('rect-1');
  instance.setTheme({ darkMode: 'force' });
  const after = host.querySelector('.oc-mark-focused');
  expect(after?.getAttribute('data-mark-id')).toBe('rect-1');
  expect(after?.getAttribute('aria-selected')).toBe('true');
  key();
  expect(host.querySelector('.oc-mark-focused')?.getAttribute('data-mark-id')).toBe('rect-2');
  instance.destroy();
});
it('restores hovered mark emphasis together with its tooltip', () => {
  const host = createContainer();
  const instance = createChart(host, { ...barSpec, animation: false }, { autoResize: false });
  const mark = host.querySelector('[data-mark-id="rect-1"]');
  if (!mark) throw new Error('missing mark');
  mark.dispatchEvent(new MouseEvent('mouseenter', { clientX: 30, clientY: 40 }));
  const tooltip = host.querySelector<HTMLElement>('.oc-tooltip');
  expect(tooltip?.style.display).toBe('block');
  const text = tooltip?.textContent;
  expect(mark.classList.contains('oc-mark--hover')).toBe(true);
  instance.setTheme({ darkMode: 'force' });
  expect(host.querySelector('[data-mark-id="rect-1"]')?.classList.contains('oc-mark--hover')).toBe(
    true,
  );
  expect(host.querySelector<HTMLElement>('.oc-tooltip')?.style.display).toBe('block');
  expect(host.querySelector('.oc-tooltip')?.textContent).toBe(text);
  instance.destroy();
});
it('keeps the SVG when a theme change is queued during annotation drag', () => {
  const host = createContainer();
  const spec = {
    ...lineSpec,
    animation: false as const,
    annotations: [{ type: 'text' as const, x: '2021-01-01', y: 40, text: 'Peak' }],
  };
  const instance = createChart(host, spec, {
    autoResize: false,
    interaction: 'edit',
    onEdit: vi.fn(),
  });
  const svg = host.querySelector('svg');
  const annotation = host.querySelector('.oc-annotation-text');
  if (!annotation) throw new Error('missing annotation');
  annotation.dispatchEvent(
    new MouseEvent('mousedown', { bubbles: true, clientX: 100, clientY: 100 }),
  );
  document.dispatchEvent(
    new MouseEvent('mousemove', { bubbles: true, clientX: 140, clientY: 130 }),
  );
  instance.setTheme({ darkMode: 'force' });
  document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, clientX: 140, clientY: 130 }));
  expect(host.querySelector('svg')).toBe(svg);
  expect(host.classList.contains('oc-dark')).toBe(true);
  expect(host.querySelector('.oc-animate')).toBeNull();
  instance.destroy();
});
it('keeps search focus and caret through a theme change and continues typing', () => {
  const host = createContainer();
  const instance = createTable(host, { ...table, animation: false }, { autoResize: false });
  const input = host.querySelector<HTMLInputElement>('.oc-table-search input');
  if (!input) throw new Error('missing search');
  input.focus();
  input.value = 'Al';
  input.setSelectionRange(1, 1);
  input.dispatchEvent(new Event('input', { bubbles: true }));
  instance.setTheme({ darkMode: 'force' });
  const after = host.querySelector<HTMLInputElement>('.oc-table-search input');
  expect(document.activeElement).toBe(after);
  expect(after?.value).toBe('Al');
  expect(after?.selectionStart).toBe(1);
  expect(after?.selectionEnd).toBe(1);
  if (!after) throw new Error('missing search after theme change');
  after.value = 'Alp';
  after.dispatchEvent(new Event('input', { bubbles: true }));
  vi.advanceTimersByTime(500);
  expect(instance.getState().search).toBe('Alp');
  instance.destroy();
});
