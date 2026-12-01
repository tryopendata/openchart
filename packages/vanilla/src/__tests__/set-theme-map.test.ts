import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createContainer } from '../__test-fixtures__/dom';
import { createFakeObserver, stubPageLayout } from '../__test-fixtures__/visibility';
import { createGeoMap } from '../map-mount';
import { createTable } from '../table-mount';
import { setObserverFactory } from '../visibility';

const TOPO = {
  type: 'Topology',
  objects: {
    states: {
      type: 'GeometryCollection',
      geometries: [
        { type: 'Polygon', id: '06', properties: { name: 'California' }, arcs: [[0]] },
        { type: 'Polygon', id: '48', properties: { name: 'Texas' }, arcs: [[1]] },
        { type: 'Polygon', id: '36', properties: { name: 'New York' }, arcs: [[2]] },
      ],
    },
  },
  arcs: [
    [
      [-122, 37],
      [4, -3],
      [-3, 2],
      [-1, 1],
    ],
    [
      [-100, 31],
      [6, -1],
      [-3, -4],
      [-3, 5],
    ],
    [
      [-74, 41],
      [1, -1],
      [-3, 2],
      [2, -1],
    ],
  ],
};

const mapSpec: GeoMapSpec = {
  type: 'map',
  animation: false,
  geo: { features: TOPO, projection: 'mercator', zoom: true },
  data: [
    { id: '06', value: 1 },
    { id: '48', value: 2 },
    { id: '36', value: 3 },
  ],
  encoding: {
    key: { field: 'id', type: 'nominal' },
    color: { field: 'value', type: 'quantitative' },
  },
};

afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

describe('map setTheme keeps what the reader sees', () => {
  it('keeps the open tooltip and hover on the same feature, and still closes it on leave', () => {
    const host = createContainer();
    const instance = createGeoMap(host, mapSpec, { autoResize: false });
    const feature = host.querySelector('.oc-map-feature[data-feature-id="48"]');
    if (!feature) throw new Error('missing feature');
    feature.dispatchEvent(new MouseEvent('mouseenter', { clientX: 30, clientY: 40 }));
    const tooltip = () => host.querySelector<HTMLElement>('.oc-tooltip');
    expect(tooltip()?.style.display).toBe('block');
    const text = tooltip()?.textContent;
    expect(text).toBeTruthy();

    instance.setTheme({ darkMode: 'force' });

    const after = host.querySelector('.oc-map-feature[data-feature-id="48"]');
    expect(after).not.toBe(feature);
    expect(after?.classList.contains('oc-map-feature--hover')).toBe(true);
    expect(tooltip()?.style.display).toBe('block');
    expect(tooltip()?.textContent).toBe(text);

    after?.dispatchEvent(new MouseEvent('mouseleave'));
    expect(tooltip()?.style.display).not.toBe('block');
    instance.destroy();
  });

  it('keeps the open tooltip and hover on a hovered symbol point, and still closes it on leave', () => {
    const pointSpec: GeoMapSpec = {
      ...mapSpec,
      points: {
        data: [
          { lat: 34, lon: -118, name: 'LA', value: 100 },
          { lat: 40.7, lon: -74, name: 'NYC', value: 500 },
        ],
        longitude: { field: 'lon', type: 'quantitative' },
        latitude: { field: 'lat', type: 'quantitative' },
        size: { field: 'value', type: 'quantitative' },
        key: { field: 'name', type: 'nominal' },
      },
    };
    const host = createContainer();
    const instance = createGeoMap(host, pointSpec, { autoResize: false });
    const pointFor = () => host.querySelector<SVGElement>('.oc-map-point[data-point-key="NYC"]');
    const point = pointFor();
    if (!point) throw new Error('missing point');
    point.dispatchEvent(new MouseEvent('mouseenter', { clientX: 30, clientY: 40 }));
    const tooltip = () => host.querySelector<HTMLElement>('.oc-tooltip');
    expect(tooltip()?.style.display).toBe('block');
    const text = tooltip()?.textContent;
    expect(text).toBeTruthy();

    instance.setTheme({ darkMode: 'force' });

    const after = pointFor();
    expect(after).not.toBe(point);
    expect(after?.style.filter).toBe('brightness(1.15)');
    expect(tooltip()?.style.display).toBe('block');
    expect(tooltip()?.textContent).toBe(text);

    after?.dispatchEvent(new MouseEvent('mouseleave'));
    expect(tooltip()?.style.display).not.toBe('block');
    expect(pointFor()?.style.filter).toBe('');
    instance.destroy();
  });

  it('opens no tooltip when none was open', () => {
    const host = createContainer();
    const instance = createGeoMap(host, mapSpec, { autoResize: false });
    instance.setTheme({ darkMode: 'force' });
    expect(host.querySelector('.oc-map-feature--hover')).toBeNull();
    expect(host.querySelector<HTMLElement>('.oc-tooltip')?.style.display).not.toBe('block');
    instance.destroy();
  });

  it('keeps keyboard mark focus and continues from it', () => {
    const host = createContainer();
    const instance = createGeoMap(host, mapSpec, { autoResize: false });
    const keyed = () => [...host.querySelectorAll<SVGElement>('[data-navigation-key]')];
    keyed()[0]?.focus();
    const activeKey = () => document.activeElement?.getAttribute('data-navigation-key');
    const key = () =>
      document.activeElement?.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }),
      );
    key();
    const before = activeKey();
    expect(before).toBe(keyed()[1]?.getAttribute('data-navigation-key'));

    instance.setTheme({ darkMode: 'force' });

    expect(activeKey()).toBe(before);
    expect(host.contains(document.activeElement)).toBe(true);
    key();
    expect(activeKey()).toBe(keyed()[2]?.getAttribute('data-navigation-key'));
    instance.destroy();
  });

  it('keeps the zoomed camera and its transform', () => {
    const host = createContainer();
    const instance = createGeoMap(host, mapSpec, { autoResize: false });
    instance.zoomTo('36', { duration: 0 });
    const camera = instance.getCamera();
    expect(camera.k).toBeGreaterThan(1);
    const transformOf = () =>
      host.querySelector('.oc-map-features')?.parentElement?.getAttribute('transform') ?? null;
    const before = transformOf();

    instance.setTheme({ darkMode: 'force' });

    expect(instance.getCamera()).toEqual(camera);
    expect(transformOf()).toBe(before);
    instance.destroy();
  });
});

describe('table and map setTheme against the entrance lifecycle', () => {
  const table = {
    type: 'table' as const,
    animation: true,
    data: [{ x: 'Alpine' }, { x: 'Beta' }],
    columns: [{ key: 'x', label: 'X' }],
  };
  const cases = [
    {
      name: 'table',
      mount: (host: HTMLElement) => createTable(host, table, { autoResize: false }),
      root: '.oc-table-wrapper',
    },
    {
      name: 'map',
      mount: (host: HTMLElement) =>
        createGeoMap(host, { ...mapSpec, animation: true }, { autoResize: false }),
      root: 'svg.oc-map',
    },
  ];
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
  });
  const rootOf = (host: HTMLElement, selector: string) =>
    host.querySelector<HTMLElement | SVGElement>(selector);

  it.each(cases)('$name plays a waiting entrance once seen after repeated theme changes', ({
    mount,
    root,
  }) => {
    const host = createContainer();
    const instance = mount(host);
    instance.setTheme({ darkMode: 'force' });
    instance.setTheme({ darkMode: 'off' });
    expect(rootOf(host, root)?.style.getPropertyValue('--oc-play-state')).toBe('paused');
    fake.fire(host, 1, 400);
    expect(rootOf(host, root)?.style.getPropertyValue('--oc-play-state')).toBe('');
    vi.advanceTimersByTime(10_000);
    expect(rootOf(host, root)?.classList.contains('oc-animate')).toBe(false);
    instance.destroy();
  });

  it.each(cases)('$name snaps a playing entrance on theme change and does not replay', ({
    mount,
    root,
  }) => {
    const host = createContainer();
    const instance = mount(host);
    fake.fire(host, 1, 400);
    expect(rootOf(host, root)?.classList.contains('oc-animate')).toBe(true);

    instance.setTheme({ darkMode: 'force' });

    expect(rootOf(host, root)?.classList.contains('oc-animate')).toBe(false);
    expect(rootOf(host, root)?.style.getPropertyValue('--oc-play-state')).toBe('');
    expect(host.classList.contains('oc-dark')).toBe(true);
    expect(fake.observedCount()).toBe(0);
    vi.advanceTimersByTime(10_000);
    expect(rootOf(host, root)?.classList.contains('oc-animate')).toBe(false);
    instance.destroy();
  });
});
